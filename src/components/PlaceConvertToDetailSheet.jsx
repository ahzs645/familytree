/**
 * Turns a place into a spot (a PlaceDetail) within another one: the spot is
 * created, everything that pointed at the place points at its new parent, and
 * the place itself is deleted, all in one transaction.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from './ui/Sheet.jsx';
import { Button } from './ui/Button.jsx';
import { Input } from './ui/Input.jsx';
import { PaneField } from './editors/RecordPane.jsx';
import { RecordPicker } from './editors/RecordPicker.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { compareStrings, formatInteger } from '../lib/i18n.js';
import { recordTypeName } from '../lib/recordText.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { generateId } from '../lib/ids.js';
import { placeConversion, planPlaceConversion } from '../lib/placeConvert.js';
import { readField } from '../lib/schema.js';

export function PlaceConvertToDetailSheet({ placeRecordName, onClose, onConverted }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [place, setPlace] = useState(null);
  const [otherPlaces, setOtherPlaces] = useState([]);
  const [parentId, setParentId] = useState('');
  const [detailName, setDetailName] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  useSheetBehavior(dialogRef, () => { if (!running) onClose(); });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const client = getAppDataClient();
        const [record, { records }] = await Promise.all([
          client.records.get(placeRecordName),
          client.records.query('Place', { limit: 100000 }),
        ]);
        if (cancelled) return;
        if (!record) {
          setError(t('placeConvert.notFound'));
          return;
        }
        setPlace(record);
        const name = readField(record, ['cached_displayName', 'cached_normallocationString', 'placeName', 'name'], record.recordName);
        setDetailName(name);
        const others = records
          .filter((r) => r.recordName !== placeRecordName)
          .map((r) => ({
            value: r.recordName,
            label: readField(r, ['cached_displayName', 'cached_normallocationString', 'placeName', 'name'], r.recordName),
          }))
          .sort((a, b) => compareStrings(a.label, b.label));
        setOtherPlaces(others);
      } catch {
        if (!cancelled) setError(t('placeConvert.failed'));
      }
    })();
    return () => { cancelled = true; };
  }, [placeRecordName, t]);

  useEffect(() => {
    if (!place) return;
    let cancelled = false;
    (async () => {
      try {
        const rewrites = planPlaceConversion(await getAppDataClient().records.all(), placeRecordName).move
          .filter((record) => record.recordType !== 'Coordinate');
        if (cancelled) return;
        const byType = {};
        for (const record of rewrites) byType[record.recordType] = (byType[record.recordType] || 0) + 1;
        setPreview({ count: rewrites.length, byType });
      } catch {
        if (!cancelled) setError(t('placeConvert.failed'));
      }
    })();
    return () => { cancelled = true; };
  }, [place, placeRecordName, t]);

  const placeLabel = useMemo(() => (
    place ? readField(place, ['cached_displayName', 'cached_normallocationString', 'placeName', 'name'], place.recordName) : ''
  ), [place]);

  const run = async () => {
    if (!place || !parentId) return;
    setRunning(true);
    setError('');
    try {
      const { records } = getAppDataClient();
      const all = await records.all();
      if (![placeRecordName, parentId].every((id) => all.some((record) => record.recordName === id))) {
        setError(t('placeConvert.notFound'));
        return;
      }
      await records.transaction(placeConversion({
        records: all,
        placeId: placeRecordName,
        parentId,
        detailId: generateId('placedetail-convert', { randomLength: 4 }),
        detailName: detailName.trim() || placeLabel,
      }));
      onConverted?.();
    } catch {
      setError(t('placeConvert.failed'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <Sheet
      dialogRef={dialogRef}
      ariaLabel={t('placeConvert.title')}
      maxWidth="max-w-xl"
      scroll="card"
      title={t('placeConvert.title')}
      subtitle={placeLabel ? t('placeConvert.subtitle', { name: placeLabel }) : null}
      bodyClassName="flex flex-col gap-4 p-4"
      footer={(
        <>
          <Button size="md" onClick={onClose} disabled={running}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" onClick={run} disabled={running || !parentId || !detailName.trim()}>
            {running ? t('placeConvert.converting') : t('placeConvert.convert')}
          </Button>
        </>
      )}
    >
      {error ? <p role="alert" className="text-sm text-destructive-text">{error}</p> : null}
      <PaneField label={t('placeConvert.parent')}>
        <RecordPicker
          value={parentId}
          onChange={setParentId}
          options={otherPlaces}
          disabled={running || !otherPlaces.length}
          title={t('placeConvert.parent')}
          placeholder={t('placeConvert.choose')}
        />
      </PaneField>
      <PaneField label={t('placeConvert.detailName')}>
        <Input dir="auto" value={detailName} onChange={(event) => setDetailName(event.target.value)} disabled={running} />
      </PaneField>
      <div>
        <h3 className="mb-1 text-sm font-medium">{t('placeConvert.changes')}</h3>
        {!preview ? (
          <p className="text-sm text-muted-foreground">{t('placeConvert.scanning')}</p>
        ) : preview.count === 0 ? (
          <p className="text-sm text-muted-foreground">{t('placeConvert.unused')}</p>
        ) : (
          <ul className="space-y-0.5 text-sm text-muted-foreground">
            {Object.entries(preview.byType)
              .map(([type, count]) => ({ type, name: recordTypeName(t, type), count }))
              .sort((x, y) => compareStrings(x.name, y.name))
              .map(({ type, name, count }) => <li key={type}>{t('placeConvert.typeCount', { type: name, count: formatInteger(count) })}</li>)}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

export default PlaceConvertToDetailSheet;
