import React, { useRef } from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, SelectRow, SwitchRow } from '../sharedUI.jsx';
import { Button } from '../../ui/Button.jsx';
import { APP_FUNCTIONS } from '../../../lib/functionCatalog.js';
import { PERSON_EVENT_TYPES, localizeTypeOptions } from '../../../lib/catalogs.js';
import { DIRECTION_OPTIONS, NUMBERING_SYSTEM_OPTIONS, SUPPORTED_LOCALES } from '../../../lib/i18n.js';
import { destinationName } from '../destinationName.js';

const NO_EVENT = '';

export default function GeneralPanel() {
  const { prefs, update, alwaysEdit, setAlwaysEdit, exportPrefs, importPrefs, reset, t } = useSettings();
  const fileRef = useRef(null);
  const { applyDefaultEvents, defaultEventType } = prefs.editControllers;
  const eventOptions = localizeTypeOptions(PERSON_EVENT_TYPES).map((type) => ({ value: type.id, label: type.label }));

  return (
    <>
      <Group title={t('settingsPage.general.languageGroup')}>
        <SelectRow
          label={t('settingsPage.formats.language')}
          value={prefs.localization.locale}
          onChange={(value) => update('localization', 'locale', value)}
          options={SUPPORTED_LOCALES.map((locale) => ({ value: locale.value, label: locale.nativeLabel }))}
        />
        <SelectRow
          label={t('settingsPage.general.digits')}
          value={prefs.localization.numberingSystem}
          onChange={(value) => update('localization', 'numberingSystem', value)}
          options={NUMBERING_SYSTEM_OPTIONS.map((option) => ({ value: option.value, label: t(`constants.numberingSystem.${option.value}`) }))}
        />
        <SelectRow
          label={t('settingsPage.general.readingDirection')}
          value={prefs.localization.direction}
          onChange={(value) => update('localization', 'direction', value)}
          options={DIRECTION_OPTIONS.map((option) => ({ value: option.value, label: t(`constants.direction.${option.value}`) }))}
        />
      </Group>

      <Group title={t('settingsPage.general.workingGroup')}>
        <SelectRow
          label={t('settingsPage.general.continuePage')}
          hint={t('settingsPage.general.continuePageHint')}
          value={prefs.general.startRoute}
          onChange={(value) => update('general', 'startRoute', value)}
          options={APP_FUNCTIONS.filter((item) => !item.unavailable && item.to !== '/').map((item) => ({ value: item.to, label: destinationName(item, t) }))}
        />
        <SelectRow
          label={t('settingsPage.general.newPersonEvent')}
          hint={t('settingsPage.general.newPersonEventHint')}
          value={applyDefaultEvents ? defaultEventType : NO_EVENT}
          onChange={(value) => {
            if (value) update('editControllers', 'defaultEventType', value);
            update('editControllers', 'applyDefaultEvents', value !== NO_EVENT);
          }}
          options={[{ value: NO_EVENT, label: t('settingsPage.none') }, ...eventOptions]}
        />
        <SwitchRow
          label={t('settingsPage.general.alwaysEdit')}
          hint={t('settingsPage.general.alwaysEditHint')}
          checked={alwaysEdit}
          onChange={setAlwaysEdit}
        />
        <SwitchRow
          label={t('settingsPage.general.askBeforeDelete')}
          hint={t('settingsPage.general.askBeforeDeleteHint')}
          checked={prefs.general.confirmDeletes}
          onChange={(value) => update('general', 'confirmDeletes', value)}
        />
      </Group>

      <Group title={t('settingsPage.general.fileGroup')} description={t('settingsPage.general.fileGroupHint')}>
        <div className="flex flex-wrap gap-2">
          <Button size="md" onClick={exportPrefs}>{t('settingsPage.general.downloadSettings')}</Button>
          <Button size="md" onClick={() => fileRef.current?.click()}>{t('settingsPage.general.loadSettings')}</Button>
          <Button size="md" variant="destructiveOutline" onClick={reset}>{t('settingsPage.general.resetSettings')}</Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label={t('settingsPage.general.loadSettings')}
            onChange={(event) => {
              importPrefs(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
      </Group>
    </>
  );
}
