/**
 * How the open chart is drawn: what belongs to its type, its colours, what is
 * written with each person, and what pressing a person does.
 *
 * `selection`, `theming`, `virtualOptions` and `relationship` are the results
 * of the hooks that own that state.
 */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { DISTRIBUTION_TYPES } from '../../../lib/chartData/distributionBuilder.js';
import { formatInteger } from '../../../lib/i18n.js';
import { COMPLETENESS_COLOR_MODES, COMPLETENESS_LEGEND } from '../../../lib/researchCompleteness.js';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { chartTypeInfo } from '../chartCatalog.js';
import { CHART_COLORING_MODES } from '../coloring.js';
import { THEMES } from '../theme.js';
import { CheckOption, RangeField, Section, SelectOption, TextOption } from './FormFields.jsx';
import { GenerationFields } from './GenerationFields.jsx';
import { RelationshipPathControls } from './RelationshipPathControls.jsx';
import { VirtualTreeOptionsPanel } from './VirtualTreeOptionsPanel.jsx';

const BRANCHES = ['both', 'paternal', 'maternal', 'paternal-from-start', 'maternal-from-start'];
const TIMELINE_GROUPINGS = ['none', 'lastName', 'gender', 'birthPlace', 'birthCountry', 'deathPlace', 'deathCountry'];
const SOCIOGRAM_TOGGLES = [
  ['showParents', true],
  ['showGrandparents', false],
  ['showPartners', true],
  ['showChildren', true],
  ['showAssociateRelationsOfStartPerson', true],
  ['showAssociateRelationsOfPartners', false],
  ['showAssociateRelationsOfChildren', false],
];
// These draw figures, not people.
const WITHOUT_PEOPLE = new Set(['statistics', 'distribution']);
// The legend's labels are identifiers of the research module.
const LEGEND_KEYS = {
  'Missing birth': 'missingBirth',
  'Birth recorded': 'birthRecorded',
  'Missing death': 'missingDeath',
  'Death recorded': 'deathRecorded',
  Unsourced: 'unsourced',
  Weak: 'weak',
  Supported: 'supported',
  'Has placed events': 'hasPlaces',
  'No placed events': 'noPlaces',
  Private: 'private',
  'Likely living': 'living',
  'Public/deceased': 'public',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
};

export function ChartOptionsPanel({
  onClose,
  depths = [],
  selection,
  theming,
  virtualOptions,
  relationship,
  spacing,
  onSpacingChange,
  showKinships,
  onShowKinshipsChange,
  collapseDuplicates,
  onCollapseDuplicatesChange,
  hidePrivateChartInfo,
  onHidePrivateChartInfoChange,
}) {
  const { t } = useTranslation();
  const { chartType, chartClickAction, setChartClickAction } = selection;
  const {
    themeId, setThemeId, coloringMode, setColoringMode, chartContent, setChartContent,
    completenessColorMode, setCompletenessColorMode,
  } = theming;
  const content = (key) => ({ checked: chartContent[key], onChange: (value) => setChartContent({ ...chartContent, [key]: value }) });
  const legend = COMPLETENESS_LEGEND[completenessColorMode];
  const drawsPeople = !WITHOUT_PEOPLE.has(chartType);
  const layout = (
    <LayoutOptions
      selection={selection}
      spacing={spacing}
      onSpacingChange={onSpacingChange}
      collapseDuplicates={collapseDuplicates}
      onCollapseDuplicatesChange={onCollapseDuplicatesChange}
      virtualOptions={virtualOptions}
      relationship={relationship}
    />
  );

  return (
    <SidePanel title={t('chartOptions.title')} onClose={onClose}>
      {depths.length ? (
        // In the toolbar where there is room for it.
        <div className="md:hidden"><Section label={t('charts.generationsLabel')}><GenerationFields depths={depths} /></Section></div>
      ) : null}
      {hasLayoutOptions(chartType) ? <Section label={t(`charts.chartType.${chartType}`)}>{layout}</Section> : null}

      <Section label={t('chartOptions.colours')}>
        <SelectOption
          label={t('chartOptions.theme')}
          value={themeId}
          onChange={setThemeId}
          options={THEMES.map((theme) => [theme.id, t(`chartOptions.themes.${theme.id}`)])}
        />
        {drawsPeople ? (
          <>
            <SelectOption
              label={t('chartOptions.personColors')}
              value={coloringMode || 'gender'}
              onChange={setColoringMode}
              options={CHART_COLORING_MODES.map((mode) => [mode.id, t(`chartOptions.coloring.${mode.id}`)])}
            />
            <SelectOption
              label={t('chartOptions.research')}
              value={completenessColorMode}
              onChange={setCompletenessColorMode}
              options={COMPLETENESS_COLOR_MODES.map((mode) => [mode.id, t(`chartOptions.gaps.${mode.id}`)])}
            />
            {legend ? (
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {legend.map(([color, label]) => (
                  <li key={label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
                    {t(`chartOptions.gapLegend.${LEGEND_KEYS[label]}`)}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </Section>

      {drawsPeople ? (
        <>
          <Section label={t('chartOptions.shown')}>
            <CheckOption label={t('chartOptions.portraits')} {...content('showPortraits')} />
            <CheckOption label={t('chartOptions.dates')} {...content('showLifespan')} />
            <CheckOption label={t('chartOptions.ids')} {...content('showIds')} />
            {chartType === 'family-chart' ? (
              <CheckOption label={t('chartOptions.kinships')} checked={showKinships} onChange={onShowKinshipsChange} />
            ) : null}
            <CheckOption label={t('chartOptions.hidePrivate')} checked={hidePrivateChartInfo} onChange={onHidePrivateChartInfoChange} />
          </Section>
          <Section>
            <SelectOption
              label={t('chartOptions.interaction')}
              value={chartClickAction}
              onChange={setChartClickAction}
              options={['panel', 'reroot'].map((id) => [id, t(`chartOptions.clickAction.${id}`)])}
            />
          </Section>
        </>
      ) : null}
    </SidePanel>
  );
}

function hasLayoutOptions(chartType) {
  const { compact, branch } = chartTypeInfo(chartType);
  return compact || branch || ['descendant', 'tree', 'genogram', 'distribution', 'sociogram', 'timeline', 'family-chart', 'relationship', 'virtual'].includes(chartType);
}

function LayoutOptions({
  selection, spacing, onSpacingChange, collapseDuplicates, onCollapseDuplicatesChange, virtualOptions, relationship,
}) {
  const { t, localization } = useTranslation();
  const {
    chartType, ancestorConfig, setAncestorConfig, ancestorBranch, setAncestorBranch,
    descendantConfig, setDescendantConfig, treeConfig, setTreeConfig, fanConfig, setFanConfig,
    fanArcDegrees, setFanArcDegrees, hourglassConfig, setHourglassConfig, genogramConfig, setGenogramConfig,
    distributionType, setDistributionType, distributionRelativeValues, setDistributionRelativeValues,
    distributionGraphType, setDistributionGraphType, distributionFromYear, setDistributionFromYear,
    distributionToYear, setDistributionToYear, sociogramConfig, setSociogramConfig,
    timelineGrouping, setTimelineGrouping, timelineCollapse, setTimelineCollapse,
    timelineMarkerMode, setTimelineMarkerMode,
  } = selection;
  const mode = (key, params) => t(`charts.modeOptions.${key}`, params);
  const set = (config, setter, key) => (value) => setter({ ...config, [key]: value });
  const percent = (value) => t('canvas.percent', { value: formatInteger(value, localization) });
  const degrees = (value) => t('treeOptions.degrees', { value: formatInteger(value, localization) });
  const { compact, branch } = chartTypeInfo(chartType);

  return (
    <>
      {chartType === 'fan' ? (
        <SelectOption label={mode('fan.mode')} value={fanConfig.mode || 'ancestor'} onChange={set(fanConfig, setFanConfig, 'mode')} options={[
          ['ancestor', mode('fan.ancestors')], ['descendant', mode('fan.descendants')],
        ]} />
      ) : null}
      {branch && !(chartType === 'fan' && fanConfig.mode === 'descendant') ? (
        <SelectOption
          label={t('chartOptions.branches')}
          value={ancestorBranch}
          onChange={setAncestorBranch}
          options={BRANCHES.map((id) => [id, t(`chartOptions.branch.${id}`)])}
        />
      ) : null}
      {compact ? (
        <CheckOption
          label={t('chartOptions.emptyPlaces')}
          checked={!ancestorConfig.compact}
          onChange={(value) => setAncestorConfig({ ...ancestorConfig, compact: !value })}
        />
      ) : null}

      {chartType === 'ancestor' ? (
        <>
          <CheckOption label={mode('ancestor.showRootSiblings')} checked={ancestorConfig.showRootSiblings} onChange={set(ancestorConfig, setAncestorConfig, 'showRootSiblings')} />
          <CheckOption label={mode('ancestor.showAncestorSiblings')} checked={ancestorConfig.showAncestorSiblings} onChange={set(ancestorConfig, setAncestorConfig, 'showAncestorSiblings')} />
          {ancestorConfig.showRootSiblings || ancestorConfig.showAncestorSiblings ? (
            <RangeField label={mode('ancestor.siblingScale')} value={Math.round((ancestorConfig.siblingScale ?? 0.5) * 100)} min={25} max={100} format={percent} onChange={(value) => setAncestorConfig({ ...ancestorConfig, siblingScale: value / 100 })} />
          ) : null}
        </>
      ) : null}

      {chartType === 'descendant' ? (
        <>
          <CheckOption label={mode('descendant.showPartners')} checked={descendantConfig.showPartners !== false} onChange={set(descendantConfig, setDescendantConfig, 'showPartners')} />
          <CheckOption label={mode('descendant.indentPartners')} checked={descendantConfig.indentPartners} onChange={set(descendantConfig, setDescendantConfig, 'indentPartners')} />
          {descendantConfig.indentPartners ? <RangeField label={mode('descendant.partnerIndention')} value={descendantConfig.partnerIndent ?? 32} min={0} max={160} onChange={set(descendantConfig, setDescendantConfig, 'partnerIndent')} /> : null}
        </>
      ) : null}

      {chartType === 'tree' ? (
        <SelectOption label={mode('tree.subtreeAlignment')} value={treeConfig.subtreeAlignment || 'top'} onChange={set(treeConfig, setTreeConfig, 'subtreeAlignment')} options={[
          ['top', mode('alignment.top')], ['center', mode('alignment.center')],
        ]} />
      ) : null}

      {chartType === 'fan' ? (
        <>
          <RangeField label={mode('fan.arc')} value={fanArcDegrees} min={90} max={360} step={15} format={degrees} onChange={setFanArcDegrees} />
          <RangeField label={mode('fan.startAngle')} value={fanConfig.startAngle ?? -90} min={-180} max={180} step={5} format={degrees} onChange={set(fanConfig, setFanConfig, 'startAngle')} />
          <CheckOption label={mode('fan.expandSmallSlices')} checked={fanConfig.expandSmallSlices} onChange={set(fanConfig, setFanConfig, 'expandSmallSlices')} />
        </>
      ) : null}

      {chartType === 'hourglass' ? (
        <>
          <RangeField label={mode('hourglass.partnerAncestorGenerations')} value={hourglassConfig.partnerAncestorGenerations ?? 0} min={0} max={8} onChange={set(hourglassConfig, setHourglassConfig, 'partnerAncestorGenerations')} />
          <SelectOption label={mode('hourglass.alignment')} value={hourglassConfig.alignment || 'center'} onChange={set(hourglassConfig, setHourglassConfig, 'alignment')} options={[
            ['start', mode('alignment.start')], ['center', mode('alignment.center')], ['end', mode('alignment.end')],
          ]} />
          <RangeField label={mode('hourglass.connectionWidth')} value={hourglassConfig.connectionWidth ?? 2} min={1} max={8} onChange={set(hourglassConfig, setHourglassConfig, 'connectionWidth')} />
          <SelectOption label={mode('hourglass.connectionCorners')} value={hourglassConfig.connectionCorners || 'rounded'} onChange={set(hourglassConfig, setHourglassConfig, 'connectionCorners')} options={[
            ['rounded', mode('hourglass.rounded')], ['square', mode('hourglass.square')],
          ]} />
        </>
      ) : null}

      {chartType === 'genogram' ? (
        <>
          <SelectOption label={mode('genogram.eventPosition')} value={genogramConfig.eventPosition || 'right'} onChange={set(genogramConfig, setGenogramConfig, 'eventPosition')} options={[
            ['right', mode('genogram.right')], ['below', mode('genogram.below')],
          ]} />
          <SelectOption label={mode('genogram.eventBackground')} value={genogramConfig.eventBackground || 'none'} onChange={set(genogramConfig, setGenogramConfig, 'eventBackground')} options={[
            ['none', mode('genogram.none')], ['filled', mode('genogram.filled')],
          ]} />
        </>
      ) : null}

      {chartType === 'distribution' ? (
        <>
          <SelectOption label={t('chartOptions.distributionType')} value={distributionType || 'gender'} onChange={setDistributionType} options={DISTRIBUTION_TYPES.map((type) => [type.id, t(`chartOptions.distribution.${type.id}`)])} />
          <SelectOption label={t('chartOptions.graphType')} value={distributionGraphType || 'bar'} onChange={setDistributionGraphType} options={['bar', 'line'].map((id) => [id, t(`chartOptions.graph.${id}`)])} />
          <CheckOption label={t('chartOptions.relative')} checked={distributionRelativeValues} onChange={setDistributionRelativeValues} />
          <div className="grid grid-cols-2 gap-2">
            <TextOption label={t('chartOptions.fromYear')} type="number" value={distributionFromYear} onChange={setDistributionFromYear} placeholder={t('chartOptions.anyYear')} />
            <TextOption label={t('chartOptions.toYear')} type="number" value={distributionToYear} onChange={setDistributionToYear} placeholder={t('chartOptions.anyYear')} />
          </div>
        </>
      ) : null}

      {chartType === 'sociogram' ? (
        <>
          {SOCIOGRAM_TOGGLES.map(([key, fallback]) => (
            <CheckOption key={key} label={t(`chartOptions.socio.${key}`)} checked={sociogramConfig[key] ?? fallback} onChange={set(sociogramConfig, setSociogramConfig, key)} />
          ))}
          <RangeField
            label={t('chartOptions.socio.associatedPersonsSpacing')}
            value={Number.isFinite(sociogramConfig.associatedPersonsSpacing) ? sociogramConfig.associatedPersonsSpacing : 80}
            min={10}
            max={400}
            onChange={set(sociogramConfig, setSociogramConfig, 'associatedPersonsSpacing')}
          />
        </>
      ) : null}

      {chartType === 'timeline' ? (
        <>
          <SelectOption label={t('chartOptions.grouping')} value={timelineGrouping || 'none'} onChange={setTimelineGrouping} options={TIMELINE_GROUPINGS.map((id) => [id, t(`chartOptions.timelineGrouping.${id}`)])} />
          <SelectOption label={t('chartOptions.markers')} value={timelineMarkerMode || 'bar'} onChange={setTimelineMarkerMode} options={['bar', 'event'].map((id) => [id, t(`chartOptions.marker.${id}`)])} />
          <CheckOption label={t('chartOptions.bestFit')} checked={timelineCollapse !== false} onChange={setTimelineCollapse} />
        </>
      ) : null}

      {chartType === 'family-chart' ? (
        <>
          <CheckOption label={t('chartOptions.foldRepeated')} checked={collapseDuplicates !== false} onChange={onCollapseDuplicatesChange} />
          <RangeField label={t('chartOptions.horizontal')} value={spacing.horizontal} min={8} max={120} onChange={(horizontal) => onSpacingChange({ ...spacing, horizontal })} />
          <RangeField label={t('chartOptions.vertical')} value={spacing.vertical} min={50} max={220} onChange={(vertical) => onSpacingChange({ ...spacing, vertical })} />
          <RangeField label={t('chartOptions.branchSpace')} value={spacing.branch} min={8} max={120} onChange={(branchSpace) => onSpacingChange({ ...spacing, branch: branchSpace })} />
        </>
      ) : null}

      {chartType === 'relationship' ? <RelationshipPathControls secondId={selection.secondId} setSecondId={selection.setSecondId} {...relationship} /> : null}
      {chartType === 'virtual' ? <VirtualTreeOptionsPanel {...virtualOptions} /> : null}
    </>
  );
}

export default ChartOptionsPanel;
