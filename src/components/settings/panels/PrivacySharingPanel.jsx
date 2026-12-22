import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, NumberRow, SelectRow, SwitchRow } from '../sharedUI.jsx';
import { UNDATED_CHOICES } from '../../../lib/livingPeople.js';
import { GEDCOM_ENCODINGS } from '../../../lib/genealogyFileFormats.js';

/** One question, stored as the two switches it used to be. */
const LIVING_CHOICES = {
  include: { hideLivingPersons: false, hideLivingDetailsOnly: false },
  names: { hideLivingPersons: true, hideLivingDetailsOnly: true },
  omit: { hideLivingPersons: true, hideLivingDetailsOnly: false },
};

function livingChoice({ hideLivingPersons, hideLivingDetailsOnly }) {
  if (hideLivingDetailsOnly) return 'names';
  return hideLivingPersons ? 'omit' : 'include';
}

export default function PrivacySharingPanel() {
  const { prefs, update, t } = useSettings();
  const { privacy } = prefs;
  const living = livingChoice(privacy);
  return (
    <>
      <Group title={t('settingsPage.sharing.screenGroup')}>
        <SwitchRow
          label={t('settingsPage.sharing.showPrivate')}
          hint={t('settingsPage.sharing.showPrivateHint')}
          checked={prefs.general.showPrivateRecords}
          onChange={(value) => update('general', 'showPrivateRecords', value)}
        />
      </Group>

      <Group title={t('settingsPage.sharing.shareGroup')} description={t('settingsPage.sharing.shareGroupHint')}>
        <SelectRow
          label={t('settingsPage.sharing.living')}
          value={living}
          onChange={(value) => {
            for (const [key, on] of Object.entries(LIVING_CHOICES[value])) update('privacy', key, on);
          }}
          options={Object.keys(LIVING_CHOICES).map((value) => ({ value, label: t(`settingsPage.sharing.livingChoices.${value}`) }))}
        />
        {living === 'include' ? null : (
          <NumberRow
            label={t('settingsPage.sharing.threshold')}
            hint={t('settingsPage.sharing.thresholdHint')}
            value={privacy.livingPersonThresholdYears}
            onChange={(value) => update('privacy', 'livingPersonThresholdYears', value)}
            min={1}
            max={200}
            suffix={t('settingsPage.years')}
          />
        )}
        {living === 'include' ? null : (
          <SelectRow
            label={t('livingPeople.undated')}
            value={privacy.undatedPersons}
            onChange={(value) => update('privacy', 'undatedPersons', value)}
            options={UNDATED_CHOICES.map((value) => ({ value, label: t(`livingPeople.undatedChoices.${value}`) }))}
          />
        )}
        <SwitchRow
          label={t('settingsPage.sharing.omitPrivate')}
          hint={t('settingsPage.sharing.omitPrivateHint')}
          checked={privacy.hideMarkedPrivate}
          onChange={(value) => update('privacy', 'hideMarkedPrivate', value)}
        />
      </Group>

      <Group title={t('settingsPage.sharing.filesGroup')}>
        <SelectRow
          label={t('settingsPage.sharing.csv')}
          hint={t('settingsPage.sharing.csvHint')}
          value={prefs.exportDefaults.csvSeparator}
          onChange={(value) => update('exportDefaults', 'csvSeparator', value)}
          options={[
            { value: ',', label: t('settingsPage.export.csvComma') },
            { value: ';', label: t('settingsPage.export.csvSemicolon') },
            { value: 'tab', label: t('settingsPage.export.csvTab') },
          ]}
        />
        <SelectRow
          label={t('settingsPage.sharing.gedcomProblems')}
          hint={t('settingsPage.sharing.gedcomProblemsHint')}
          value={prefs.importDefaults.gedcomMode}
          onChange={(value) => update('importDefaults', 'gedcomMode', value)}
          options={['review', 'lenient', 'strict'].map((value) => ({ value, label: t(`settingsPage.sharing.gedcomModes.${value}`) }))}
        />
        <SelectRow
          label={t('settingsPage.sharing.gedcomText')}
          hint={t('settingsPage.sharing.gedcomTextHint')}
          value={prefs.importDefaults.gedcomEncoding}
          onChange={(value) => update('importDefaults', 'gedcomEncoding', value)}
          options={GEDCOM_ENCODINGS.map((option) => ({ value: option.id, label: t(`constants.gedcomEncoding.${option.id}`) }))}
        />
      </Group>
    </>
  );
}
