import React, { useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { formatInteger } from '../lib/i18n.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';

export function FamilySearchApproveAllSheet({ tasks, onApprove, onClose }) {
  const { t, localization } = useTranslation();
  const dialogRef = useRef(null);
  const [queue] = useState(() => [...tasks]);
  const [phase, setPhase] = useState('confirm');
  const [progress, setProgress] = useState([]);

  useSheetBehavior(dialogRef, () => { if (phase !== 'running') onClose(); });

  const run = async () => {
    setPhase('running');
    const results = [];
    for (const task of queue) {
      setProgress([...results, { id: task.id, name: task.personName, status: 'running' }]);
      try {
        await onApprove(task);
        results.push({ id: task.id, name: task.personName, status: 'approved' });
      } catch (error) {
        results.push({ id: task.id, name: task.personName, status: 'failed', error: error?.message || String(error) });
      }
      setProgress([...results]);
    }
    setPhase('summary');
  };

  const approved = progress.filter((item) => item.status === 'approved').length;
  const failed = progress.filter((item) => item.status === 'failed').length;
  const count = (value) => formatInteger(value, localization);
  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.finish.title')}
      ariaLabel={t('familySearch.finish.title')}
      maxWidth="max-w-md"
      align="center"
      footer={phase === 'confirm' ? (
        <>
          <Button size="md" onClick={onClose}>{t('common.cancel')}</Button>
          <Button data-autofocus variant="primary" size="md" onClick={run}>{t('familySearch.finish.ok')}</Button>
        </>
      ) : phase === 'summary' ? <Button size="md" onClick={onClose}>{t('common.close')}</Button> : null}
    >
      <p className="text-sm" role="status">
        {phase === 'confirm'
          ? t('familySearch.finish.question', { count: queue.length, formatted: count(queue.length) })
          : t('familySearch.finish.progress', { done: count(approved), total: count(queue.length) })}
      </p>
      {failed ? (
        <>
          <p className="text-sm text-destructive-text">{t('familySearch.finish.failed')}</p>
          <ul className="max-h-60 divide-y divide-border overflow-auto text-sm">
            {progress.filter((item) => item.status === 'failed').map((item) => <li key={item.id} className="py-2"><bdi>{item.name}</bdi></li>)}
          </ul>
        </>
      ) : null}
    </Sheet>
  );
}
