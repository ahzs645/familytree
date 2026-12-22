import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Example, Group, SelectRow, SwitchRow } from '../sharedUI.jsx';
import { CALENDAR_OPTIONS } from '../../../lib/i18n.js';
import { VITAL_MARKER_STYLE_OPTIONS, lifeSpanLabelFor } from '../../../lib/vitalFormat.js';

const SAMPLE_LIFE = { birthDate: '1901', deathDate: '1989' };

export default function ArabicIslamicPanel() {
  const { prefs, update, t } = useSettings();
  const { vitalDisplay } = prefs.formats;
  return (
    <>
      <Group title={t('settingsPage.dates.group')}>
        <SelectRow
          label={t('settingsPage.arabic.calendar')}
          hint={t('settingsPage.arabic.calendarHint')}
          value={prefs.localization.calendar}
          onChange={(value) => update('localization', 'calendar', value)}
          options={CALENDAR_OPTIONS.map((option) => ({ value: option.value, label: t(`constants.calendar.${option.value}`) }))}
        />
        <SelectRow
          label={t('settingsPage.arabic.lifeYears')}
          hint={t('settingsPage.arabic.lifeYearsHint')}
          value={vitalDisplay.markerStyle}
          onChange={(value) => update('formats', 'vitalDisplay', { ...vitalDisplay, markerStyle: value })}
          options={VITAL_MARKER_STYLE_OPTIONS.map((option) => ({ value: option.value, label: t(`constants.vitalMarker.${option.value}`) }))}
        >
          <Example>{lifeSpanLabelFor(SAMPLE_LIFE, vitalDisplay)}</Example>
        </SelectRow>
      </Group>
      <Group title={t('settingsPage.arabic.namesGroup')}>
        <SwitchRow
          label={t('settingsPage.arabic.arabicTypes')}
          hint={t('settingsPage.arabic.arabicTypesHint')}
          checked={prefs.arabicIslamic.preferArabicCatalogLabels}
          onChange={(value) => update('arabicIslamic', 'preferArabicCatalogLabels', value)}
        />
      </Group>
    </>
  );
}
