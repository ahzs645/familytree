import React from 'react';
import { normalizePageStyle } from '../../lib/presentationSettings.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Switch } from '../ui/Switch.jsx';

/** How the pages of a report or a book are laid out. */
export function PresentationSettingsControls({ value, onChange }) {
  const { t } = useTranslation();
  const pageStyle = normalizePageStyle(value);
  const update = (patch) => onChange?.(normalizePageStyle({ ...pageStyle, ...patch }));
  const choice = (key, label, options) => (
    <div className="min-w-0">
      <div className="mb-1 text-sm">{label}</div>
      <Select value={pageStyle[key]} onChange={(next) => update({ [key]: next })} ariaLabel={label} options={options} />
    </div>
  );

  return (
    <div role="group" aria-label={t('presentation.page')} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {choice('pageSize', t('presentation.pageSize'), [
          { value: 'letter', label: t('presentation.letter') },
          { value: 'a4', label: 'A4' },
          { value: 'legal', label: t('presentation.legal') },
        ])}
        {choice('orientation', t('presentation.orientation'), [
          { value: 'portrait', label: t('presentation.portrait') },
          { value: 'landscape', label: t('presentation.landscape') },
        ])}
        {choice('background', t('presentation.background'), [
          { value: 'none', label: t('presentation.white') },
          { value: 'soft', label: t('presentation.soft') },
          { value: 'sepia', label: t('presentation.sepia') },
        ])}
        <label className="block min-w-0 text-sm">
          {t('presentation.margin')}
          <Input
            // Typed freely; kept between 24 and 96 once it is left.
            key={pageStyle.margin}
            type="number"
            min={24}
            max={96}
            className="mt-1"
            defaultValue={pageStyle.margin}
            onBlur={(event) => update({ margin: event.target.value })}
          />
        </label>
      </div>
      <Switch label={t('presentation.breaks')} checked={pageStyle.paginate} onChange={(paginate) => update({ paginate })} />
    </div>
  );
}

export default PresentationSettingsControls;
