import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, SelectRow, SwitchRow, TextRow } from '../sharedUI.jsx';

const PEOPLE_CHOICES = { all: [true, true], unmatched: [false, true], matched: [true, false] };

export default function ConnectionsPanel() {
  const { prefs, update, t } = useSettings();
  const { webSearch, familySearch } = prefs;
  const people = familySearch.showMatched === familySearch.showUnmatched ? 'all' : familySearch.showMatched ? 'matched' : 'unmatched';
  return (
    <>
      <Group title={t('settingsPage.connections.webGroup')} description={t('settingsPage.connections.webGroupHint')}>
        <SelectRow
          label={t('settingsPage.connections.site')}
          value={webSearch.provider}
          onChange={(value) => update('webSearch', 'provider', value)}
          options={[
            { value: 'familysearch', label: 'FamilySearch' },
            { value: 'ancestry', label: 'Ancestry' },
            { value: 'findagrave', label: 'Find a Grave' },
            { value: 'google', label: 'Google' },
            { value: 'custom', label: t('settingsPage.connections.anotherSite') },
          ]}
        />
        {webSearch.provider === 'custom' ? (
          <TextRow
            wide
            type="url"
            dir="ltr"
            label={t('settingsPage.connections.address')}
            hint={t('settingsPage.connections.addressHint', { first: '{firstName}', last: '{lastName}', name: '{fullName}', year: '{birthYear}' })}
            value={webSearch.customUrl}
            placeholder="https://example.org/search?q={fullName}"
            onChange={(value) => update('webSearch', 'customUrl', value)}
          />
        ) : null}
        <SwitchRow
          label={t('settingsPage.connections.newTab')}
          checked={webSearch.openInNewTab}
          onChange={(value) => update('webSearch', 'openInNewTab', value)}
        />
      </Group>
      <Group title="FamilySearch" description={t('settingsPage.connections.familySearchHint')}>
        <SelectRow
          label={t('settingsPage.connections.task')}
          value={familySearch.defaultTaskType}
          onChange={(value) => update('familySearch', 'defaultTaskType', value)}
          options={['match-review', 'record-match-review', 'picture-review', 'ordinance-review', 'sync-review']
            .map((value) => ({ value, label: t(`settingsPage.connections.tasks.${value}`) }))}
        />
        <SelectRow
          label={t('settingsPage.connections.people')}
          value={people}
          onChange={(value) => {
            const [matched, unmatched] = PEOPLE_CHOICES[value];
            update('familySearch', 'showMatched', matched);
            update('familySearch', 'showUnmatched', unmatched);
          }}
          options={Object.keys(PEOPLE_CHOICES).map((value) => ({ value, label: t(`settingsPage.connections.peopleChoices.${value}`) }))}
        />
      </Group>
    </>
  );
}
