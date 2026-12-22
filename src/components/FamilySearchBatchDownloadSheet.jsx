/** Bring in the relatives of somebody on FamilySearch, a few generations at a time. */
import React, { useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { readFamilySearchTree } from '../lib/familySearchApi.js';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { familySearchErrorText } from './familysearch/errorText.js';
import { Button } from './ui/Button.jsx';
import { Input } from './ui/Input.jsx';
import { Sheet } from './ui/Sheet.jsx';

export function FamilySearchBatchDownloadSheet({ config, onClose, onImportPayloads, initialRootId = '' }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [rootId, setRootId] = useState(initialRootId);
  const [generations, setGenerations] = useState(2);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useSheetBehavior(dialogRef, () => { if (!busy) onClose(); });

  const run = async () => {
    setBusy(true);
    setProblem('');
    try {
      const tree = await readFamilySearchTree(config, rootId.trim(), { direction: 'both', generations });
      const payloads = Object.values(tree.payloads || {});
      if (payloads.length) onImportPayloads(payloads);
      else setProblem(t('familySearch.errors.notFound'));
    } catch (error) {
      setProblem(familySearchErrorText(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.menu.relatives')}
      ariaLabel={t('familySearch.menu.relatives')}
      maxWidth="max-w-md"
      align="center"
      footer={(
        <>
          <Button size="md" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" onClick={run} disabled={busy || !rootId.trim()}>
            {t(busy ? 'familySearch.asking' : 'familySearch.batch.get')}
          </Button>
        </>
      )}
    >
      <p className="text-sm text-muted-foreground">{t('familySearch.batch.intro')}</p>
      <label className="block">
        <span className="mb-1 block text-sm">{t('familySearch.id.label')}</span>
        <Input value={rootId} onChange={(event) => setRootId(event.target.value)} placeholder="KW1-ABC" dir="ltr" />
      </label>
      <GenerationsField value={generations} onChange={setGenerations} />
      {problem ? <p role="alert" className="text-sm text-destructive-text">{problem}</p> : null}
    </Sheet>
  );
}

/** One to five generations: every person on the way is a separate request. */
export function GenerationsField({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <label className="block">
      <span className="mb-1 block text-sm">{t('familySearch.remoteTree.generations')}</span>
      <Input type="number" min="1" max="5" className="w-24" value={value} onChange={(event) => onChange(Math.max(1, Math.min(5, Number(event.target.value) || 1)))} />
    </label>
  );
}

export default FamilySearchBatchDownloadSheet;
