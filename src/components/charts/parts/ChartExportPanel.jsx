/** How a chart is written to a file, and the buttons that do it. */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { Button } from '../../ui/Button.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { CheckOption, RangeField, Section, SelectOption, TextOption } from './FormFields.jsx';

export function ChartExportPanel({ onClose, settings, formats, onExport }) {
  const { t, localization } = useTranslation();
  const percent = (value) => t('canvas.percent', { value: formatInteger(Math.round(value * 100), localization) });
  return (
    <SidePanel title={t('charts.exportSettings')} onClose={onClose}>
      <Section>
        <SelectOption label={t('chartPage.format')} value={settings.exportFormat} onChange={settings.setExportFormat} options={['png', 'jpeg'].map((id) => [id, t(`charts.pageSetup.formatName.${id}`)])} />
        <RangeField label={t('chartPage.scale')} min={0.25} max={4} step={0.25} value={settings.exportScale} format={percent} onChange={settings.setExportScale} />
        {settings.exportFormat === 'jpeg' ? (
          <RangeField label={t('chartPage.quality')} min={0.1} max={1} step={0.05} value={settings.exportJpegQuality} format={percent} onChange={settings.setExportJpegQuality} />
        ) : null}
        <CheckOption label={t('chartPage.withBackground')} checked={settings.exportIncludeBackground} onChange={settings.setExportIncludeBackground} />
        <TextOption label={t('chartPage.fileName')} hint={t('chartPage.fileNameHint', { title: '{title}', date: '{date}' })} value={settings.exportFileNameTemplate} onChange={settings.setExportFileNameTemplate} dir="ltr" />
      </Section>
      <div className="flex flex-wrap gap-2">
        {formats.map(([id, label]) => (
          <Button key={id} className="max-md:h-11" onClick={() => onExport(id)}>{t('charts.exportAs', { format: label })}</Button>
        ))}
      </div>
    </SidePanel>
  );
}
