import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

/**
 * ChartEmptyState — the standard placeholder every chart renders when it has
 * no subject to draw (e.g. no proband selected). Centralizes the padding and
 * muted-text styling that was repeated across the chart components.
 */
export function ChartEmptyState({ theme, children }) {
  const { t } = useTranslation();
  // Text color follows the active chart theme (not the app theme), so it
  // stays inline.
  return <div className="flex h-full items-center justify-center p-6 text-center text-sm" style={{ color: theme.textMuted, background: theme.background }}>{children || t('chartText.noPerson')}</div>;
}

export default ChartEmptyState;
