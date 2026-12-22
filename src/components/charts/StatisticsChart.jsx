/**
 * Statistics chart — one figure about the whole tree at a time, as bars or a
 * line. Pressing a bar lists the records behind it.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { buildStatisticsData } from '../../lib/chartData/statisticsBuilder.js';
import { formatCenturyOrdinal, loadGenealogyMetricRecords } from '../../lib/genealogyMetrics.js';
import { formatInteger, textDirection } from '../../lib/i18n.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { statisticsDrilldown } from '../../lib/statistics.js';
import { Gender, genderLabel } from '../../models/index.js';
import { Select } from '../ui/Select.jsx';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { StatisticsDrilldownSheet } from './StatisticsDrilldownSheet.jsx';
import { DEFAULT_THEME } from './theme.js';

const GENDERS = { male: Gender.Male, female: Gender.Female, intersex: Gender.Intersex, unknown: Gender.UnknownGender };

const pairs = (rows, key) => (Array.isArray(rows) ? rows : []).map((row) => ({ id: String(row[key] ?? ''), value: Number(row.count) || 0 })).filter((row) => row.id);

/** What each figure reads, how a bar is named, and what it lists when pressed. */
const SECTIONS = [
  {
    id: 'gender',
    rows: (data) => Object.entries(data.gender || {}).map(([id, value]) => ({ id, value })),
    label: (id) => genderLabel(GENDERS[id] ?? Gender.UnknownGender),
    criterion: (id) => ({ kind: 'gender', value: id }),
  },
  { id: 'birthsByCentury', rows: (data) => pairs(data.birthsByCentury, 'century'), label: centuryName, criterion: (id) => ({ kind: 'birthCentury', value: Number(id) }) },
  { id: 'deathsByCentury', rows: (data) => pairs(data.deathsByCentury, 'century'), label: centuryName, criterion: (id) => ({ kind: 'deathCentury', value: Number(id) }) },
  { id: 'surnames', rows: (data) => pairs(data.surnames, 'name'), criterion: (id) => ({ kind: 'surname', value: id }) },
  { id: 'countries', rows: (data) => pairs(data.countries, 'name'), criterion: (id) => ({ kind: 'placeCountry', value: id }) },
  { id: 'occupations', rows: (data) => pairs(data.rich?.topOccupations, 'name'), criterion: (id) => ({ kind: 'occupation', value: id }) },
  { id: 'childrenPerFamily', rows: (data) => pairs(data.rich?.childrenPerFamily, 'children'), label: numberName, criterion: (id) => ({ kind: 'childrenPerFamily', value: Number(id) }) },
  { id: 'ageAtMarriage', rows: (data) => pairs(data.rich?.ageAtMarriage, 'name'), label: (id) => id.replace('-', '–'), criterion: (id) => ({ kind: 'ageAtMarriage', value: id }) },
  { id: 'marriageMonths', rows: (data) => pairs(data.rich?.marriageMonths, 'month'), label: monthName, criterion: (id) => ({ kind: 'marriageMonth', value: id }) },
];

function centuryName(id, { t, localization }) {
  return t('statistics.centuryLabel', { century: formatCenturyOrdinal(id, localization) });
}

function numberName(id, { localization }) {
  return Number.isFinite(Number(id)) ? formatInteger(Number(id), localization) : id;
}

function monthName(id, { localization }) {
  const month = Number(id);
  if (!(month >= 1 && month <= 12)) return id;
  return new Intl.DateTimeFormat(localization.locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, month - 1, 15)));
}

const TOP = 64;
const ROW = 30;

export function StatisticsChart({ chartCanvasRef, theme = DEFAULT_THEME, ...canvasProps }) {
  const translation = useTranslation();
  const { t, localization } = translation;
  const isMobile = useIsMobile();
  const [data, setData] = useState(null);
  const [records, setRecords] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sectionId, setSectionId] = useState('gender');
  const [graph, setGraph] = useState('bars');
  const [drilldown, setDrilldown] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([buildStatisticsData({}), loadGenealogyMetricRecords()])
      .then(([result, loaded]) => { if (!cancelled) { setData(result); setRecords(loaded); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const section = SECTIONS.find((item) => item.id === sectionId);
  const rows = useMemo(() => (data ? section.rows(data).filter((row) => row.value > 0) : []), [data, section]);

  if (failed) return <ChartEmptyState theme={theme}>{t('statistics.chart.computeError')}</ChartEmptyState>;
  if (!data) return <ChartEmptyState theme={theme}>{t('statistics.computing')}</ChartEmptyState>;

  const nameOf = (row) => section.label?.(row.id, translation) ?? row.id;
  const colorOf = (row) => theme.gender[sectionId === 'gender' ? GENDERS[row.id] ?? Gender.UnknownGender : Gender.Male].stroke;
  const max = Math.max(1, ...rows.map((row) => row.value));
  const number = (value) => formatInteger(value, localization);
  // Drawn narrower on a phone, so the text stays readable.
  const WIDTH = isMobile ? 350 : 760;
  const LABELS = isMobile ? 120 : 170;
  const PLOT = WIDTH - LABELS - (isMobile ? 45 : 70);
  // The whole drawing is turned round for a language read from the right.
  const rtl = localization.direction === 'rtl';
  const at = (x) => (rtl ? WIDTH - x : x);
  const text = { fontFamily: theme.fontFamily, direction: rtl ? 'rtl' : 'ltr' };
  const open = (row) => setDrilldown({ title: nameOf(row), rows: statisticsDrilldown(records, section.criterion(row.id)) });
  const pressable = (row) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': t('statistics.chart.openBucket', { label: nameOf(row) }),
    className: 'cursor-pointer',
    onClick: () => open(row),
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      open(row);
    },
  });

  const bars = () => rows.map((row, index) => {
    const y = TOP + index * ROW;
    const width = Math.max(2, (row.value / max) * PLOT);
    const name = trim(nameOf(row), isMobile ? 16 : 24);
    return (
      <g key={row.id} {...pressable(row)}>
        <rect x={0} y={y} width={WIDTH} height={ROW} fill="transparent" />
        <text {...text} direction={textDirection(name)} x={at(LABELS - 8)} y={y + ROW / 2 + 4} fontSize={13} textAnchor={(textDirection(name) === 'rtl') === rtl ? 'end' : 'start'} fill={theme.text}>{name}</text>
        <rect x={rtl ? at(LABELS + width) : LABELS} y={y + 6} width={width} height={ROW - 12} rx={4} fill={colorOf(row)} />
        <text {...text} x={at(LABELS + width + 8)} y={y + ROW / 2 + 4} fontSize={12} fill={theme.textMuted}>{number(row.value)}</text>
      </g>
    );
  });

  const line = () => {
    const height = 280;
    const step = rows.length > 1 ? (WIDTH - 80) / (rows.length - 1) : 0;
    // Names would run into each other on a long axis; leave some out.
    const every = Math.max(1, Math.ceil(rows.length / (isMobile ? 4 : 10)));
    const points = rows.map((row, index) => [at(40 + index * step), TOP + height - (row.value / max) * (height - 20)]);
    return (
      <>
        <line x1={0} x2={WIDTH} y1={TOP + height} y2={TOP + height} stroke={theme.connector} strokeOpacity={0.5} />
        <polyline points={points.map((point) => point.join(',')).join(' ')} fill="none" stroke={theme.gender[Gender.Male].stroke} strokeWidth={2.5} strokeLinejoin="round" />
        {rows.map((row, index) => (
          <g key={row.id} {...pressable(row)}>
            <circle cx={points[index][0]} cy={points[index][1]} r={14} fill="transparent" />
            <circle cx={points[index][0]} cy={points[index][1]} r={5} fill={colorOf(row)} />
            <text {...text} x={points[index][0]} y={points[index][1] - 12} fontSize={11} textAnchor="middle" fill={theme.textMuted}>{number(row.value)}</text>
            {index % every ? null : <text {...text} x={points[index][0]} y={TOP + height + 20} fontSize={11} textAnchor="middle" fill={theme.text}>{trim(nameOf(row), 12)}</text>}
          </g>
        ))}
      </>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-2 px-4 pb-2 md:px-6">
        <div className="w-56 min-w-0">
          <Select ariaLabel={t('statistics.chart.statistic')} value={sectionId} onChange={setSectionId} options={SECTIONS.map(({ id }) => ({ value: id, label: t(`statistics.chart.sections.${id}`) }))} />
        </div>
        <div className="w-32">
          <Select ariaLabel={t('statistics.chart.graphType')} value={graph} onChange={setGraph} options={['bars', 'lines'].map((id) => ({ value: id, label: t(`statistics.chart.${id}`) }))} />
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <ChartCanvas ref={chartCanvasRef} theme={theme} {...canvasProps}>
          <g transform="translate(20,20)">
            <text {...text} x={at(0)} y={18} fontSize={18} fontWeight={600} fill={theme.text}>{t(`statistics.chart.sections.${sectionId}`)}</text>
            <text {...text} x={at(0)} y={38} fontSize={12} fill={theme.textMuted}>
              {[['people', data.totals.persons], ['families', data.totals.families], ['places', data.totals.places]]
                .map(([key, count]) => t(`chartText.${key}`, { count, formatted: number(count) })).join(' · ')}
            </text>
            {rows.length
              ? (graph === 'lines' ? line() : bars())
              : <text {...text} x={at(0)} y={TOP + 20} fontSize={13} fill={theme.textMuted}>{t('statistics.chart.noData')}</text>}
          </g>
        </ChartCanvas>
      </div>
      {drilldown ? <StatisticsDrilldownSheet value={drilldown} onClose={() => setDrilldown(null)} /> : null}
    </div>
  );
}

function trim(value, max) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export default StatisticsChart;
