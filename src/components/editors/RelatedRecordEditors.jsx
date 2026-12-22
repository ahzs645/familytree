import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../ui/Button.jsx';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { logRecordCreated, logRecordDeleted, saveWithChangeLog } from '../../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../../lib/recordWrite.js';
import { readConclusionType, readRef, writeRef } from '../../lib/schema.js';
import { personSummary, familySummary, placeSummary, sourceSummary } from '../../models/index.js';
import { affiliationLevelLabel, affiliationName } from '../../lib/tribalAffiliations.js';
import {
  CERTAINTY,
  CERTAINTY_LABELS,
  CERTAINTY_AXES,
  certaintySortKey,
  readCertainty,
} from '../../lib/sourceCertainty.js';
import {
  applySourceRelationLineageFields,
  createLineageBatch,
  getCitationLineage,
  recordLineageEvent,
} from '../../lib/sourceLineage.js';
import {
  EVIDENCE_CONFIDENCE,
  EVIDENCE_CONFIDENCE_LABELS,
  readCitationEvidence,
  writeCitationEvidenceFields,
} from '../../lib/citationEvidence.js';
import { eventTypeLabel, localizeTypeOptions } from '../../lib/catalogs.js';
import { compareStrings, formatDateTime } from '../../lib/i18n.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { recordTypeName } from '../../lib/recordText.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { Sheet } from '../ui/Sheet.jsx';
import { useEditorReadMode } from './EditorMode.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { generateId } from '../../lib/ids.js';
import { formClasses } from '../ui/formClasses.js';
import { DictationButton } from '../ui/DictationButton.jsx';

const MEDIA_TYPES = ['MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'];
const CITABLE_TARGET_TYPES = ['Person', 'Family', 'Place', 'PersonEvent', 'FamilyEvent', 'PersonFact', 'TribalAffiliation', 'TribalAffiliationRelation', ...MEDIA_TYPES];

const inputClass = formClasses.input;

function certaintyLabel(t, value) {
  if (value === CERTAINTY.DONT_KNOW) return '—';
  return t(`related.certainty.${value}`, { defaultValue: CERTAINTY_LABELS[value] || value });
}

function uuid(prefix) {
  return generateId(prefix);
}

function fieldText(record, names) {
  for (const name of names) {
    const value = record?.fields?.[name]?.value;
    if (value) return value;
  }
  return '';
}

function stripConclusionId(value) {
  return String(value || '')
    .replace(/---.*$/, '')
    .replace(/^UniqueID_ConclusionAssociateRelationType_/, '')
    .replace(/^ConclusionAssociateRelationType_/, '')
    .replace(/^UniqueID_/, '');
}

export function recordDisplayLabel(record) {
  if (!record) return '';
  if (record.recordType === 'Person') return localizeNoName(personSummary(record)?.fullName || '') || record.recordName;
  if (record.recordType === 'Family') return familySummary(record)?.familyName || fieldText(record, ['cached_familyName']) || record.recordName;
  if (record.recordType === 'Place') return placeSummary(record)?.displayName || placeSummary(record)?.name || record.recordName;
  if (record.recordType === 'Source') return sourceSummary(record)?.title || record.recordName;
  if (record.recordType === 'TribalAffiliation') {
    return `${affiliationName(record)} (${affiliationLevelLabel(record.fields?.level?.value || 'clan')})`;
  }
  if (record.recordType === 'TribalAffiliationRelation') {
    return fieldText(record, ['cached_personName', 'role', 'notes']) || record.recordName;
  }
  if (record.recordType?.startsWith('Media')) return fieldText(record, ['caption', 'title', 'filename', 'fileName', 'url']) || record.recordName;
  if (record.recordType === 'PersonFact') {
    return [eventTypeLabel(readConclusionType(record), ''), fieldText(record, ['description', 'value', 'text']), formatEventDate(fieldText(record, ['date']))]
      .filter(Boolean)
      .join(', ') || record.recordName;
  }
  if (record.recordType === 'PersonEvent' || record.recordType === 'FamilyEvent') {
    return [eventTypeLabel(readConclusionType(record), '') || fieldText(record, ['description']), formatEventDate(fieldText(record, ['date']))]
      .filter(Boolean)
      .join(', ') || record.recordName;
  }
  return fieldText(record, ['title', 'name', 'text', 'description']) || record.recordName;
}

async function loadRecordPool(types) {
  const client = getAppDataClient();
  const rows = await Promise.all(types.map((type) => client.records.query(type, { limit: 100000 })));
  const records = rows.flatMap((row) => row.records);
  records.sort((a, b) => compareStrings(recordDisplayLabel(a), recordDisplayLabel(b)));
  return records;
}

function Empty({ title, hint }) {
  const readMode = useEditorReadMode();
  return <p className="mb-3 text-sm text-muted-foreground">{readMode || !hint ? title : hint}</p>;
}

/** Attached records, separated by a hairline: they sit inside a section card already. */
const ROWS_CLASS = 'mb-3 divide-y divide-border';

function RelationRow({ rel, target, label, typeLabel, children, onRemove, onLineage }) {
  const { t } = useTranslation();
  return (
    <div className="py-3 first:pt-0">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium"><bdi>{label || recordDisplayLabel(target) || t('related.missingRecord')}</bdi></div>
          <div className="text-xs text-muted-foreground">{typeLabel}</div>
        </div>
        {onLineage ? <Button variant="ghost" onClick={onLineage}>{t('related.viewLineage')}</Button> : null}
        <Button variant="ghost" className="text-destructive-text" onClick={onRemove} title={t('related.detachHint')}>{t('related.detach')}</Button>
      </div>
      {children}
    </div>
  );
}

/**
 * The "attach a new one" row at the foot of every related-record editor.
 *
 * Read mode strips form chrome and hides buttons (`.record-editor-read`), which
 * leaves these rows as a line of orphaned select text — "Picture", "Select
 * media…" — under an empty state, with nothing to operate. There is nothing to
 * read in a composer, so it is not rendered at all in read mode.
 */
function Composer({ className, children }) {
  const readMode = useEditorReadMode();
  if (readMode) return null;
  return <div className={className}>{children}</div>;
}

function mediaPictureIdentifier(record) {
  return record?.fields?.pictureFileIdentifier?.value
    || record?.fields?.thumbnailFileIdentifier?.value
    || record?.recordName
    || '';
}

// Owner record types that carry a primary "entry image" (thumbnailFileIdentifier).
const ENTRY_IMAGE_OWNERS = ['Person', 'Family', 'Source', 'Place'];

export function MediaRelationsEditor({ ownerRecordName, ownerRecordType, onChanged, emptyHint }) {
  const { t } = useTranslation();
  const [relations, setRelations] = useState([]);
  const [media, setMedia] = useState([]);
  const [mediaType, setMediaType] = useState(MEDIA_TYPES[0]);
  const [mediaId, setMediaId] = useState('');
  const [ownerThumb, setOwnerThumb] = useState('');

  const supportsEntryImage = ENTRY_IMAGE_OWNERS.includes(ownerRecordType);

  const reload = useCallback(async () => {
    if (!ownerRecordName) return;
    const client = getAppDataClient();
    const [relRows, pool, owner] = await Promise.all([
      client.records.query('MediaRelation', { referenceField: 'target', referenceValue: ownerRecordName, limit: 100000 }),
      loadRecordPool(MEDIA_TYPES),
      client.records.get(ownerRecordName),
    ]);
    const byId = new Map(pool.map((record) => [record.recordName, record]));
    setMedia(pool);
    setOwnerThumb(owner?.fields?.thumbnailFileIdentifier?.value || '');
    setRelations(relRows.records.map((rel) => ({
      rel,
      target: byId.get(readRef(rel.fields?.media)),
    })));
  }, [ownerRecordName]);

  useEffect(() => { reload(); }, [reload]);

  const setEntryImage = useCallback(async (mediaRecord, makePrimary) => {
    if (!ownerRecordName) return;
    const owner = await getAppDataClient().records.get(ownerRecordName);
    if (!owner) return;
    const fields = { ...owner.fields };
    if (makePrimary) fields.thumbnailFileIdentifier = { value: mediaPictureIdentifier(mediaRecord), type: 'STRING' };
    else delete fields.thumbnailFileIdentifier;
    await saveWithChangeLog({ ...owner, fields });
    await reload();
    onChanged?.();
  }, [onChanged, ownerRecordName, reload]);

  const filteredMedia = useMemo(() => media.filter((record) => record.recordType === mediaType), [media, mediaType]);
  const attachedIds = useMemo(() => new Set(relations.map(({ rel }) => readRef(rel.fields?.media)).filter(Boolean)), [relations]);

  const addRelation = useCallback(async () => {
    if (!ownerRecordName || !mediaId || attachedIds.has(mediaId)) return;
    const rec = {
      recordName: uuid('mr'),
      recordType: 'MediaRelation',
      fields: {
        media: writeRef(mediaId, mediaType),
        target: writeRef(ownerRecordName, ownerRecordType),
        targetType: { value: ownerRecordType, type: 'STRING' },
        order: { value: relations.length, type: 'DOUBLE' },
      },
    };
    await createWithChangeLog(rec);
    setMediaId('');
    await reload();
    onChanged?.();
  }, [attachedIds, mediaId, mediaType, onChanged, ownerRecordName, ownerRecordType, relations.length, reload]);

  const removeRelation = useCallback(async (rel) => {
    await deleteWithChangeLog(rel.recordName, 'MediaRelation');
    await reload();
    onChanged?.();
  }, [onChanged, reload]);

  return (
    <div>
      {relations.length === 0 ? (
        <Empty
          title={t('related.noMedia')}
          hint={emptyHint || t('related.noMediaHint')}
        />
      ) : (
        <div className={ROWS_CLASS}>
          {relations.map(({ rel, target }) => {
            const isPicture = target?.recordType === 'MediaPicture';
            const isEntry = supportsEntryImage && isPicture && !!ownerThumb && ownerThumb === mediaPictureIdentifier(target);
            return (
              <RelationRow
                key={rel.recordName}
                rel={rel}
                target={target}
                typeLabel={recordTypeName(t, target?.recordType || 'MediaRelation')}
                onRemove={() => removeRelation(rel)}
              >
                {supportsEntryImage && isPicture && (
                  <div className="mt-1.5">
                    <Button variant="ghost" className={isEntry ? 'text-interactive' : undefined} onClick={() => setEntryImage(target, !isEntry)} title={isEntry ? t('related.entryImageRemoveHint') : t('related.entryImageUseHint')}>
                      {isEntry ? t('related.entryImageRemove') : t('related.entryImageUse')}
                    </Button>
                  </div>
                )}
              </RelationRow>
            );
          })}
        </div>
      )}
      <Composer className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_auto]">
        <select value={mediaType} onChange={(e) => { setMediaType(e.target.value); setMediaId(''); }} className={inputClass} aria-label={t('related.mediaType')}>
          {MEDIA_TYPES.map((type) => <option key={type} value={type}>{recordTypeName(t, type)}</option>)}
        </select>
        <select value={mediaId} onChange={(e) => setMediaId(e.target.value)} className={inputClass} aria-label={t('related.mediaRecord')} dir="auto">
          <option value="">{t('related.selectMedia')}</option>
          {filteredMedia.map((record) => (
            <option key={record.recordName} value={record.recordName} disabled={attachedIds.has(record.recordName)}>
              {recordDisplayLabel(record)}
            </option>
          ))}
        </select>
        <Button className="h-10" onClick={addRelation} disabled={!mediaId || attachedIds.has(mediaId)}>{t('related.attachNow')}</Button>
      </Composer>
    </div>
  );
}

export function SourceCitationsEditor({ ownerRecordName, ownerRecordType, ownerRole = 'target', onChanged }) {
  const { t } = useTranslation();
  const [relations, setRelations] = useState([]);
  const [pool, setPool] = useState([]);
  const [selectedType, setSelectedType] = useState(ownerRole === 'source' ? 'Person' : 'Source');
  const [selectedId, setSelectedId] = useState('');
  const [sortMode, setSortMode] = useState('title');
  const [drafts, setDrafts] = useState({});
  const [lineage, setLineage] = useState(null);

  const poolTypes = useMemo(() => ownerRole === 'source' ? CITABLE_TARGET_TYPES : ['Source'], [ownerRole]);
  const queryField = ownerRole === 'source' ? 'source' : 'target';
  const relatedField = ownerRole === 'source' ? 'target' : 'source';

  const reload = useCallback(async () => {
    if (!ownerRecordName) return;
    const [relRows, poolRecords] = await Promise.all([
      getAppDataClient().records.query('SourceRelation', { referenceField: queryField, referenceValue: ownerRecordName, limit: 100000 }),
      loadRecordPool(poolTypes),
    ]);
    const byId = new Map(poolRecords.map((record) => [record.recordName, record]));
    setPool(poolRecords);
    setRelations(relRows.records.map((rel) => ({
      rel,
      target: byId.get(readRef(rel.fields?.[relatedField])),
    })));
    setDrafts(Object.fromEntries(relRows.records.map((rel) => [
      rel.recordName,
      {
        ...readCitationEvidence(rel),
        sourceQuality: readCertainty(rel, 'sourceQuality'),
        informationQuality: readCertainty(rel, 'informationQuality'),
        evidenceQuality: readCertainty(rel, 'evidenceQuality'),
      },
    ])));
  }, [ownerRecordName, poolTypes, queryField, relatedField]);

  useEffect(() => { reload(); }, [reload]);

  const filteredPool = useMemo(() => pool.filter((record) => record.recordType === selectedType), [pool, selectedType]);
  const attachedIds = useMemo(() => new Set(relations.map(({ rel }) => readRef(rel.fields?.[relatedField])).filter(Boolean)), [relations, relatedField]);

  const addRelation = useCallback(async () => {
    if (!ownerRecordName || !selectedId || attachedIds.has(selectedId)) return;
    const sourceId = ownerRole === 'source' ? ownerRecordName : selectedId;
    const sourceType = 'Source';
    const targetId = ownerRole === 'source' ? selectedId : ownerRecordName;
    const targetType = ownerRole === 'source' ? selectedType : ownerRecordType;
    const rec = {
      recordName: uuid('sr'),
      recordType: 'SourceRelation',
      fields: {
        source: writeRef(sourceId, sourceType),
        target: writeRef(targetId, targetType),
        targetType: { value: targetType, type: 'STRING' },
      },
    };
    const batch = await createLineageBatch({ kind: 'manualEdit', sourceName: 'Source citation edit', summary: 'Manual source citation attach' });
    const created = await recordLineageEvent({
      eventType: 'created',
      operation: 'manualEdit',
      sourceRelation: rec,
      source: sourceId,
      target: targetId,
      targetType,
      lineageBatch: batch.recordName,
      details: 'Source citation attached manually.',
    });
    const next = applySourceRelationLineageFields(rec, {
      lineageBatch: batch.recordName,
      operation: 'manualEdit',
      sourceRecord: sourceId,
      targetRecord: targetId,
      createdByEvent: created.recordName,
    });
    await getAppDataClient().records.save(next);
    await logRecordCreated(next, { lineage: { lineageBatch: batch.recordName, operation: 'manualEdit', lineageEvent: created.recordName } });
    setSelectedId('');
    await reload();
    onChanged?.();
  }, [attachedIds, onChanged, ownerRecordName, ownerRecordType, ownerRole, reload, selectedId, selectedType]);

  const saveRelation = useCallback(async (rel) => {
    const draft = drafts[rel.recordName] || {};
    const fields = writeCitationEvidenceFields(rel.fields, draft);
    for (const { key } of CERTAINTY_AXES) {
      const v = draft[key];
      if (v && v !== CERTAINTY.DONT_KNOW) fields[key] = { value: v, type: 'STRING' };
      else delete fields[key];
    }
    const batchId = readRef(rel.fields?.lineageBatch) || (await createLineageBatch({ kind: 'manualEdit', sourceName: 'Source citation edit', summary: 'Manual source citation edit' })).recordName;
    const event = await recordLineageEvent({
      eventType: 'edited',
      operation: 'manualEdit',
      sourceRelation: rel,
      lineageBatch: batchId,
      details: 'Citation evidence edited manually.',
    });
    const next = applySourceRelationLineageFields({ ...rel, fields }, {
      lineageBatch: batchId,
      operation: 'manualEdit',
      updatedByEvent: event.recordName,
    });
    await saveWithChangeLog(next, { lineage: { lineageBatch: batchId, operation: 'manualEdit', lineageEvent: event.recordName } });
    await reload();
    onChanged?.();
  }, [drafts, onChanged, reload]);

  const removeRelation = useCallback(async (rel) => {
    const batchId = readRef(rel.fields?.lineageBatch) || (await createLineageBatch({ kind: 'manualEdit', sourceName: 'Source citation detach', summary: 'Manual source citation detach' })).recordName;
    const event = await recordLineageEvent({
      eventType: 'detached',
      operation: 'manualEdit',
      sourceRelation: rel,
      lineageBatch: batchId,
      details: 'Source citation detached. Source record was not deleted.',
    });
    await getAppDataClient().records.delete(rel.recordName);
    await logRecordDeleted(rel.recordName, 'SourceRelation', { lineage: { lineageBatch: batchId, operation: 'manualEdit', lineageEvent: event.recordName } });
    await reload();
    onChanged?.();
  }, [onChanged, reload]);

  const orderedRelations = useMemo(() => {
    const rows = [...relations];
    if (sortMode === 'certainty') return rows.sort((a, b) => certaintySortKey(b.rel) - certaintySortKey(a.rel));
    if (sortMode === 'date') return rows.sort((a, b) => String(b.target?.fields?.cached_date?.value || b.target?.fields?.date?.value || '').localeCompare(String(a.target?.fields?.cached_date?.value || a.target?.fields?.date?.value || '')));
    if (sortMode === 'page') return rows.sort((a, b) => String(a.rel.fields?.page?.value || '').localeCompare(String(b.rel.fields?.page?.value || ''), undefined, { numeric: true }));
    return rows.sort((a, b) => compareStrings(recordDisplayLabel(a.target), recordDisplayLabel(b.target)));
  }, [relations, sortMode]);

  const showLineage = useCallback(async (rel) => {
    setLineage({ loading: true, relation: rel });
    setLineage(await getCitationLineage(rel.recordName));
  }, []);

  return (
    <div>
      {relations.length === 0 ? (
        <Empty
          title={ownerRole === 'source'
            ? t('related.noReferencedEntries')
            : t('related.noSourceCitations')}
          hint={ownerRole === 'source'
            ? t('related.noReferencedEntriesHint')
            : t('related.noSourceCitationsHint')}
        />
      ) : (
        <>
          {relations.length > 1 ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              {t('common.sort')}
              <select value={sortMode} onChange={(e) => setSortMode(e.target.value)} className={inputClass} aria-label={t('common.sort')}>
                <option value="title">{ownerRole === 'source'
                  ? t('related.sortByTypeTitle')
                  : t('related.sortBySourceTitle')}</option>
                <option value="certainty">{t('related.sortByCertainty')}</option>
                <option value="date">{t('related.sortBySourceDate')}</option>
                <option value="page">{t('related.sortByPage')}</option>
              </select>
            </label>
          ) : null}
          <div className={ROWS_CLASS}>
            {orderedRelations.map(({ rel, target }) => {
              const draft = drafts[rel.recordName] || {};
              return (
                <RelationRow
                  key={rel.recordName}
                  rel={rel}
                  target={target}
                  typeLabel={recordTypeName(t, target?.recordType || rel.fields?.targetType?.value)}
                  label={recordDisplayLabel(target)}
                  onRemove={() => removeRelation(rel)}
                  onLineage={() => showLineage(rel)}
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_auto] mt-2">
                    <input
                      value={draft.page || ''}
                      onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, page: e.target.value } }))}
                      className={inputClass}
                      placeholder={t('related.page')}
                      aria-label={t('related.citationPage')}
                    />
                    <input
                      value={draft.citation || ''}
                      onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, citation: e.target.value } }))}
                      className={inputClass}
                      placeholder={t('related.citationText')}
                      aria-label={t('related.citationText')}
                    />
                    <Button className="h-10" onClick={() => saveRelation(rel)}>{t('common.save')}</Button>
                  </div>
                  <details className="mt-2">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center text-xs text-interactive">{t('related.evidenceDetails')}</summary>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_170px] mt-2">
                    <textarea
                      value={draft.transcription || ''}
                      onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, transcription: e.target.value } }))}
                      className={formClasses.textarea}
                      placeholder={t('related.transcription')}
                      aria-label={t('related.citationTranscription')}
                    />
                    <div className="space-y-2">
                      <select
                        value={draft.confidence || EVIDENCE_CONFIDENCE.UNKNOWN}
                        onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, confidence: e.target.value } }))}
                        className={inputClass}
                        aria-label={t('related.evidenceConfidence')}
                      >
                        {Object.entries(EVIDENCE_CONFIDENCE_LABELS).map(([value]) => (
                          <option key={value} value={value}>{value === EVIDENCE_CONFIDENCE.UNKNOWN ? t('related.confidenceUnset') : t('related.confidenceOption', { level: t(`related.confidence.${value}`) })}</option>
                        ))}
                      </select>
                      <input
                        value={draft.attribution || ''}
                        onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, attribution: e.target.value } }))}
                        className={inputClass}
                        placeholder={t('related.attribution')}
                        aria-label={t('related.citationAttribution')}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 mt-2" role="group" aria-label={t('related.citationCertainty')}>
                    {CERTAINTY_AXES.map(({ key, values }) => (
                      <label key={key} className="text-xs text-muted-foreground">
                        <span className="block mb-0.5">{t('related.qualityAxis', { axis: t(`related.certaintyAxis.${key}`) })}</span>
                        <select
                          value={draft[key] || CERTAINTY.DONT_KNOW}
                          onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, [key]: e.target.value } }))}
                          className={inputClass}
                        >
                          {values.map((value) => (
                            <option key={value} value={value}>{certaintyLabel(t, value)}</option>
                          ))}
                          {!values.includes(draft[key]) && draft[key] ? (
                            <option value={draft[key]}>{certaintyLabel(t, draft[key])}</option>
                          ) : null}
                        </select>
                      </label>
                    ))}
                  </div>
                  </details>
                </RelationRow>
              );
            })}
          </div>
        </>
      )}
      <Composer className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_auto]">
        <select value={selectedType} onChange={(e) => { setSelectedType(e.target.value); setSelectedId(''); }} className={inputClass} aria-label={ownerRole === 'source'
          ? t('related.citationTargetType')
          : t('related.citationSourceType')}>
          {poolTypes.map((type) => <option key={type} value={type}>{recordTypeName(t, type)}</option>)}
        </select>
        <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className={inputClass} aria-label={ownerRole === 'source'
          ? t('related.citationTargetRecord')
          : t('related.citationSourceRecord')} dir="auto">
          <option value="">{ownerRole === 'source'
            ? t('related.selectTarget')
            : t('related.selectSource')}</option>
          {filteredPool.map((record) => (
            <option key={record.recordName} value={record.recordName} disabled={attachedIds.has(record.recordName)}>
              {recordDisplayLabel(record)}
            </option>
          ))}
        </select>
        <Button className="h-10" onClick={addRelation} disabled={!selectedId || attachedIds.has(selectedId)}>{t('related.attachNow')}</Button>
      </Composer>
      {lineage && (
        <LineageDrawer lineage={lineage} onClose={() => setLineage(null)} />
      )}
    </div>
  );
}

function LineageDrawer({ lineage, onClose }) {
  const { t } = useTranslation();
  const relation = lineage?.relation;
  const events = lineage?.events || [];
  const batch = lineage?.batch;
  const citation = relation ? readCitationEvidence(relation) : {};
  const operationLabel = (value) => t(`related.lineage.operation.${value || 'unknown'}`, { defaultValue: t('related.lineage.operation.unknown') });
  return (
    <Sheet
      title={t('related.lineage.title')}
      ariaLabel={t('related.lineage.title')}
      scroll="card"
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      {lineage.loading ? (
        <p className="text-sm text-muted-foreground">{t('related.lineage.loading')}</p>
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <LineageFact label={t('related.lineage.source')}>{recordDisplayLabel(lineage.source) || t('common.unknown')}</LineageFact>
            <LineageFact label={t('related.lineage.target')}>{recordDisplayLabel(lineage.target) || t('common.unknown')}</LineageFact>
            <LineageFact label={t('related.page')}>{citation.page}</LineageFact>
            <LineageFact label={t('related.lineage.citation')}>{citation.citation}</LineageFact>
            <LineageFact label={t('related.transcription')}>{citation.transcription}</LineageFact>
            <LineageFact label={t('related.lineage.batch')}>
              {operationLabel(relation?.fields?.lineageOperation?.value || batch?.fields?.kind?.value)}
            </LineageFact>
          </dl>
          <div>
            <h3 className="mb-2 text-sm font-medium">{t('related.lineage.timeline')}</h3>
            {events.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('related.lineage.unknownOrigin')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {events.map((event) => (
                  <li key={event.recordName} className="py-2 text-sm">
                    {t(`related.lineage.eventType.${event.fields?.eventType?.value || 'edited'}`, { defaultValue: event.fields?.eventType?.value || '' })}
                    <div className="text-xs text-muted-foreground">
                      {[formatDateTime(event.fields?.timestamp?.value), operationLabel(event.fields?.operation?.value)].filter(Boolean).join(' · ')}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function LineageFact({ label, children }) {
  if (!children) return null;
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words"><bdi>{children}</bdi></dd>
    </>
  );
}

export function AssociateRelationsEditor({ ownerRecordName, ownerRecordType, relationTypes, onChanged }) {
  const { t } = useTranslation();
  const [relations, setRelations] = useState([]);
  const [persons, setPersons] = useState([]);
  const [typeId, setTypeId] = useState(relationTypes?.[0]?.id || '');
  const [personId, setPersonId] = useState('');
  const [newDate, setNewDate] = useState('');
  const [drafts, setDrafts] = useState({});

  const ownerField = ownerRecordType === 'Family' ? 'sourceFamily' : 'sourcePerson';

  const reload = useCallback(async () => {
    if (!ownerRecordName) return;
    const client = getAppDataClient();
    const [relRows, personRows] = await Promise.all([
      client.records.query('AssociateRelation', { referenceField: ownerField, referenceValue: ownerRecordName, limit: 100000 }),
      client.records.query('Person', { limit: 100000 }),
    ]);
    const sortedPersons = personRows.records.sort((a, b) => compareStrings(recordDisplayLabel(a), recordDisplayLabel(b)));
    const personsById = new Map(sortedPersons.map((person) => [person.recordName, person]));
    setPersons(sortedPersons);
    setRelations(relRows.records.map((rel) => ({
      rel,
      target: personsById.get(readRef(rel.fields?.targetPerson)),
    })));
    setDrafts(Object.fromEntries(relRows.records.map((rel) => [
      rel.recordName,
      {
        type: stripConclusionId(readRef(rel.fields?.relationType) || rel.fields?.type?.value || ''),
        targetPerson: readRef(rel.fields?.targetPerson) || '',
        date: rel.fields?.date?.value || '',
      },
    ])));
  }, [ownerField, ownerRecordName]);

  useEffect(() => { reload(); }, [reload]);

  const relationLabel = useCallback((id) => localizeTypeOptions(relationTypes).find((type) => type.id === id)?.label || id || t('record.type.AssociateRelation'), [relationTypes, t]);

  const addRelation = useCallback(async () => {
    if (!ownerRecordName || !typeId || !personId) return;
    const targetPerson = persons.find((person) => person.recordName === personId);
    const rec = {
      recordName: uuid('ar'),
      recordType: 'AssociateRelation',
      fields: {
        [ownerField]: writeRef(ownerRecordName, ownerRecordType),
        targetPerson: writeRef(personId, 'Person'),
        relationType: writeRef(typeId, 'ConclusionAssociateRelationType'),
        type: { value: typeId, type: 'STRING' },
        cached_targetName: { value: recordDisplayLabel(targetPerson), type: 'STRING' },
        ...(newDate ? { date: { value: newDate, type: 'STRING' } } : {}),
      },
    };
    await createWithChangeLog(rec);
    setPersonId('');
    setNewDate('');
    await reload();
    onChanged?.();
  }, [newDate, onChanged, ownerField, ownerRecordName, ownerRecordType, personId, persons, reload, typeId]);

  const saveRelation = useCallback(async (rel) => {
    const draft = drafts[rel.recordName] || {};
    const targetPerson = persons.find((person) => person.recordName === draft.targetPerson);
    const fields = {
      ...rel.fields,
      [ownerField]: writeRef(ownerRecordName, ownerRecordType),
      targetPerson: writeRef(draft.targetPerson, 'Person'),
      relationType: writeRef(draft.type, 'ConclusionAssociateRelationType'),
      type: { value: draft.type, type: 'STRING' },
      cached_targetName: { value: recordDisplayLabel(targetPerson), type: 'STRING' },
    };
    if (draft.date) fields.date = { value: draft.date, type: 'STRING' };
    else delete fields.date;
    await saveWithChangeLog({ ...rel, fields });
    await reload();
    onChanged?.();
  }, [drafts, onChanged, ownerField, ownerRecordName, ownerRecordType, persons, reload]);

  const removeRelation = useCallback(async (rel) => {
    await deleteWithChangeLog(rel.recordName, 'AssociateRelation');
    await reload();
    onChanged?.();
  }, [onChanged, reload]);

  return (
    <div>
      {relations.length === 0 ? (
        <Empty
          title={t('related.noInfluential')}
          hint={t('related.noInfluentialHint')}
        />
      ) : (
        <div className={ROWS_CLASS}>
          {relations.map(({ rel, target }) => {
            const draft = drafts[rel.recordName] || {};
            return (
              <RelationRow
                key={rel.recordName}
                rel={rel}
                target={target}
                typeLabel={relationLabel(draft.type)}
                onRemove={() => removeRelation(rel)}
              >
                <div className="grid grid-cols-1 gap-2 md:grid-cols-[160px_1fr_140px_auto] mt-2">
                  <select
                    value={draft.type || ''}
                    onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, type: e.target.value } }))}
                    className={inputClass}
                    aria-label={t('related.associateType')}
                  >
                    <option value="">{t('related.selectRelationType')}</option>
                    {localizeTypeOptions(relationTypes).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
                  </select>
                  <select
                    value={draft.targetPerson || ''}
                    onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, targetPerson: e.target.value } }))}
                    className={inputClass}
                    aria-label={t('related.associatePerson')}
                    dir="auto"
                  >
                    <option value="">{t('related.selectPerson')}</option>
                    {persons.map((person) => <option key={person.recordName} value={person.recordName}>{recordDisplayLabel(person)}</option>)}
                  </select>
                  <input
                    value={draft.date || ''}
                    onChange={(e) => setDrafts((state) => ({ ...state, [rel.recordName]: { ...draft, date: e.target.value } }))}
                    className={inputClass}
                    placeholder={t('common.date')}
                    aria-label={t('related.associateDate')}
                  />
                  <Button className="h-10" onClick={() => saveRelation(rel)} disabled={!draft.type || !draft.targetPerson}>{t('common.save')}</Button>
                </div>
              </RelationRow>
            );
          })}
        </div>
      )}
      <Composer className="grid grid-cols-1 gap-2 md:grid-cols-[160px_1fr_140px_auto]">
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className={inputClass} aria-label={t('related.newAssociateType')}>
          {localizeTypeOptions(relationTypes).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
        </select>
        <select value={personId} onChange={(e) => setPersonId(e.target.value)} className={inputClass} aria-label={t('related.newAssociatePerson')} dir="auto">
          <option value="">{t('related.selectPerson')}</option>
          {persons.map((person) => <option key={person.recordName} value={person.recordName}>{recordDisplayLabel(person)}</option>)}
        </select>
        <input value={newDate} onChange={(e) => setNewDate(e.target.value)} className={inputClass} placeholder={t('related.dateOptional')} aria-label={t('related.newAssociateDate')} />
        <Button className="h-10" onClick={addRelation} disabled={!personId || !typeId}>{t('related.attachNow')}</Button>
      </Composer>
    </div>
  );
}

export function NotesEditor({ ownerRecordName, ownerRecordType, onChanged }) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState([]);
  // Removing the last note still has to be saved.
  const [storedCount, setStoredCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const ownerField = ownerRecordType.toLowerCase();

  const reload = useCallback(async () => {
    if (!ownerRecordName) return;
    const { records } = await getAppDataClient().records.query('Note', { referenceField: ownerField, referenceValue: ownerRecordName, limit: 100000 });
    setStoredCount(records.length);
    setNotes(records.map((record) => ({
      recordName: record.recordName,
      title: record.fields?.title?.value || '',
      text: record.fields?.text?.value || record.fields?.note?.value || '',
    })));
  }, [ownerField, ownerRecordName]);

  useEffect(() => { reload(); }, [reload]);

  const saveNotes = useCallback(async () => {
    if (!ownerRecordName) return;
    setSaving(true);
    const existing = (await getAppDataClient().records.query('Note', { referenceField: ownerField, referenceValue: ownerRecordName, limit: 100000 })).records;
    const keep = new Set();
    for (const note of notes) {
      if (!note.title && !note.text) continue;
      const fields = {
        [ownerField]: writeRef(ownerRecordName, ownerRecordType),
        target: writeRef(ownerRecordName, ownerRecordType),
        targetType: { value: ownerRecordType, type: 'STRING' },
      };
      if (note.title) fields.title = { value: note.title, type: 'STRING' };
      if (note.text) {
        fields.text = { value: note.text, type: 'STRING' };
        fields.note = { value: note.text, type: 'STRING' };
      }
      if (note.recordName) {
        const previous = existing.find((record) => record.recordName === note.recordName);
        if (previous) {
          keep.add(note.recordName);
          await saveWithChangeLog({ ...previous, fields: { ...previous.fields, ...fields } });
        }
      } else {
        const record = { recordName: uuid('note'), recordType: 'Note', fields };
        await createWithChangeLog(record);
        keep.add(record.recordName);
      }
    }
    for (const previous of existing) {
      if (!keep.has(previous.recordName)) {
        await deleteWithChangeLog(previous.recordName, 'Note');
      }
    }
    await reload();
    setSaving(false);
    onChanged?.();
  }, [notes, onChanged, ownerField, ownerRecordName, ownerRecordType, reload]);

  return (
    <div>
      {notes.length === 0 ? (
        <Empty
          title={t('related.noNotes')}
          hint={t('related.noNotesHint')}
        />
      ) : (
        <div className={ROWS_CLASS}>
          {notes.map((note, index) => (
            <div key={note.recordName || index} className="py-3 first:pt-0">
              <input
                value={note.title}
                onChange={(e) => setNotes((items) => items.map((item, i) => i === index ? { ...item, title: e.target.value } : item))}
                className={inputClass}
                placeholder={t('common.title')}
                aria-label={t('related.noteTitle')}
              />
              <textarea
                value={note.text}
                onChange={(e) => setNotes((items) => items.map((item, i) => i === index ? { ...item, text: e.target.value } : item))}
                className={`${formClasses.textarea} mt-2`}
                rows={3}
                placeholder={t('related.noteText')}
                aria-label={t('related.noteText')}
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <DictationButton value={note.text} onChange={(text) => setNotes((items) => items.map((item, i) => i === index ? { ...item, text } : item))} />
                <Button variant="ghost" className="text-destructive-text" onClick={() => setNotes((items) => items.filter((_, i) => i !== index))}>{t('common.remove')}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Composer className="flex gap-2">
        <Button className="h-10 fine:h-8" onClick={() => setNotes((items) => [...items, { title: '', text: '' }])}>{t('related.addNote')}</Button>
        {notes.length || storedCount ? <Button className="h-10 fine:h-8" onClick={saveNotes} disabled={saving}>
          {saving ? t('common.saving') : t('related.saveNotes')}
        </Button> : null}
      </Composer>
    </div>
  );
}
