import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { TEMPLATE_KEY_MIGRATION_STRATEGIES } from '../lib/templateKeyMigration.js';
import { templateRecordLabel } from '../lib/templateDefinitions.js';
import { Button } from './ui/Button.jsx';
import { Select } from './ui/Select.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { PaneField } from './editors/RecordPane.jsx';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';

export function TemplateKeyMigrationSheet({ mode, keyRecord, nextRecord, usage, onMigrate, onCancel }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const [strategy, setStrategy] = useState(mode === 'rename' ? TEMPLATE_KEY_MIGRATION_STRATEGIES.PRESERVE : TEMPLATE_KEY_MIGRATION_STRATEGIES.MAP);
  const [targetKeyId, setTargetKeyId] = useState(usage.keys[0]?.recordName || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    dialogRef.current?.querySelector('input, select, button')?.focus();
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || saving) return;
      event.preventDefault();
      onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onCancel, saving]);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await onMigrate({ strategy, targetKeyId, renamedRecord: nextRecord });
    } catch {
      setError(t('templatesPage.migration.failed'));
      setSaving(false);
    }
  };

  return (
    <Sheet
      dialogRef={dialogRef}
      ariaLabel={t('templatesPage.migration.ariaLabel')}
      title={mode === 'rename' ? t('templatesPage.migration.renameTitle') : t('templatesPage.migration.deleteTitle')}
      subtitle={t('templatesPage.migration.subtitle', { name: templateRecordLabel(keyRecord) })}
      maxWidth="max-w-xl"
      scroll="body"
      footer={(
        <>
          <Button size="md" onClick={onCancel} disabled={saving}>{t('templatesPage.migration.cancel')}</Button>
          <Button
            variant={strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.ABANDON ? 'destructive' : 'primary'}
            size="md"
            disabled={saving || (strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.MAP && !targetKeyId)}
            onClick={submit}
          >
            {saving ? t('templatesPage.migration.migrating') : t('templatesPage.migration.continue')}
          </Button>
        </>
      )}
    >
      <UsageCounts summary={usage.summary} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t('templatesPage.migration.chooseAction')}</legend>
        {mode === 'rename' && (
          <MigrationOption
            checked={strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.PRESERVE}
            onChange={() => setStrategy(TEMPLATE_KEY_MIGRATION_STRATEGIES.PRESERVE)}
            title={t('templatesPage.migration.preserveTitle')}
            description={t('templatesPage.migration.preserveDescription')}
          />
        )}
        <MigrationOption
          checked={strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.MAP}
          onChange={() => setStrategy(TEMPLATE_KEY_MIGRATION_STRATEGIES.MAP)}
          title={t('templatesPage.migration.mapTitle')}
          description={t('templatesPage.migration.mapDescription')}
        />
        {strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.MAP && (
          <div className="ps-7">
            <PaneField label={t('templatesPage.migration.targetKey')} hint={t('templatesPage.migration.collisionHint')}>
              <Select
                className="w-full"
                ariaLabel={t('templatesPage.migration.targetKey')}
                value={targetKeyId}
                onChange={setTargetKeyId}
                options={[
                  { value: '', label: t('templatesPage.migration.chooseTarget') },
                  ...usage.keys.map((record) => ({ value: record.recordName, label: templateRecordLabel(record) })),
                ]}
              />
            </PaneField>
          </div>
        )}
        <MigrationOption
          checked={strategy === TEMPLATE_KEY_MIGRATION_STRATEGIES.ABANDON}
          onChange={() => setStrategy(TEMPLATE_KEY_MIGRATION_STRATEGIES.ABANDON)}
          title={t('templatesPage.migration.abandonTitle')}
          description={t('templatesPage.migration.abandonDescription')}
          destructive
        />
      </fieldset>
      {error && <p className="text-sm text-destructive-text" role="alert">{error}</p>}
    </Sheet>
  );
}

export function UsageCounts({ summary }) {
  const { t, localization } = useTranslation();
  const counts = [
    [summary.recordCount, 'records'],
    [summary.valueCount, 'values'],
    [summary.templateCount, 'templates'],
    [summary.relationCount, 'relations'],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      {counts.map(([value, key]) => (
        <div key={key} className="flex flex-col-reverse">
          <dt className="text-xs text-muted-foreground">{t(`templatesPage.usage.${key}`)}</dt>
          <dd className="text-base font-semibold tabular-nums">{formatInteger(value, localization)}</dd>
        </div>
      ))}
    </dl>
  );
}

function MigrationOption({ checked, onChange, title, description, destructive = false }) {
  return (
    <label className={cn('flex cursor-pointer gap-3 rounded-lg p-3', checked ? 'bg-secondary' : 'hover:bg-accent')}>
      <input type="radio" name="template-key-migration" checked={checked} onChange={onChange} className="mt-1" />
      <span>
        <span className={cn('block text-sm font-medium', destructive && 'text-destructive-text')}>{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

export default TemplateKeyMigrationSheet;
