import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, NumberRow, SelectRow } from '../sharedUI.jsx';

export default function ChartsReportsPanel() {
  const { prefs, update, t } = useSettings();
  const options = (values, key) => values.map((value) => ({ value, label: t(`${key}.${value}`) }));
  return (
    <>
      <Group title={t('settingsPage.print.pageGroup')} description={t('settingsPage.print.pageGroupHint')}>
        <SelectRow
          label={t('settingsPage.print.paper')}
          value={prefs.pdf.pageSize}
          onChange={(value) => update('pdf', 'pageSize', value)}
          options={options(['a4', 'letter', 'legal'], 'settingsPage.print.papers')}
        />
      </Group>
      <Group title={t('settingsPage.print.reportsGroup')}>
        <SelectRow
          label={t('settingsPage.print.orientation')}
          value={prefs.pdf.orientation}
          onChange={(value) => update('pdf', 'orientation', value)}
          options={options(['portrait', 'landscape'], 'settingsPage.print.orientations')}
        />
        <NumberRow
          label={t('settingsPage.print.margin')}
          hint={t('settingsPage.print.marginHint')}
          value={prefs.pdf.margin}
          onChange={(value) => update('pdf', 'margin', value)}
          min={24}
          max={96}
        />
        <SelectRow
          label={t('settingsPage.print.background')}
          value={prefs.appearance.reportBackground}
          onChange={(value) => update('appearance', 'reportBackground', value)}
          options={options(['none', 'soft', 'sepia'], 'settingsPage.print.backgrounds')}
        />
      </Group>
      <Group title={t('settingsPage.print.chartsGroup')}>
        <SelectRow
          label={t('settingsPage.print.chartTheme')}
          hint={t('settingsPage.print.chartThemeHint')}
          value={prefs.appearance.chartTheme}
          onChange={(value) => update('appearance', 'chartTheme', value)}
          options={options(['auto', 'light', 'dark'], 'settingsPage.print.chartThemes')}
        />
      </Group>
    </>
  );
}
