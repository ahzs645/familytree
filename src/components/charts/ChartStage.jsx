/**
 * ChartStage — draws the chart that matches the selected type. `selection` is
 * the useChartSelection() result, `data` the useChartData() result.
 */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { AncestorChart } from './AncestorChart.jsx';
import { DescendantChart } from './DescendantChart.jsx';
import { DoubleAncestorChart } from './DoubleAncestorChart.jsx';
import { DistributionChart } from './DistributionChart.jsx';
import { FamilyChartView } from './FamilyChartView.jsx';
import { FanChart } from './FanChart.jsx';
import { HourglassChart } from './HourglassChart.jsx';
import { RelationshipPathChart } from './RelationshipPathChart.jsx';
import {
  CircularAncestorChart,
  FractalAncestorChart,
  GenogramChart,
  LifespanDescendantChart,
  RadialDescendantTimelineChart,
  SociogramChart,
  TimelineChart,
} from './SpecializedCharts.jsx';
import { StatisticsChart } from './StatisticsChart.jsx';
import { TreeChart } from './TreeChart.jsx';
import { VirtualTree3D } from './VirtualTree3D.jsx';
import { VirtualTreeDiagram } from './VirtualTreeDiagram.jsx';

const FRACTAL_VARIANTS = { 'fractal-h-tree': 'h-tree', 'square-tree': 'square', 'fractal-tree': 'fractal' };

/** Charts that show little for someone without children. */
const CHILDREN_NEEDED = new Set(['descendant', 'radial-descendant', 'lifespan', 'genogram']);

export function ChartStage({
  chartCanvasRef,
  theme,
  chartPage,
  overlays,
  colorForPerson,
  overlayChartProps,
  onPersonClick,
  openPersonInPanel,
  onEditPerson,
  selection,
  data,
  compact,
  mirrored,
  relationshipPaths,
  chartSpacing,
  showKinships,
  collapseDuplicates,
  isReadOnly,
  virtualOptions,
}) {
  const { t } = useTranslation();
  const { chartType, rootId, secondId, generations, fanConfig } = selection;
  const { ancestorTree, descendantTree } = data;
  // What every drawing takes.
  const common = { focusId: rootId, titleAbove: compact, chartCanvasRef, theme, page: chartPage, overlays, colorForPerson, onPersonClick, ...overlayChartProps };

  const chart = () => {
    switch (chartType) {
      case 'ancestor':
        return <AncestorChart {...common} tree={ancestorTree} options={{ ...selection.ancestorConfig, branch: selection.ancestorBranch }} generations={generations} compact={compact} mirrored={mirrored} />;
      case 'descendant':
        return <DescendantChart {...common} tree={descendantTree} options={selection.descendantConfig} mirrored={mirrored} />;
      case 'hourglass':
        return (
          <HourglassChart
            {...common}
            ancestorTree={ancestorTree}
            descendantTree={descendantTree}
            partnerAncestorTree={data.partnerAncestorTree}
            options={selection.hourglassConfig}
            generations={selection.hourglassAncestorGens}
            compact={compact}
            mirrored={mirrored}
          />
        );
      case 'tree':
      case 'symmetrical':
        return (
          <TreeChart
            {...common}
            ancestorTree={ancestorTree}
            descendantTree={descendantTree}
            completeTreeData={data.completeTreeData}
            options={selection.treeConfig}
            generations={generations}
            compact={compact}
            mirrored={mirrored}
            variant={chartType === 'symmetrical' ? 'symmetrical' : 'horizontal'}
          />
        );
      case 'family-chart':
        return (
          <FamilyChartView
            {...common}
            ancestorTree={ancestorTree}
            descendantTree={descendantTree}
            rootId={rootId}
            onInspectPerson={openPersonInPanel}
            onEditPerson={onEditPerson}
            spacing={chartSpacing}
            showKinships={showKinships}
            collapseDuplicates={collapseDuplicates}
            editable={!isReadOnly}
          />
        );
      case 'double-ancestor':
        return (
          <DoubleAncestorChart
            {...common}
            leftTree={ancestorTree}
            rightTree={data.secondAncestorTree}
            leftGenerations={selection.doubleAncestorLeftGens}
            rightGenerations={selection.doubleAncestorRightGens}
            compact={compact}
          />
        );
      case 'fan':
        return (
          <FanChart
            {...common}
            tree={fanConfig.mode === 'descendant' ? descendantTree : ancestorTree}
            generations={generations}
            arcDegrees={selection.fanArcDegrees}
            mode={fanConfig.mode}
            startAngle={fanConfig.startAngle}
            expandSmallSlices={fanConfig.expandSmallSlices}
          />
        );
      case 'circular':
        return <CircularAncestorChart {...common} tree={ancestorTree} generations={generations} compact={compact} mirrored={mirrored} />;
      case 'fractal-h-tree':
      case 'square-tree':
      case 'fractal-tree':
        return <FractalAncestorChart {...common} tree={ancestorTree} generations={generations} variant={FRACTAL_VARIANTS[chartType]} />;
      case 'radial-descendant':
        return <RadialDescendantTimelineChart {...common} tree={descendantTree} />;
      case 'lifespan':
        return <LifespanDescendantChart {...common} tree={descendantTree} />;
      case 'timeline':
        return <TimelineChart {...common} ancestorTree={ancestorTree} descendantTree={descendantTree} timelineData={data.timelineData} />;
      case 'genogram':
        return (
          <GenogramChart
            {...common}
            tree={descendantTree}
            genogramData={data.genogramData}
            options={selection.genogramConfig}
            // Like `compact`: charts saved before it keep the spacing their
            // drawings were placed on.
            roomy={compact}
            mirrored={mirrored}
          />
        );
      case 'sociogram':
        return <SociogramChart {...common} sociogramData={data.sociogramData} />;
      case 'relationship':
        return <RelationshipPathChart {...common} result={data.selectedRelationshipResult} pathCount={relationshipPaths.length} secondPicked={!!secondId} />;
      case 'statistics':
        return <StatisticsChart {...common} />;
      case 'distribution':
        return <DistributionChart {...common} distributionData={data.distributionData} distributionType={selection.distributionType} />;
      case 'virtual':
        return virtualOptions.virtualViewMode === '3d' ? (
          <VirtualTree3D
            virtualTreeData={virtualOptions.virtualTreeData}
            symbolMode={virtualOptions.virtualSymbolMode}
            colorMode={virtualOptions.virtualColorMode}
            relationshipPathIds={data.relationshipPathIds}
            dof={virtualOptions.virtualDof}
            layoutOptions={data.virtualLayoutOptions}
            showGenerationBands={virtualOptions.virtualShowGenerationBands}
            onPick={(id) => openPersonInPanel({ recordName: id })}
            onFlatView={() => virtualOptions.setVirtualViewMode('2d')}
          />
        ) : (
          <VirtualTreeDiagram
            {...common}
            // Flat, both directions at once would be the hourglass chart.
            tree={virtualOptions.virtualSource === 'ancestor' ? ancestorTree : descendantTree}
            source={virtualOptions.virtualSource}
            options={{ orientation: virtualOptions.virtualOrientation, hSpacing: virtualOptions.virtualHSpacing, vSpacing: virtualOptions.virtualVSpacing }}
          />
        );
      default:
        return null;
    }
  };

  const childless = CHILDREN_NEEDED.has(chartType) && descendantTree && !descendantTree.unions?.some((union) => union.children?.length);

  return (
    <div className="relative min-w-0 flex-1 overflow-hidden">
      {chart()}
      {childless ? (
        <p className="pointer-events-none absolute inset-x-4 top-3 text-center text-sm text-muted-foreground">{t('chartText.noChildren')}</p>
      ) : null}
    </div>
  );
}
