import React from 'react';
import { Link } from 'react-router';
import { useSettings } from '../SettingsContext.jsx';
import { Group, NumberRow, SwitchRow } from '../sharedUI.jsx';
import { buttonClasses } from '../../ui/Button.jsx';
import { PLAUSIBILITY_ANALYZERS } from '../../../lib/plausibility.js';

const LIMITS = { maxLifespan: [1, 200], minMarriageAge: [1, 50], minParentAge: [1, 50], maxParentAge: [1, 100] };

export default function DataChecksPanel() {
  const { prefs, update, t } = useSettings();
  const { enabled, thresholds } = prefs.plausibility;
  return (
    <Group title={t('settingsPage.checks.group')} description={t('settingsPage.checks.description')}>
      {PLAUSIBILITY_ANALYZERS.map(({ id, label, threshold }) => {
        const on = enabled[id] !== false;
        return (
          <div key={id} className="flex flex-col gap-2">
            <SwitchRow
              label={t(`settingsPage.checks.rules.${id}`, { defaultValue: label })}
              checked={on}
              onChange={(value) => update('plausibility', 'enabled', { ...enabled, [id]: value })}
            />
            {on && threshold ? (
              <div className="ps-4">
                <NumberRow
                  label={t(`settingsPage.checks.limits.${threshold}`)}
                  value={thresholds[threshold]}
                  onChange={(value) => update('plausibility', 'thresholds', { ...thresholds, [threshold]: value })}
                  min={LIMITS[threshold][0]}
                  max={LIMITS[threshold][1]}
                  suffix={t('settingsPage.years')}
                />
              </div>
            ) : null}
          </div>
        );
      })}
      <Link to="/plausibility" className={buttonClasses({ size: 'md', className: 'self-start' })}>{t('settingsPage.checks.open')}</Link>
    </Group>
  );
}
