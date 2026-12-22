import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Heart } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { SORT_PROFILES, useSortProfile } from '../components/lists/useSortProfile.js';
import { loadMarriageRows } from '../lib/listData.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { marriageDateColumn, marriageDecadeGroup, partnerColumn, partnersLabel } from './Families.jsx';

export default function MarriageList() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const sortProfile = useSortProfile('marriages', SORT_PROFILES.Marriages, 'marriageDate');

  useEffect(() => {
    let cancelled = false;
    loadMarriageRows().then((next) => { if (!cancelled) setRows(next); });
    return () => { cancelled = true; };
  }, []);

  const columns = useMemo(() => [
    partnerColumn('partner1Name', 'partner1Id', t('marriageList.partner1'), t),
    partnerColumn('partner2Name', 'partner2Id', t('marriageList.partner2'), t),
    marriageDateColumn(t),
    {
      key: 'family',
      label: t('marriageList.family'),
      sortable: false,
      export: false,
      render: (row) => <Link to={`/family/${row.id}`} className="text-interactive hover:underline">{t('marriageList.openFamily')}</Link>,
    },
    { key: 'id', label: t('marriageList.familyId'), defaultVisible: false },
  ], [t]);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    marriageDecadeGroup(t),
  ], [t]);

  const scoped = useScopedRows(rows || [], {
    entityType: 'Family',
    rowIds: (row) => row.id,
  });

  if (!rows) return <div className="p-10 text-muted-foreground">{t('marriageList.loading')}</div>;

  return (
    <ConfigurableListTable
      listId="marriages"
      title={t('marriageList.title')}
      total={rows.length}
      rows={scoped.rows}
      columns={columns}
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      filters={<ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('marriageList.familyScope')} />}
      filterCount={scoped.scopeId ? 1 : 0}
      onResetFilters={() => scoped.setScopeId('')}
      searchPlaceholder={t('marriageList.searchPlaceholder')}
      emptyIcon={Heart}
      emptyTitle={t('marriageList.emptyTitle')}
      emptyHint={t('marriageList.emptyHint')}
      rowHref={(row) => `/family/${row.id}`}
      rowTitle={(row) => partnersLabel(row, t)}
      rowSummary={(row) => row.formattedMarriageDate || t('marriageList.noDate')}
    />
  );
}
