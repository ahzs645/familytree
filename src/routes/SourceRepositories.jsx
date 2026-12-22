/** Repositories: the archives, libraries and websites sources are kept in. */
import React, { useCallback, useEffect, useMemo } from 'react';
import { Landmark, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { useRecords } from '../lib/data/useRecords.js';
import { compareStrings, formatInteger } from '../lib/i18n.js';
import { compareListValues } from '../lib/listGrouping.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { deleteWithChangeLog } from '../lib/recordWrite.js';
import { readRef } from '../lib/schema.js';
import { sourceSummary } from '../models/index.js';
import { formatEventDate } from '../utils/formatDate.js';

const CONTACT_FIELDS = [['website', 'url'], ['phone', 'tel'], ['email', 'email'], ['fax', 'tel']];
const ADDRESS_FIELDS = ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country'];
const REPOSITORY_FIELDS = ['name', 'address', ...ADDRESS_FIELDS, ...CONTACT_FIELDS.map(([name]) => name), 'note'];

const repoName = (record) => record?.fields?.name?.value || record?.fields?.title?.value || '';
const sourceTitle = (record) => sourceSummary(record)?.title || '';

export default function SourceRepositories() {
  const { t } = useTranslation();
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryRepositoryId = searchParams.get('repositoryId');
  const {
    rows, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, onCreate, onSave, onToggleLock,
  } = useRecordEditor({
    recordType: 'SourceRepository',
    idPrefix: 'repo',
    fields: REPOSITORY_FIELDS,
    labelOf: repoName,
    createValues: () => ({ name: t('repositoriesPage.newName') }),
  });
  const repositories = useMemo(() => [...rows].sort((a, b) => compareListValues(repoName(a), repoName(b), 'asc', compareStrings)), [rows]);
  const { records: sourceRecords } = useRecords('Source');
  const sourcesByRepository = useMemo(() => {
    const map = new Map();
    for (const source of [...sourceRecords].sort((a, b) => compareStrings(sourceTitle(a), sourceTitle(b)))) {
      const id = readRef(source.fields?.sourceRepository);
      if (id) map.set(id, [...(map.get(id) || []), source]);
    }
    return map;
  }, [sourceRecords]);
  const linkedSources = sourcesByRepository.get(activeId) || [];

  useEffect(() => {
    if (queryRepositoryId && rows.some((repo) => repo.recordName === queryRepositoryId)) setActiveId(queryRepositoryId);
  }, [queryRepositoryId, rows, setActiveId]);

  const onDelete = async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('editor.unlockBeforeDeleting'));
      return;
    }
    const message = linkedSources.length
      ? t('repositoriesPage.deleteLinkedConfirm', { count: linkedSources.length })
      : t('repositoriesPage.deleteConfirm');
    if (!(await confirmDelete(modal, message, { title: t('repositoriesPage.deleteTitle'), okLabel: t('common.delete') }))) return;
    for (const source of linkedSources) {
      const fields = { ...source.fields };
      delete fields.sourceRepository;
      await saveWithChangeLog({ ...source, fields });
    }
    await deleteWithChangeLog(active.recordName, 'SourceRepository');
  };

  const place = (record) => [record.fields?.city?.value, record.fields?.country?.value].filter(Boolean).join(', ');
  const sourceCount = (record) => sourcesByRepository.get(record.recordName)?.length || 0;
  const countText = (count) => t('repositoriesPage.sourceCount', { count, shown: formatInteger(count) });
  const searchText = useCallback((record) => REPOSITORY_FIELDS.map((name) => record.fields?.[name]?.value).filter(Boolean).join(' '), []);

  const locked = isRecordLocked(active);
  const field = (name, props) => <Input dir="auto" value={values[name] || ''} onChange={(event) => setValues({ ...values, [name]: event.target.value })} {...props} />;
  const newRepository = { label: t('repositoriesPage.newRepository'), icon: Plus, onClick: onCreate };

  const detail = active ? (
    <RecordPane
      title={repoName(active) || t('repositoriesPage.untitled')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
    >
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneField label={t('repositoriesPage.name')}>{field('name')}</PaneField>
          <PaneGrid>
            {CONTACT_FIELDS.map(([name, type]) => (
              <PaneField key={name} label={t(`repositoriesPage.${name}`)}>{field(name, { type, dir: 'ltr' })}</PaneField>
            ))}
          </PaneGrid>
        </PaneCard>
        <PaneCard title={t('repositoriesPage.address')}>
          <PaneGrid>
            {ADDRESS_FIELDS.map((name) => (
              <PaneField key={name} label={t(`repositoriesPage.${name}`)}>{field(name)}</PaneField>
            ))}
          </PaneGrid>
          <PaneField label={t('repositoriesPage.fullAddress')} hint={t('repositoriesPage.fullAddressHint')}>
            <Textarea dir="auto" rows={3} value={values.address || ''} onChange={(event) => setValues({ ...values, address: event.target.value })} />
          </PaneField>
        </PaneCard>
        <PaneCard title={t('editor.person.notes')}>
          <Textarea dir="auto" rows={4} aria-label={t('editor.person.notes')} value={values.note || ''} onChange={(event) => setValues({ ...values, note: event.target.value })} />
        </PaneCard>
      </fieldset>
      <PaneCard title={t('repositoriesPage.sources')}>
        <PaneRows
          items={linkedSources}
          empty={t('repositoriesPage.noSources')}
          renderItem={(source) => (
            <PaneRow
              key={source.recordName}
              to={`/sources?sourceId=${encodeURIComponent(source.recordName)}`}
              title={sourceTitle(source) || t('sourcePicker.untitled')}
              meta={[formatEventDate(source.fields?.cached_date?.value || source.fields?.date?.value)].filter(Boolean)}
            />
          )}
        />
      </PaneCard>
    </RecordPane>
  ) : null;

  if (loading && !rows.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <MasterDetailList
      title={t('repositoriesPage.title')}
      items={repositories}
      total={repositories.length}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={queryRepositoryId}
      renderRow={(record) => <ListRowText title={repoName(record) || t('repositoriesPage.untitled')} meta={[place(record), countText(sourceCount(record))].filter(Boolean)} />}
      searchText={searchText}
      placeholder={t('repositoriesPage.search')}
      exportColumns={[
        ...REPOSITORY_FIELDS.filter((name) => name !== 'note').map((name) => ({
          key: name,
          label: t(`repositoriesPage.${name === 'address' ? 'fullAddress' : name}`),
          exportValue: (record) => record.fields?.[name]?.value || '',
        })),
        { key: 'sources', label: t('repositoriesPage.sources'), exportValue: sourceCount },
      ]}
      exportName="repositories"
      primaryAction={newRepository}
      emptyIcon={Landmark}
      emptyTitle={t('repositoriesPage.emptyTitle')}
      emptyHint={t('repositoriesPage.emptyHint')}
      emptyAction={newRepository}
      detail={detail}
    />
  );
}
