/**
 * Templates: which details a source or a place can hold, in what order, and
 * the types of events, facts and names. MacFamilyTree keeps these as records;
 * one kind of them is shown at a time.
 */
import { sourceTemplateFieldName, sourceTemplateName } from '../lib/sourceTemplateNames.js';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PaneCard } from '../components/editors/RecordPane.jsx';
import { SimpleCrudList } from '../components/editors/SimpleCrudList.jsx';
import { TemplateKeyMigrationSheet, UsageCounts } from '../components/TemplateKeyMigrationSheet.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { useRecords } from '../lib/data/useRecords.js';
import { deleteWithChangeLog } from '../lib/recordWrite.js';
import { TEMPLATE_TABS, templateFormFields, templateRecordLabel } from '../lib/templateDefinitions.js';
import { loadTemplateKeyUsage, migrateTemplateKey } from '../lib/templateKeyMigration.js';

const NAME_FIELDS = ['name', 'title', 'internationalName', 'localName', 'localizeableNameKey'];

export default function Templates() {
  const { t } = useTranslation();
  const modal = useModal();
  const [kind, setKind] = useState(TEMPLATE_TABS[0].id);
  const [pendingMigration, setPendingMigration] = useState(null);
  const isTemplateKey = kind === 'SourceTemplateKey' || kind === 'PlaceTemplateKey';

  const { records: sourceTemplates } = useRecords('SourceTemplate');
  const { records: sourceKeys } = useRecords('SourceTemplateKey');
  const { records: placeTemplates } = useRecords('PlaceTemplate');
  const { records: placeKeys } = useRecords('PlaceTemplateKey');
  const named = useMemo(
    () => [...sourceTemplates, ...sourceKeys, ...placeTemplates, ...placeKeys],
    [sourceTemplates, sourceKeys, placeTemplates, placeKeys],
  );
  const byId = useMemo(() => new Map(named.map((record) => [record.recordName, record])), [named]);
  const fields = useMemo(() => templateFormFields(kind, t, named), [kind, t, named]);
  const displayLabel = useCallback((record) => {
    if (record.recordType === 'SourceTemplate') return sourceTemplateName(t, record);
    if (record.recordType === 'SourceTemplateKey') return sourceTemplateFieldName(t, record);
    return templateRecordLabel(record, byId);
  }, [byId, t]);

  const onSaveRecord = useCallback(async (previous, next) => {
    if (!isTemplateKey || !nameChanged(previous, next)) {
      await saveWithChangeLog(next);
      return true;
    }
    const usage = await loadTemplateKeyUsage(previous.recordType, previous.recordName);
    if (usage.summary.total === 0) {
      await saveWithChangeLog(next, { changeKind: 'Template key rename' });
      return true;
    }
    return new Promise((resolve) => {
      setPendingMigration({ mode: 'rename', keyRecord: previous, nextRecord: next, usage, resolve });
    });
  }, [isTemplateKey]);

  const onDeleteRecord = useCallback(async (record) => {
    const usage = await loadTemplateKeyUsage(record.recordType, record.recordName);
    if (usage.summary.total === 0) {
      const confirmed = await confirmDelete(modal, t('templatesPage.deleteUnusedConfirm'), {
        title: t('templatesPage.deleteUnusedTitle'),
        okLabel: t('common.delete'),
      });
      if (!confirmed) return false;
      await deleteWithChangeLog(record.recordName, record.recordType);
      return true;
    }
    return new Promise((resolve) => {
      setPendingMigration({ mode: 'delete', keyRecord: record, nextRecord: null, usage, resolve });
    });
  }, [modal, t]);

  const cancelMigration = useCallback(() => {
    pendingMigration?.resolve(false);
    setPendingMigration(null);
  }, [pendingMigration]);

  const executeMigration = useCallback(async ({ strategy, targetKeyId, renamedRecord }) => {
    if (!pendingMigration) return;
    await migrateTemplateKey({
      recordType: pendingMigration.keyRecord.recordType,
      sourceKeyId: pendingMigration.keyRecord.recordName,
      strategy,
      targetKeyId,
      renamedRecord,
    });
    pendingMigration.resolve(true);
    setPendingMigration(null);
  }, [pendingMigration]);

  const kindName = (id) => t(`templatesPage.tabs.${id}`);

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-4 pt-2 md:px-6">
        <Select
          className="w-full sm:w-80"
          ariaLabel={t('templatesPage.kind')}
          value={kind}
          onChange={setKind}
          options={TEMPLATE_TABS.map(({ id }) => ({ value: id, label: kindName(id) }))}
        />
      </div>
      <div className="min-h-0 flex-1">
        <SimpleCrudList
          key={kind}
          title={t('nav.templates')}
          recordType={kind}
          uuidPrefix={TEMPLATE_TABS.find((entry) => entry.id === kind).uuidPrefix}
          fields={fields}
          displayLabel={displayLabel}
          searchPlaceholder={t('common.search')}
          emptyText={t('templatesPage.nothing')}
          onSaveRecord={isTemplateKey ? onSaveRecord : undefined}
          onDeleteRecord={isTemplateKey ? onDeleteRecord : undefined}
          renderDetailExtra={isTemplateKey ? ({ record }) => <KeyUsage record={record} /> : undefined}
        />
      </div>
      {pendingMigration ? (
        <TemplateKeyMigrationSheet
          mode={pendingMigration.mode}
          keyRecord={pendingMigration.keyRecord}
          nextRecord={pendingMigration.nextRecord}
          usage={pendingMigration.usage}
          onMigrate={executeMigration}
          onCancel={cancelMigration}
        />
      ) : null}
    </div>
  );
}

function nameChanged(previous, next) {
  return NAME_FIELDS.some((field) => String(previous.fields?.[field]?.value || '') !== String(next.fields?.[field]?.value || ''));
}

function KeyUsage({ record }) {
  const { t } = useTranslation();
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    loadTemplateKeyUsage(record.recordType, record.recordName).then((usage) => {
      if (!cancelled) setSummary(usage.summary);
    });
    return () => { cancelled = true; };
  }, [record.recordName, record.recordType, record.modified?.timestamp]);

  return (
    <PaneCard title={t('templatesPage.usage.title')}>
      {summary ? <UsageCounts summary={summary} /> : <p className="text-sm text-muted-foreground">{t('templatesPage.usage.loading')}</p>}
    </PaneCard>
  );
}
