import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';

/**
 * BulkActionBar — the bar above a list while rows are selected: how many, what
 * can be done with them (children), and a way out.
 *
 * On a phone, selecting is a mode the user turns on, so the bar also shows
 * with nothing selected yet: pass `onDone`, which leaves the mode.
 */
export function BulkActionBar({ count, onClear, onDone = null, children }) {
  const { t } = useTranslation();
  if (!count && !onDone) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-selected px-3 py-2 text-sm">
      <span className="me-auto font-medium" role="status">
        {count ? t('lists.selected', { count }) : t('lists.selectHint')}
      </span>
      {count ? children : null}
      <Button variant="ghost" onClick={onDone || onClear}>
        {onDone ? t('lists.selectDone') : t('lists.selectNone')}
      </Button>
    </div>
  );
}

export default BulkActionBar;
