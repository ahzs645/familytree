import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { readFamilySearchTree } from '../lib/familySearchApi.js';
import { compareStrings, formatInteger } from '../lib/i18n.js';
import { GenerationsField } from './FamilySearchBatchDownloadSheet.jsx';
import { familySearchErrorText } from './familysearch/errorText.js';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { Select } from './ui/Select.jsx';

export function FamilySearchRemoteTreeSheet({ rootId, config, onImportPayloads, onClose }) {
  const { t, localization } = useTranslation();
  const dialogRef = useRef(null);
  const [direction, setDirection] = useState('ancestors');
  const [generations, setGenerations] = useState(2);
  const [tree, setTree] = useState(null);
  const [selectedId, setSelectedId] = useState(rootId);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useSheetBehavior(dialogRef, () => { if (!busy) onClose(); });

  const load = async () => {
    setBusy(true);
    setStatus(t('familySearch.asking'));
    try {
      const next = await readFamilySearchTree(config, rootId, { direction, generations });
      setTree(next);
      setSelectedId(rootId);
      setStatus(t('familySearch.remoteTree.loaded', { count: next.nodes.length, formatted: formatInteger(next.nodes.length, localization) }));
    } catch (error) {
      setStatus(familySearchErrorText(error, t));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); /* root/config intentionally trigger the first bounded load */ }, [rootId]); // eslint-disable-line react-hooks/exhaustive-deps

  const nodes = useMemo(() => [...(tree?.nodes || [])].sort((a, b) => a.depth - b.depth || compareStrings(a.name, b.name, localization)), [localization, tree]);
  const selectedPayload = useMemo(() => {
    const payload = tree?.payloads?.[selectedId];
    const person = payload?.persons?.find((candidate) => candidate.id === selectedId) || payload?.person;
    return person ? { persons: [person], relationships: [] } : null;
  }, [selectedId, tree]);

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.actions.relatives')}
      ariaLabel={t('familySearch.actions.relatives')}
      scroll="card"
      footer={(
        <>
          <Button size="md" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" disabled={!selectedPayload || busy} onClick={() => onImportPayloads([selectedPayload])}>
            {t('familySearch.remoteTree.add')}
          </Button>
        </>
      )}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-40 flex-1">
          <span className="mb-1 block text-sm">{t('familySearch.show')}</span>
          <Select
            value={direction}
            onChange={setDirection}
            ariaLabel={t('familySearch.show')}
            options={['ancestors', 'descendants', 'both'].map((value) => ({ value, label: t(`familySearch.remoteTree.${value}`) }))}
          />
        </label>
        <GenerationsField value={generations} onChange={setGenerations} />
        <Button size="md" disabled={busy} onClick={load}>{t('familySearch.remoteTree.update')}</Button>
      </div>
      {status ? <p className="text-sm text-muted-foreground" role="status">{status}</p> : null}
      <ul className="-mx-2">
        {nodes.map((node) => (
          <li key={node.id} style={{ paddingInlineStart: `${Math.min(4, node.depth || 0) * 16}px` }}>
            <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-2 py-2 ${selectedId === node.id ? 'bg-selected' : 'hover:bg-accent'}`}>
              <input type="radio" name="familysearch-person" className="size-5 shrink-0 accent-primary" checked={selectedId === node.id} onChange={() => setSelectedId(node.id)} />
              <span className="min-w-0">
                <span className="block text-sm"><bdi>{node.name || node.id}</bdi></span>
                <span className="block text-xs text-muted-foreground"><bdi dir="ltr">{node.id}</bdi></span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export default FamilySearchRemoteTreeSheet;
