import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Example, Group, SelectRow } from '../sharedUI.jsx';
import { DATE_STYLES } from '../../../lib/dateStyle.js';
import {
  ADDITIONAL_NAME_DISPLAY_OPTIONS, NAME_FORMAT_OPTIONS, SURNAME_CASES, applySurnameCase, formatName,
} from '../../../lib/nameFormat.js';
import { resolveLocalization } from '../../../lib/i18n.js';
import { formatEventDate } from '../../../utils/formatDate.js';

export default function NamesDatesPanel() {
  const { prefs, update, t } = useSettings();
  const { formats } = prefs;
  const sample = {
    title: t('settingsPage.sampleName.title'),
    first: t('settingsPage.sampleName.first'),
    middle: t('settingsPage.sampleName.middle'),
    last: applySurnameCase(t('settingsPage.sampleName.last'), formats.surnameCase),
    suffix: t('settingsPage.sampleName.suffix'),
  };
  // Each choice is written the way it writes, so there is nothing to decode.
  const nameOptions = NAME_FORMAT_OPTIONS.map((option) => ({ value: option.value, label: formatName(sample, option.value) }));
  const localization = resolveLocalization(prefs.localization);

  return (
    <>
      <Group title={t('settingsPage.names.group')}>
        <SelectRow
          label={t('settingsPage.names.display')}
          hint={t('settingsPage.names.displayHint')}
          value={formats.nameDisplayFormat}
          onChange={(value) => update('formats', 'nameDisplayFormat', value)}
          options={nameOptions}
        />
        <SelectRow
          label={t('settingsPage.names.surnames')}
          hint={t('settingsPage.names.surnamesHint')}
          value={formats.surnameCase}
          onChange={(value) => update('formats', 'surnameCase', value)}
          options={SURNAME_CASES.map((value) => ({ value, label: t(`settingsPage.names.case.${value}`) }))}
        />
        <SelectRow
          label={t('settingsPage.names.sort')}
          value={formats.nameSortFormat}
          onChange={(value) => update('formats', 'nameSortFormat', value)}
          options={nameOptions}
        />
        <SelectRow
          label={t('settingsPage.names.additional')}
          hint={t('settingsPage.names.additionalHint')}
          value={formats.additionalNameDisplay}
          onChange={(value) => update('formats', 'additionalNameDisplay', value)}
          options={ADDITIONAL_NAME_DISPLAY_OPTIONS.map((option) => ({ value: option.value, label: t(`constants.additionalNameDisplay.${option.value}`) }))}
        />
      </Group>

      <Group title={t('settingsPage.dates.group')}>
        <SelectRow
          label={t('settingsPage.dates.style')}
          value={formats.dateStyle}
          onChange={(value) => update('formats', 'dateStyle', value)}
          options={DATE_STYLES.map((value) => ({ value, label: t(`settingsPage.dates.styles.${value}`) }))}
        >
          <Example>{formatEventDate('1961-02-28', localization)}</Example>
        </SelectRow>
      </Group>
    </>
  );
}
