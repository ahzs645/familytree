import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { PRESENTATION_THEMES } from '../../lib/presentationSettings.js';
import { normalizeReportPageStyle } from '../../lib/reports/presentationSettings.js';
import { PresentationSettingsControls } from '../presentation/PresentationSettingsControls.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { Switch } from '../ui/Switch.jsx';

/** Paper, theme, watermark and, where the report has tables, how those look. */
export function ReportPageSetupSheet({ pageStyle, onPageStyle, themeId, onTheme, hasTables, onClose }) {
  const { t } = useTranslation();
  const update = (patch) => onPageStyle((current) => normalizeReportPageStyle({ ...current, ...patch }));
  return (
    <Sheet
      title={t('books.pageSetup')}
      ariaLabel={t('books.pageSetup')}
      scroll="card"
      bodyClassName="p-4 space-y-4"
      footer={<Button size="md" variant="primary" onClick={onClose}>{t('books.closeSetup')}</Button>}
    >
      <div>
        <div className="mb-1 text-sm">{t('reports.theme')}</div>
        <Select
          value={themeId}
          onChange={onTheme}
          ariaLabel={t('reports.theme')}
          options={PRESENTATION_THEMES.map((theme) => ({ value: theme.id, label: t(`presentation.theme.${theme.id}`, { defaultValue: theme.label }) }))}
        />
      </div>
      <PresentationSettingsControls value={pageStyle} onChange={update} />
      <label className="block text-sm">
        {t('reports.presentation.watermark')}
        <Input
          className="mt-1"
          value={pageStyle.watermarkText || ''}
          placeholder={t('reports.presentation.watermarkPlaceholder')}
          onChange={(event) => update({ watermarkText: event.target.value })}
        />
      </label>
      {pageStyle.watermarkText ? (
        <label className="block text-sm">
          {t('reports.presentation.watermarkOpacity')}
          <input
            type="range"
            min="0.04"
            max="0.35"
            step="0.01"
            className="mt-1 h-11 w-full"
            value={pageStyle.watermarkOpacity}
            onChange={(event) => update({ watermarkOpacity: Number(event.target.value) })}
          />
        </label>
      ) : null}
      {hasTables ? (
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-sm">{t('reports.presentation.gridLines')}</div>
            <Select
              value={pageStyle.tableGridLines}
              onChange={(tableGridLines) => update({ tableGridLines })}
              ariaLabel={t('reports.presentation.gridLines')}
              options={[
                { value: 'none', label: t('reports.presentation.gridNone') },
                { value: 'horizontal', label: t('reports.presentation.gridHorizontal') },
                { value: 'all', label: t('reports.presentation.gridAll') },
              ]}
            />
          </div>
          <Switch label={t('reports.presentation.repeatHeader')} checked={pageStyle.repeatTableHeader !== false} onChange={(repeatTableHeader) => update({ repeatTableHeader })} />
          <Switch label={t('reports.presentation.stripedRows')} checked={!!pageStyle.stripeTableRows} onChange={(stripeTableRows) => update({ stripeTableRows })} />
        </div>
      ) : null}
    </Sheet>
  );
}

export default ReportPageSetupSheet;
