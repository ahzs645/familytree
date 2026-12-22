/**
 * Top-right "Add X" dropdown used in section headers. Splits options into
 * "Common" and "More" groups when items have a `common` flag.
 */
import React from 'react';
import { groupedTypeOptions, localizeTypeOptions } from '../../lib/catalogs.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

export function TypePicker({ placeholder, options, onPick, ariaLabel }) {
  const { t } = useTranslation();
  const label = placeholder || t('common.add');
  const { common, rest } = groupedTypeOptions(localizeTypeOptions(options));
  return (
    <select
      value=""
      aria-label={ariaLabel || label}
      onChange={(e) => {
        if (e.target.value) {
          onPick(e.target.value);
          e.target.value = '';
        }
      }}
      className="h-11 max-w-full cursor-pointer rounded-md bg-secondary px-3 text-sm text-foreground outline-none hover:bg-accent fine:h-8 md:h-9"
    >
      <option value="" disabled>{label}</option>
      {common.length > 0 && (
        <optgroup label={t('editor.commonTypes')}>
          {common.map((o) => (
            <option key={o.id} value={o.id}>{o.label}</option>
          ))}
        </optgroup>
      )}
      {rest.map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );
}

export default TypePicker;
