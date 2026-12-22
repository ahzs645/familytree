/**
 * Read-only chart preview loaded from a compressed share-link token.
 * Mounted at /view/:token. No IndexedDB writes, no navigation outside payload.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Link2Off } from 'lucide-react';
import { BdiText, LtrText } from '../components/BdiText.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger } from '../lib/i18n.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { lifeSpanLabel } from '../models/index.js';
import { decodeSharePayload, SHARE_PAYLOAD_VERSION } from '../lib/chartShareLink.js';
import { mirrorsChart } from '../components/charts/chartCatalog.js';
import { getTheme } from '../components/charts/theme.js';
import { AncestorChart } from '../components/charts/AncestorChart.jsx';
import { StatisticsChart } from '../components/charts/StatisticsChart.jsx';
import { DescendantChart } from '../components/charts/DescendantChart.jsx';
import { HourglassChart } from '../components/charts/HourglassChart.jsx';
import { TreeChart } from '../components/charts/TreeChart.jsx';
import { DoubleAncestorChart } from '../components/charts/DoubleAncestorChart.jsx';
import { FanChart } from '../components/charts/FanChart.jsx';
import {
  CircularAncestorChart,
  FractalAncestorChart,
} from '../components/charts/SpecializedCharts.jsx';

export default function ChartPreview(props) {
  return <ChartPreviewContent {...props} />;
}

export function ChartPreviewContent({ token: tokenOverride }) {
  const { token: routeToken } = useParams();
  const token = tokenOverride || routeToken;
  const { t } = useTranslation();
  const [state, setState] = useState({ status: 'loading', payload: null, error: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await decodeSharePayload(token);
        if (cancelled) return;
        if (!payload || typeof payload !== 'object') {
          setState({ status: 'error', error: new Error('Invalid payload'), payload: null });
          return;
        }
        if (payload.version !== SHARE_PAYLOAD_VERSION) {
          setState({ status: 'error', error: new Error(`Unsupported payload version v${payload.version}`), payload: null });
          return;
        }
        setState({ status: 'ready', payload, error: null });
      } catch (err) {
        if (!cancelled) setState({ status: 'error', payload: null, error: err });
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  if (state.status === 'loading') return <div className="p-6 text-sm text-muted-foreground">{t('sharedChart.opening')}</div>;
  if (state.status === 'error') {
    return <EmptyState icon={Link2Off} title={t('sharedChart.failed')} description={t('sharedChart.failedHint')} action={{ label: t('sharedChart.home'), to: '/' }} />;
  }
  return <PreviewBody payload={state.payload} />;
}

function PreviewBody({ payload }) {
  const { t, localization } = useTranslation();
  const { chart, trees } = payload;
  const persons = payload.persons || {};
  const families = payload.families || {};
  const rootId = chart?.roots?.primaryPersonId;
  const rootPerson = payload.rootPerson || (rootId ? persons[rootId] : null);
  const personCount = payload.counts?.persons ?? Object.keys(persons).length;
  const familyCount = payload.counts?.families ?? Object.keys(families).length;
  const hasRenderableTree = Boolean(trees?.ancestorTree || trees?.descendantTree);

  return (
    <div className="bg-background text-foreground flex flex-col overflow-hidden" style={{ height: '100dvh', minHeight: '100vh' }}>
      <header className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-3 md:px-6">
        <h1 className="min-w-0 text-xl font-semibold"><BdiText>{chart?.name || t('sharedChart.untitled')}</BdiText></h1>
        <span className="text-sm text-muted-foreground">
          {t('chartText.people', { count: personCount, formatted: formatInteger(personCount, localization) })} · {t('chartText.families', { count: familyCount, formatted: formatInteger(familyCount, localization) })}
        </span>
        <span className="text-sm text-muted-foreground">{t('sharedChart.viewOnly')}</span>
        <Link to="/" className="ms-auto text-sm text-interactive hover:underline">{t('sharedChart.home')}</Link>
      </header>
      <main className="flex-1 min-h-0 overflow-hidden">
        {hasRenderableTree ? (
          <PreviewChart payload={payload} />
        ) : (
          <LegacyPreview chart={chart} rootPerson={rootPerson} />
        )}
      </main>
    </div>
  );
}

function PreviewChart({ payload }) {
  const { localization } = useTranslation();
  const { chart, trees } = payload;
  const chartType = chart?.chartType || 'ancestor';
  const theme = useMemo(() => getTheme(chart?.compositorConfig?.themeId || 'auto'), [chart?.compositorConfig?.themeId]);
  const generations = Number(chart?.builderConfig?.common?.generations) || 5;
  const page = useMemo(() => {
    const setup = chart?.pageSetup || {};
    return {
      title: setup.title || '',
      note: setup.note || '',
      paperSize: setup.paperSize || setup.size || 'letter',
      orientation: setup.orientation || 'landscape',
      backgroundColor: setup.backgroundColor || theme.background,
      margins: setup.margins,
      printMargins: setup.printMargins,
      overlap: setup.overlap || 0,
      cutMarks: Boolean(setup.cutMarks),
      printPageNumbers: Boolean(setup.printPageNumbers),
      spreadPages: Boolean(setup.spreadPages),
      omitEmptyPages: setup.omitEmptyPages !== false,
    };
  }, [chart?.pageSetup, theme]);
  const overlays = Array.isArray(chart?.compositorConfig?.overlays) ? chart.compositorConfig.overlays : [];

  // As the chart was drawn when it was shared.
  const compact = Boolean(chart?.builderConfig?.ancestor?.compact);
  const common = { theme, page, overlays, titleAbove: compact, focusId: chart?.roots?.primaryPersonId };
  const mirrored = mirrorsChart(chart?.builderConfig?.ancestor || {}, localization);

  if (chartType === 'statistics') {
    // About whatever tree this browser holds, which is not the sender's.
    return <StatisticsChart {...common} />;
  }
  if (chartType === 'descendant') {
    return <DescendantChart tree={trees.descendantTree} options={chart?.builderConfig?.descendant} mirrored={mirrored} {...common} />;
  }
  if (chartType === 'hourglass') {
    return <HourglassChart ancestorTree={trees.ancestorTree} descendantTree={trees.descendantTree} generations={chart?.builderConfig?.hourglass?.ancestorGenerations || generations} options={chart?.builderConfig?.hourglass} compact={compact} mirrored={mirrored} {...common} />;
  }
  if (chartType === 'tree' || chartType === 'symmetrical') {
    return <TreeChart ancestorTree={trees.ancestorTree} descendantTree={trees.descendantTree} generations={generations} variant={chartType === 'symmetrical' ? 'symmetrical' : 'horizontal'} compact={compact} mirrored={mirrored} {...common} />;
  }
  if (chartType === 'double-ancestor') {
    return <DoubleAncestorChart leftTree={trees.ancestorTree} rightTree={trees.secondAncestorTree} leftGenerations={generations} rightGenerations={generations} compact={compact} {...common} />;
  }
  if (chartType === 'fan') {
    const fan = chart?.builderConfig?.fan || {};
    return <FanChart tree={fan.mode === 'descendant' ? trees.descendantTree : trees.ancestorTree} generations={generations} arcDegrees={fan.arcDegrees} mode={fan.mode} startAngle={fan.startAngle} expandSmallSlices={fan.expandSmallSlices} {...common} />;
  }
  if (chartType === 'circular') {
    return <CircularAncestorChart tree={trees.ancestorTree} generations={generations} compact={compact} mirrored={mirrored} {...common} />;
  }
  if (chartType === 'fractal-h-tree') {
    return <FractalAncestorChart tree={trees.ancestorTree} generations={generations} variant="h-tree" {...common} />;
  }
  if (chartType === 'square-tree') {
    return <FractalAncestorChart tree={trees.ancestorTree} generations={generations} variant="square" {...common} />;
  }
  if (chartType === 'fractal-tree') {
    return <FractalAncestorChart tree={trees.ancestorTree} generations={generations} variant="fractal" {...common} />;
  }
  return <AncestorChart tree={trees.ancestorTree} generations={generations} options={chart?.builderConfig?.ancestor} compact={compact} mirrored={mirrored} {...common} />;
}

function LegacyPreview({ rootPerson }) {
  const summary = rootPerson?.summary || rootPerson;
  if (!summary) return null;
  return (
    <div className="mx-auto max-w-md p-6">
      <section className="rounded-xl bg-card p-4 text-center">
        <div className="text-base font-semibold"><BdiText>{localizeNoName(summary.fullName)}</BdiText></div>
        <div className="text-sm text-muted-foreground"><LtrText>{lifeSpanLabel(summary)}</LtrText></div>
      </section>
    </div>
  );
}
