/**
 * Statistics — what the tree adds up to.
 *
 * Two kinds of number share this page. A count of records cannot be wrong; a
 * figure such as the average lifespan comes from whichever people carry both
 * dates, often a handful. So every such figure says how many records it comes
 * from, and one that covers too little of the tree is drawn in grey and marked.
 *
 * The graphs are a list of names; lib/graphs works out and words each of them.
 */
import React, { useEffect, useState } from 'react';
import { computeStatistics, statisticsDrilldown } from '../lib/statistics.js';
import { loadGenealogyMetricRecords } from '../lib/genealogyMetrics.js';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { humanizeType } from '../utils/humanizeType.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { ProvisionalBadge, StatisticCard } from '../components/graphs/StatisticCard.jsx';
import { StatisticsDrilldownSheet } from '../components/charts/StatisticsDrilldownSheet.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { NoDataYet } from '../components/NoDataYet.jsx';

/** The line under a figure, e.g. "Based on 6 of 836 people". */
function basisText(t, coverage, localization) {
  const num = (value) => formatInteger(value, localization);
  return t(coverage.complete ? 'statistics.basisPeopleAll' : 'statistics.basisPeople', { sample: num(coverage.sample), total: num(coverage.population) });
}

const ROW = '-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-md px-2 py-2 text-start enabled:hover:bg-accent';

/** Graphs by subject. One with nothing to show is left out. `wide` takes a full row. */
const GROUPS = [
  { id: 'time', graphs: ['eventsOverTime:wide', 'birthsByCentury', 'deathsByCentury', 'birthMonths', 'marriageMonths', 'birthMonthsOverTime:wide'] },
  { id: 'ages', graphs: ['ageAtDeath:wide', 'lifespanByCentury', 'ageAtMarriage'] },
  { id: 'names', graphs: ['givenNames', 'surnames', 'namesOverTime:wide'] },
  { id: 'families', graphs: ['childrenPerFamily', 'gender', 'occupations', 'countries'] },
];

const GRID = 'grid grid-cols-1 gap-4 wide:grid-cols-2';

function Card({ title, children }) {
  return (
    <section className="min-w-0 rounded-xl bg-card p-4">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** One figure. A provisional one is drawn lighter than an exact count. */
function StatLine({ label, value, hint, basis, provisional, onClick, title }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={title}
      className={ROW}
    >
      <span className="flex items-baseline gap-3">
        <span className="flex-1 text-sm">{label}</span>
        <span className={cn(
          'text-base tabular-nums',
          provisional ? 'font-medium text-muted-foreground' : 'font-semibold text-foreground',
        )}>{value}</span>
      </span>
      {(basis || provisional) && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {provisional && <ProvisionalBadge />}
          {basis && <span className="text-xs text-muted-foreground">{basis}</span>}
        </span>
      )}
      {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
    </Tag>
  );
}

export default function Statistics() {
  const { t, localization } = useTranslation();
  const [stats, setStats] = useState(null);
  const [records, setRecords] = useState(null);
  const [drilldown, setDrilldown] = useState(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const loaded = await loadGenealogyMetricRecords();
      const s = await computeStatistics(loaded);
      if (!cancel) {
        setRecords(loaded);
        setStats(s);
      }
    })();
    return () => { cancel = true; };
  }, []);

  if (!stats) return <div className="p-6 text-sm text-muted-foreground">{t('statistics.computing')}</div>;
  if (!stats.persons) return <NoDataYet />;

  const num = (value) => formatInteger(value, localization);
  const coverage = stats.coverage;
  const basis = (key) => basisText(t, coverage[key], localization);
  const openDrilldown = (title, criterion) => {
    if (!records) return;
    setDrilldown({ title, rows: statisticsDrilldown(records, criterion) });
  };
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('statistics.title')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <p className="mb-4 text-sm text-muted-foreground">
          {t('statistics.coverageSummary', {
            birth: num(coverage.birthDate.sample),
            death: num(coverage.deathDate.sample),
            total: num(stats.persons),
          })}
        </p>
        <div className={GRID}>
          <Card title={t('statistics.records')}>
            {Object.entries(stats.counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([type, n]) => (
              <StatLine key={type} label={t(`recordTypes.${type}`, { defaultValue: humanizeType(type) })} value={num(n)} onClick={() => openDrilldown(t(`recordTypes.${type}`, { defaultValue: humanizeType(type) }), { kind: 'count', recordType: type })} />
            ))}
          </Card>

          <Card title={t('statistics.people')}>
            <StatLine label={t('statistics.totalPersons')} value={num(stats.persons)} onClick={() => openDrilldown(t('statistics.totalPersons'), { kind: 'allPersons' })} />
            <StatLine
              label={t('statistics.probablyLiving')}
              value={num(stats.probablyLiving)}
              basis={basis('probablyLiving')}
              provisional={coverage.probablyLiving.provisional}
              hint={t('statistics.probablyLivingHint')}
              onClick={() => openDrilldown(t('statistics.probablyLiving'), { kind: 'probablyLiving' })}
            />
            <StatLine
              label={t('statistics.averageLifespan')}
              value={stats.avgLifespan ? t('statistics.years', { count: stats.avgLifespan }) : '—'}
              basis={basis('lifespan')}
              provisional={coverage.lifespan.provisional}
            />
          </Card>

          <StatisticCard id="completeness" records={records} onOpen={openDrilldown} className="wide:col-span-2" />
        </div>

        {GROUPS.map(({ id, graphs }) => (
          <section key={id} className="mt-6 [&:not(:has(section))]:hidden">
            <h2 className="mb-2 text-base font-semibold">{t(`statistics.groups.${id}`)}</h2>
            <div className={GRID}>
              {graphs.map((entry) => {
                const [name, wide] = entry.split(':');
                return <StatisticCard key={name} id={name} records={records} onOpen={openDrilldown} className={wide && 'wide:col-span-2'} />;
              })}
            </div>
          </section>
        ))}
      </div>
      {drilldown && <StatisticsDrilldownSheet value={drilldown} onClose={() => setDrilldown(null)} />}
    </div>
  );
}
