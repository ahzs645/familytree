/**
 * Duplicates — records that look like the same one entered twice, one pair at
 * a time: merge them, or say they are not the same and never see them again.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle2, Eye, RefreshCw } from 'lucide-react';
import {
  clearSkippedDuplicatePairs,
  findDuplicateFamilies,
  findDuplicatePersons,
  findDuplicatePlaces,
  findDuplicateSources,
  getSkippedDuplicatePairs,
  mergeRecordsSafely,
  skipDuplicatePair,
} from '../../lib/duplicates.js';
import { takeBackupSnapshot } from '../../lib/backup.js';
import { getAppDataClient } from '../../lib/data/index.js';
import { formatInteger } from '../../lib/i18n.js';
import { useDatabaseStatus } from '../../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { Select } from '../ui/Select.jsx';
import { MenuItem, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { MergePair } from './MergePair.jsx';
import { pairsAfterMerge, relativesIndex } from './pairs.js';

const SCANS = {
  Person: findDuplicatePersons,
  Family: findDuplicateFamilies,
  Place: findDuplicatePlaces,
  Source: findDuplicateSources,
};

async function loadRelatives() {
  const { records } = getAppDataClient();
  const [people, families, children] = await Promise.all(
    ['Person', 'Family', 'ChildRelation'].map(async (type) => (await records.query(type, { limit: 100000 })).records),
  );
  return relativesIndex(people, families, children);
}

export function DuplicatesApp() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { refresh } = useDatabaseStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = SCANS[searchParams.get('kind')] ? searchParams.get('kind') : 'Person';
  const onlyId = searchParams.get('recordId') || '';
  // { pairs, skipped, relatives }, or null while looking.
  const [found, setFound] = useState(null);
  const [index, setIndex] = useState(0);
  const [backedUp, setBackedUp] = useState(false);
  const num = (value) => formatInteger(value, localization);

  const scan = useCallback(async () => {
    setFound(null);
    setIndex(0);
    // Let the page say what it is doing before the comparison takes the thread.
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    const [all, skipped, relatives] = await Promise.all([SCANS[kind](), getSkippedDuplicatePairs(kind), loadRelatives()]);
    const pairs = onlyId ? all.filter((pair) => [pair.a.recordName, pair.b.recordName].includes(onlyId)) : all;
    return { pairs, skipped: skipped.length, relatives };
  }, [kind, onlyId]);

  useEffect(() => {
    let current = true;
    scan().then((result) => { if (current) setFound(result); });
    return () => { current = false; };
  }, [scan]);

  const rescan = async () => setFound(await scan());
  const showSkipped = async () => {
    await clearSkippedDuplicatePairs(kind);
    await rescan();
  };

  const onKind = (next) => setSearchParams({ kind: next }, { replace: true });

  const pairs = found?.pairs || [];
  const at = Math.min(index, Math.max(pairs.length - 1, 0));
  const pair = pairs[at];

  const onDifferent = async () => {
    await skipDuplicatePair(kind, pair.a, pair.b);
    setFound((now) => ({ ...now, pairs: now.pairs.filter((item) => item !== pair), skipped: now.skipped + 1 }));
  };

  const onMerge = async (fields) => {
    try {
      if (!backedUp) {
        // One per visit is enough to go back to, from the Backup page.
        await takeBackupSnapshot({ reason: 'before-merge' });
        setBackedUp(true);
      }
      const { mergedRecord } = await mergeRecordsSafely(pair.a.recordName, pair.b.recordName, { mergedFields: fields });
      const relatives = await loadRelatives();
      setFound((now) => ({ ...now, relatives, pairs: pairsAfterMerge(now.pairs, pair.b.recordName, mergedRecord) }));
      await refresh();
      modal.toast(t('duplicatesPage.merged'), { kind: 'success' });
    } catch (error) {
      modal.toast(t('duplicatesPage.mergeFailed', { message: error?.message || String(error) }), { kind: 'error' });
    }
  };

  const skippedAction = found?.skipped
    ? { label: t('duplicatesPage.showDifferent', { count: found.skipped, formatted: num(found.skipped) }), onClick: showSkipped }
    : null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.duplicates')}
        actions={(
          <ToolbarOverflow label={t('changeLogPage.more')} size="md">
            <MenuItem icon={RefreshCw} onClick={rescan}>{t('duplicatesPage.empty.rescanAction')}</MenuItem>
            {skippedAction ? <MenuItem icon={Eye} onClick={showSkipped}>{skippedAction.label}</MenuItem> : null}
          </ToolbarOverflow>
        )}
      >
        <Select
          value={kind}
          onChange={onKind}
          options={Object.keys(SCANS).map((id) => ({ value: id, label: t(`duplicatesPage.entity.${id}`) }))}
          ariaLabel={t('duplicatesPage.entityLabel')}
          className="w-44"
        />
      </PageHeader>
      <div className="flex min-h-0 flex-1 flex-col" aria-busy={!found}>
        {!found ? (
          <p role="status" className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t('duplicatesPage.looking')}</p>
        ) : pair ? (
          <MergePair
            key={`${pair.a.recordName}|${pair.b.recordName}`}
            pair={pair}
            relatives={found.relatives}
            position={t('duplicatesPage.position', { current: num(at + 1), total: num(pairs.length) })}
            onMerge={onMerge}
            onDifferent={onDifferent}
            onPrevious={at > 0 ? () => setIndex(at - 1) : null}
            onNext={at < pairs.length - 1 ? () => setIndex(at + 1) : null}
          />
        ) : (
          <EmptyState
            icon={CheckCircle2}
            title={t('duplicatesPage.empty.cleanTitle')}
            description={t(found.skipped ? 'duplicatesPage.noneLeft' : 'duplicatesPage.none')}
            action={skippedAction}
          />
        )}
      </div>
    </div>
  );
}

export default DuplicatesApp;
