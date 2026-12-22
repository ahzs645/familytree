/** How a map or the globe is drawn, in a panel beside it. */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatDecimal, formatInteger } from '../../lib/i18n.js';
import { VISUAL_OPTION_SECTIONS, updateVisualViewOption } from '../../lib/visualViewOptions.js';
import { SidePanel } from '../ui/SidePanel.jsx';
import { CheckOption, RangeField, Section, SelectOption } from './parts/FormFields.jsx';

/** The sections of the option list, by the group they are shown under. */
const GROUPS = [
  ['display', ['display']],
  ['people', ['personGroups', 'smartFilter']],
  ['heat', ['heat']],
  ['slideshow', ['slideshow']],
];

/** `without` names groups the view has no use for. */
export function VisualOptionsDrawer({ kind = 'mapStory', options, onChange, onClose, without = [] }) {
  const { t, localization } = useTranslation();
  const set = (key, value) => onChange(updateVisualViewOption(kind, options, key, value));

  const formatFor = (control) => (value) => {
    if (control.format === 'percent') return t('canvas.percent', { value: formatInteger(Math.round(value * 100), localization) });
    if (control.unit === 'px') return t('mapOptions.pixels', { value: formatInteger(value, localization) });
    if (control.unit === 'ms') return t('mapOptions.seconds', { value: formatDecimal(value / 1000, localization) });
    return formatInteger(value, localization);
  };

  const field = (control) => {
    const label = t(`mapOptions.${control.key}`);
    const value = options[control.key];
    const change = (next) => set(control.key, next);
    if (control.type === 'checkbox') return <CheckOption key={control.key} label={label} checked={value} onChange={change} />;
    if (control.type === 'select') {
      return (
        <SelectOption
          key={control.key}
          label={label}
          value={value}
          onChange={change}
          options={control.options.map((option) => [option.value, t(`mapOptions.choice.${control.key}.${option.value}`)])}
        />
      );
    }
    return (
      <RangeField key={control.key} label={label} value={value} min={control.min} max={control.max} step={control.step} format={formatFor(control)} onChange={change} />
    );
  };

  return (
    <SidePanel title={t('mapOptions.title')} onClose={onClose}>
      {GROUPS.filter(([id]) => !without.includes(id)).map(([id, sectionIds]) => (
        <Section key={id} label={t(`mapOptions.section.${id}`)}>
          {VISUAL_OPTION_SECTIONS.filter((section) => sectionIds.includes(section.id))
            .flatMap((section) => section.controls)
            .filter((control) => !control.kinds || control.kinds.includes(kind))
            .map(field)}
        </Section>
      ))}
    </SidePanel>
  );
}

export default VisualOptionsDrawer;
