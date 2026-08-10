/**
 * DuplicatesApp — scan for duplicate persons/families/sources and merge them.
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  clearSkippedDuplicatePairs,
  findDuplicateFamilies,
  findDuplicatePersons,
  findDuplicatePlaces,
  findDuplicateSources,
  getSkippedDuplicatePairs,
  skipDuplicatePair,
} from '../../lib/duplicates.js';
import { MergePair } from './MergePair.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { Select } from '../ui/Select.jsx';
import { CheckCircle2, ScanSearch } from 'lucide-react';

const SCANS = [
  { id: 'Person', run: findDuplicatePersons },
  { id: 'Family', run: findDuplicateFamilies },
  { id: 'Source', run: findDuplicateSources },
  { id: 'Place', run: findDuplicatePlaces },
];

export function DuplicatesApp() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialKind = SCANS.find((entry) => entry.id === searchParams.get('kind'))?.id || 'Person';
  const scopedRecordId = searchParams.get('recordId') || '';
  const [kind, setKind] = useState(initialKind);
  const [pairs, setPairs] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [skippedCount, setSkippedCount] = useState(0);
  const autoScanApplied = useRef(false);
  useEffect(() => {
    const paramKind = searchParams.get('kind');
    const nextKind = SCANS.find((entry) => entry.id === paramKind)?.id;
    if (nextKind && nextKind !== kind) setKind(nextKind);
  }, [kind, searchParams]);

  const onScan = useCallback(async () => {
    setScanning(true);
    const scan = SCANS.find((s) => s.id === kind);
    const [result, skippedPairs] = await Promise.all([scan.run(), getSkippedDuplicatePairs(kind)]);
    setPairs(scopedRecordId
      ? result.filter((pair) => pair.a?.recordName === scopedRecordId || pair.b?.recordName === scopedRecordId)
      : result);
    setSkippedCount(skippedPairs.length);
    setHasScanned(true);
    setScanning(false);
  }, [kind, scopedRecordId]);

  useEffect(() => {
    if (searchParams.get('auto') !== '1' || autoScanApplied.current) return;
    autoScanApplied.current = true;
    void onScan();
  }, [onScan, searchParams]);

  const onSkipPair = useCallback(async (pair) => {
    await skipDuplicatePair(kind, pair.a, pair.b);
    setPairs((current) => current.filter((item) => item !== pair));
    setSkippedCount((count) => count + 1);
  }, [kind]);

  const onClearSkipped = useCallback(async () => {
    setScanning(true);
    await clearSkippedDuplicatePairs(kind);
    const scan = SCANS.find((s) => s.id === kind);
    const result = await scan.run();
    setPairs(scopedRecordId
      ? result.filter((pair) => pair.a?.recordName === scopedRecordId || pair.b?.recordName === scopedRecordId)
      : result);
    setSkippedCount(0);
    setScanning(false);
  }, [kind, scopedRecordId]);

  const onKindChange = useCallback((nextKind) => {
    setKind(nextKind);
    setPairs([]);
    setHasScanned(false);
    const next = new URLSearchParams(searchParams);
    next.set('kind', nextKind);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const kindOptions = SCANS.map((s) => ({ value: s.id, label: t(`duplicatesPage.entity.${s.id}`) }));
  const entityLabel = t(`duplicatesPage.entity.${kind}`);
  const kindSelectLabel = t('duplicatesPage.entityLabel', { defaultValue: 'Records to compare' });
  const scanLabel = scanning ? t('duplicatesPage.scanning') : t('duplicatesPage.scan');

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Until a scan has run there are no results to manage, so the entity
          picker and the Scan button belong in the empty state that is asking
          for them — not stranded in a toolbar above a blank pane. The toolbar
          takes them back once there is a result set to work through. */}
      {hasScanned && (
        <header className="flex gap-2 items-center px-5 py-3.5 border-b border-border bg-card">
          <Select
            value={kind}
            onChange={onKindChange}
            options={kindOptions}
            ariaLabel={kindSelectLabel}
            className="w-44"
          />
          <Button variant="primary" size="md" onClick={onScan} disabled={scanning}>
            {scanLabel}
          </Button>
          {skippedCount > 0 && pairs.length > 0 && (
            <Button size="md" onClick={onClearSkipped} disabled={scanning}>
              {t('duplicatesPage.showSkipped', { count: skippedCount })}
            </Button>
          )}
          <span className="ms-auto text-muted-foreground text-xs">
            {pairs.length > 0 && t('duplicatesPage.candidateCount', { count: pairs.length })}
          </span>
        </header>
      )}

      <div className="flex-1 overflow-auto p-5">
        {pairs.length === 0 && hasScanned && (
          <EmptyState
            icon={CheckCircle2}
            title={t('duplicatesPage.empty.cleanTitle', { defaultValue: 'No duplicates found' })}
            description={skippedCount > 0
              ? t('duplicatesPage.empty.cleanBodySkipped', {
                entity: entityLabel,
                defaultValue: 'Nothing left in your {entity} looks like the same record entered twice — the pairs you marked as different people are still hidden from this scan.',
              })
              : t('duplicatesPage.empty.cleanBody', {
                entity: entityLabel,
                defaultValue: 'Nothing in your {entity} looks like the same record entered twice. Scan again after your next import or research session.',
              })}
            action={{
              label: scanning ? t('duplicatesPage.scanning') : t('duplicatesPage.empty.rescanAction', { defaultValue: 'Scan again' }),
              onClick: onScan,
              disabled: scanning,
            }}
            secondaryAction={skippedCount > 0
              ? { label: t('duplicatesPage.showSkipped', { count: skippedCount }), onClick: onClearSkipped, disabled: scanning }
              : null}
          />
        )}
        {pairs.length === 0 && !hasScanned && (
          <EmptyState
            icon={ScanSearch}
            title={t('duplicatesPage.empty.startTitle', { defaultValue: 'Find records you entered twice' })}
            description={t('duplicatesPage.empty.startBody', {
              defaultValue: 'A scan compares the records you pick — by name, dates, places and relatives — and lists the pairs that look like one record entered twice, so you can merge them or mark them as different people. It runs in this browser and takes a few seconds on a family-sized tree.',
            })}
            action={{
              label: scanning ? t('duplicatesPage.scanning') : t('duplicatesPage.empty.startAction', { defaultValue: 'Scan for duplicates' }),
              onClick: onScan,
              disabled: scanning,
            }}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">{kindSelectLabel}</span>
              <Select
                value={kind}
                onChange={onKindChange}
                options={kindOptions}
                ariaLabel={kindSelectLabel}
                className="w-44"
              />
            </div>
          </EmptyState>
        )}
        {pairs.map((pair) => {
          return (
            <MergePair
              key={pair.a.recordName + '|' + pair.b.recordName}
              pair={pair}
              onMerged={() => {
                setPairs((current) => current.filter((item) => item !== pair));
              }}
              onSkip={() => onSkipPair(pair)}
            />
          );
        })}
      </div>
    </div>
  );
}

export default DuplicatesApp;
