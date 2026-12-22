/** The sheet a chart is drawn on: its title and note, paper and background. */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { Button } from '../../ui/Button.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { ChartBackgroundSheet } from '../ChartBackgroundSheet.jsx';
import { Section, SelectOption, TextOption } from './FormFields.jsx';

const PAPERS = ['letter', 'a4', 'legal', 'a3', 'a5', 'tabloid'];

export function ChartPagePanel({ onClose, pageSetup }) {
  const { t } = useTranslation();
  const {
    chartTitle, setChartTitle, chartNote, setChartNote, pageSize, setPageSize, pageOrientation, setPageOrientation,
    chartBackground, setChartBackground, backgroundSheetOpen, setBackgroundSheetOpen, setPageSetupSheetOpen,
  } = pageSetup;
  return (
    <SidePanel title={t('charts.pagePanel')} onClose={onClose}>
      <Section>
        <TextOption label={t('chartPage.heading')} value={chartTitle} onChange={setChartTitle} />
        <TextOption label={t('chartPage.note')} value={chartNote} onChange={setChartNote} />
      </Section>
      <Section label={t('chartPage.paper')}>
        <SelectOption label={t('charts.pageSetup.paperSize')} value={pageSize} onChange={setPageSize} options={PAPERS.map((id) => [id, t(`charts.pageSetup.paper.${id}`)])} />
        <SelectOption label={t('charts.pageSetup.orientation')} value={pageOrientation} onChange={setPageOrientation} options={['landscape', 'portrait'].map((id) => [id, t(`charts.pageSetup.${id}`)])} />
        <Button className="self-start max-md:h-11" onClick={() => setPageSetupSheetOpen(true)}>{t('chartPage.margins')}</Button>
      </Section>
      <Section label={t('chartPage.background')}>
        <TextOption label={t('chartPage.bg.color')} value={chartBackground} onChange={setChartBackground} placeholder={t('chartPage.backgroundPlaceholder')} dir="ltr" />
        <Button className="self-start max-md:h-11" onClick={() => setBackgroundSheetOpen(true)}>{t('chartPage.editBackground')}</Button>
      </Section>
      <ChartBackgroundSheet
        open={backgroundSheetOpen}
        value={chartBackground}
        onApply={(value) => { setChartBackground(value); setBackgroundSheetOpen(false); }}
        onClose={() => setBackgroundSheetOpen(false)}
      />
    </SidePanel>
  );
}
