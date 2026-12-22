import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../ui/Sheet.jsx';
import { Button } from '../ui/Button.jsx';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { sourceSummary } from '../../models/index.js';
import { attachSourceRelation, attachedSourceIdsForTarget, createQuickSource } from '../../lib/citationLinks.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { compareStrings, matchesSearchText } from '../../lib/i18n.js';
import { Input } from '../ui/Input.jsx';
import { useSheetBehavior } from './useSheetBehavior.js';

/**
 * SourcePickerSheet — inline "cite a source" modal opened from the Unsourced /
 * evidence badge on any conclusion (a fact, event, person, …).
 *
 * Lets the user pick an existing Source or create a new one in place; either way
 * it creates a lineage-tracked SourceRelation linking the source to `target`,
 * then calls `onLinked` so the caller can refresh its evidence state.
 *
 * Props:
 *   target      — { recordName, recordType, label } the conclusion being cited
 *   onClose     — close the modal
 *   onLinked    — called after a citation is attached (refresh evidence)
 *   onManageAll — optional; "Manage all citations…" affordance (e.g. scroll to the
 *                 full Source Citations editor)
 */
export function SourcePickerSheet({ target, onClose, onLinked, onManageAll }) {
  const { t } = useTranslation();
  const [sources, setSources] = useState([]);
  const [attachedIds, setAttachedIds] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onClose);

  const reload = useCallback(async () => {
    if (!target?.recordName) return;
    setLoading(true);
    const [rows, attached] = await Promise.all([
      getAppDataClient().records.query('Source', { limit: 100000 }),
      attachedSourceIdsForTarget(target.recordName),
    ]);
    setSources(rows.records.map((r) => sourceSummary(r)).filter(Boolean));
    setAttachedIds(attached);
    setLoading(false);
  }, [target?.recordName]);

  useEffect(() => { reload(); }, [reload]);

  const filtered = useMemo(() => {
    const list = search.trim() ? sources.filter((s) => matchesSearchText(s.title || '', search)) : sources;
    return [...list].sort((a, b) => compareStrings(a.title || '', b.title || ''));
  }, [sources, search]);

  const link = useCallback(async (sourceId) => {
    if (!target?.recordName || !sourceId || busy || attachedIds.has(sourceId)) return;
    setBusy(true);
    try {
      await attachSourceRelation({ sourceId, targetId: target.recordName, targetType: target.recordType });
      onLinked?.();
      onClose?.();
    } finally {
      setBusy(false);
    }
  }, [attachedIds, busy, onClose, onLinked, target]);

  const createAndLink = useCallback(async () => {
    const title = newTitle.trim();
    if (!title || busy) return;
    setBusy(true);
    try {
      const src = await createQuickSource(title);
      if (src) {
        await attachSourceRelation({ sourceId: src.recordName, targetId: target.recordName, targetType: target.recordType });
        onLinked?.();
      }
      onClose?.();
    } finally {
      setBusy(false);
    }
  }, [busy, newTitle, onClose, onLinked, target]);

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('sourcePicker.title')}
      subtitle={target?.label ? t('sourcePicker.subtitleFor', { label: target.label }) : t('sourcePicker.subtitle')}
      ariaLabel={t('sourcePicker.title')}
      maxWidth="max-w-md"
      scroll="card"
      footer={(
        <>
          {onManageAll ? <Button size="md" variant="ghost" className="me-auto text-interactive" onClick={() => { onClose?.(); onManageAll(); }}>{t('sourcePicker.manageAll')}</Button> : null}
          <Button size="md" onClick={onClose}>{t('common.cancel')}</Button>
        </>
      )}
    >
      <Input type="search" dir="auto" data-autofocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('sourcePicker.search')} aria-label={t('sourcePicker.search')} />
      <div className="max-h-[40vh] overflow-y-auto">
        {loading ? (
          <p className="p-3 text-sm text-muted-foreground">{t('sourcePicker.loading')}</p>
        ) : filtered.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">{sources.length === 0 ? t('sourcePicker.empty') : t('sourcePicker.noMatches')}</p>
        ) : filtered.map((s) => {
          const already = attachedIds.has(s.recordName);
          return (
            <button
              key={s.recordName}
              type="button"
              disabled={busy || already}
              onClick={() => link(s.recordName)}
              className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-start text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="block min-w-0 flex-1 truncate"><bdi>{s.title || t('sourcePicker.untitled')}</bdi></span>
              {already ? <span className="shrink-0 text-xs text-muted-foreground">{t('sourcePicker.cited')}</span> : null}
            </button>
          );
        })}
      </div>
      <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); createAndLink(); }}>
        <Input dir="auto" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder={t('sourcePicker.newTitle')} aria-label={t('sourcePicker.newTitle')} />
        <Button type="submit" size="md" disabled={busy || !newTitle.trim()}>{t('sourcePicker.createAndCite')}</Button>
      </form>
    </Sheet>
  );
}

export default SourcePickerSheet;
