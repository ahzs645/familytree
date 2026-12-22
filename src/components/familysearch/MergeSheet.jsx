import React, { useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { mergeFamilySearchPersons, readFamilySearchMergeAnalysis } from '../../lib/familySearchApi.js';
import { useSheetBehavior } from '../editors/useSheetBehavior.js';
import { Button } from '../ui/Button.jsx';
import { Input, Textarea } from '../ui/Input.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { familySearchErrorText } from './errorText.js';

const lines = (value) => String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/** Joining two entries for the same person on FamilySearch itself. */
export function MergeSheet({ config, survivorId = '', onClose }) {
  const { t } = useTranslation();
  const modal = useModal();
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onClose);
  const [form, setForm] = useState({ survivorId, duplicateId: '', reason: '', copy: '', remove: '' });
  const [answer, setAnswer] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const bothIds = Boolean(form.survivorId.trim() && form.duplicateId.trim());
  const change = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const run = async (work) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (error) {
      setProblem(familySearchErrorText(error, t));
    } finally {
      setBusy(false);
    }
  };
  const onCheck = () => run(async () => {
    setAnswer(await readFamilySearchMergeAnalysis(config, form.survivorId.trim(), form.duplicateId.trim()));
  });
  const onMerge = async () => {
    const ok = await modal.confirm(t('familySearch.merge.question', { duplicate: form.duplicateId.trim(), survivor: form.survivorId.trim() }), {
      title: t('familySearch.merge.title'), okLabel: t('familySearch.merge.merge'), destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await mergeFamilySearchPersons(config, {
        survivorId: form.survivorId.trim(),
        duplicateId: form.duplicateId.trim(),
        reason: form.reason,
        resourcesToCopy: lines(form.copy),
        resourcesToDelete: lines(form.remove),
      });
      modal.toast(t('familySearch.merge.done'), { kind: 'success' });
      onClose();
    });
  };
  const field = (key, Control = Input, props = { dir: 'ltr' }) => (
    <label className="block">
      <span className="mb-1 block text-sm">{t(`familySearch.merge.${key}`)}</span>
      <Control value={form[key]} onChange={change(key)} {...props} />
    </label>
  );

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.merge.title')}
      ariaLabel={t('familySearch.merge.title')}
      scroll="card"
      bodyClassName="space-y-4 p-4"
      footer={(
        <>
          <Button size="md" onClick={onClose}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" disabled={busy || !bothIds || !form.reason.trim()} onClick={onMerge}>{t('familySearch.merge.merge')}</Button>
        </>
      )}
    >
      <p className="text-sm text-muted-foreground">{t('familySearch.merge.intro')}</p>
      {field('survivorId')}
      {field('duplicateId')}
      {field('reason', Input, { dir: 'auto' })}
      <Button size="md" disabled={busy || !bothIds} onClick={onCheck}>{t('familySearch.merge.check')}</Button>
      {problem ? <p role="alert" className="text-sm text-destructive-text">{problem}</p> : null}
      {answer ? (
        <>
          <pre dir="ltr" tabIndex={0} aria-label={t('familySearch.merge.answer')} className="max-h-60 overflow-auto rounded-md bg-secondary p-3 text-xs">{JSON.stringify(answer, null, 2)}</pre>
          <p className="text-sm text-muted-foreground">{t('familySearch.merge.resourcesHint')}</p>
          {field('copy', Textarea, { dir: 'ltr', rows: 3 })}
          {field('remove', Textarea, { dir: 'ltr', rows: 3 })}
        </>
      ) : null}
    </Sheet>
  );
}
