/** The plausibility findings as a table to sort, group and export. */
import React, { useEffect, useMemo, useState } from 'react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { SORT_PROFILES, useSortProfile } from '../components/lists/useSortProfile.js';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { getAppPreferences } from '../lib/appPreferences.js';
import { plausibilityText, runPlausibilityChecks } from '../lib/plausibility.js';
import { recordTypeName } from '../lib/recordText.js';

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 };

const recordHref = (row) => `/${row.recordType === 'Family' ? 'family' : 'person'}/${encodeURIComponent(row.recordName)}`;

export default function PlausibilityList() {
  const { t, localization } = useTranslation();
  const [warnings, setWarnings] = useState(null);
  const [severity, setSeverity] = useState('');
  const sortProfile = useSortProfile('plausibility', SORT_PROFILES.Plausibility, 'severity');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const prefs = await getAppPreferences();
      const found = await runPlausibilityChecks(prefs.plausibility);
      if (!cancelled) setWarnings(found.map((warning, index) => ({ ...warning, id: `${warning.id}-${index}` })));
    })();
    return () => { cancelled = true; };
  }, []);

  const rows = useMemo(
    () => (warnings || []).filter((warning) => !severity || warning.severity === severity),
    [warnings, severity],
  );
  const severityLabel = (row) => t(`plausibility.severity.${row.severity}`);
  const ruleLabel = (row) => t(`plausibility.rule.${row.rule}`);

  const columns = useMemo(() => [
    {
      key: 'recordName',
      label: t('plausibilityList.record'),
      alwaysVisible: true,
      exportValue: (row) => row.details.name,
      sortValue: (row) => row.details.name,
      render: (row) => <bdi>{row.details.name}</bdi>,
    },
    {
      key: 'message',
      label: t('plausibilityList.message'),
      exportValue: (row) => plausibilityText(row, localization),
      render: (row) => plausibilityText(row, localization),
    },
    {
      key: 'severity',
      label: t('plausibilityList.severity'),
      exportValue: severityLabel,
      sortValue: (row) => SEVERITY_RANK[row.severity] || 0,
      render: severityLabel,
    },
    { key: 'rule', label: t('plausibilityList.rule'), exportValue: ruleLabel, sortValue: ruleLabel, render: ruleLabel, defaultVisible: false },
    {
      key: 'recordType',
      label: t('plausibilityList.recordType'),
      exportValue: (row) => recordTypeName(t, row.recordType),
      render: (row) => recordTypeName(t, row.recordType),
      defaultVisible: false,
    },
  ], [t, localization]); // eslint-disable-line react-hooks/exhaustive-deps
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'severity', label: t('plausibilityList.severity'), getGroup: severityLabel },
    { key: 'rule', label: t('plausibilityList.rule'), getGroup: ruleLabel },
  ], [t]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!warnings) return <p className="p-6 text-sm text-muted-foreground">{t('plausibility.checking')}</p>;

  return (
    <ConfigurableListTable
      listId="plausibility"
      title={t('nav.plausibilityList')}
      total={warnings.length}
      rows={rows}
      columns={columns}
      initialSortKey="severity"
      initialSortDirection="desc"
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      searchPlaceholder={t('plausibilityList.search')}
      rowHref={recordHref}
      rowTitle={(row) => row.details.name}
      rowSummary={(row) => plausibilityText(row, localization)}
      filters={(
        <label>
          <span className="text-xs text-muted-foreground">{t('plausibility.severityLabel')}</span>
          <Select
            value={severity}
            onChange={setSeverity}
            ariaLabel={t('plausibility.severityLabel')}
            options={[
              { value: '', label: t('common.all') },
              ...Object.keys(SEVERITY_RANK).map((id) => ({ value: id, label: t(`plausibility.severity.${id}`) })),
            ]}
          />
        </label>
      )}
      filterCount={severity ? 1 : 0}
      onResetFilters={() => setSeverity('')}
      emptyTitle={warnings.length ? t('plausibility.empty.filtered') : t('plausibility.empty.title')}
      emptyHint={warnings.length ? '' : t('plausibility.empty.body')}
    />
  );
}
