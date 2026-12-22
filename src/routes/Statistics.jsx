/**
 * Statistics — what the tree adds up to.
 *
 * Two kinds of number share this page. A count of records cannot be wrong; a
 * figure such as the average lifespan comes from whichever people carry both
 * dates, often a handful. So every such figure says how many records it comes
 * from, and one that covers too little of the tree is drawn in grey and marked.
 */
import React, { useEffect, useState } from 'react';
import { computeStatistics, statisticsDrilldown } from '../lib/statistics.js';
import {
  formatCenturyOrdinal,
  loadGenealogyMetricRecords,
} from '../lib/genealogyMetrics.js';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { humanizeType } from '../utils/humanizeType.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { StatisticsDrilldownSheet } from '../components/charts/StatisticsDrilldownSheet.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { NoDataYet } from '../components/NoDataYet.jsx';

/**
 * The denominator sentence, per unit of population. Written as whole sentences
 * rather than a shared "{sample} of {total} {noun}" template because the noun
 * inflects with the number in several of the languages this app ships.
 */
const BASIS_MESSAGES = {
  people: { partial: 'statistics.basisPeople', all: 'statistics.basisPeopleAll' },
  places: { partial: 'statistics.basisPlaces', all: 'statistics.basisPlacesAll' },
};

/** The line under a figure, e.g. "Based on 6 of 836 people"; '' for an empty tree. */
function coverageBasisText(t, coverage, localization) {
  if (!coverage || !coverage.population) return '';
  const num = (value) => formatInteger(value, localization);
  const messages = BASIS_MESSAGES[coverage.unit] || BASIS_MESSAGES.people;
  return t(coverage.complete ? messages.all : messages.partial, { sample: num(coverage.sample), total: num(coverage.population) });
}

/** Not an error: the figure is right for the records it covers. The title says so. */
function ProvisionalBadge() {
  const { t } = useTranslation();
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" title={t('statistics.provisionalTitle')}>
      {t('statistics.provisional')}
    </span>
  );
}

const ROW = '-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-md px-2 py-2 text-start enabled:hover:bg-accent';

function Card({ title, basis, provisional, children }) {
  return (
    <section className="min-w-0 rounded-xl bg-card p-4">
      <div className="mb-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {provisional && <ProvisionalBadge />}
        </div>
        {basis && <div className="text-xs text-muted-foreground">{basis}</div>}
      </div>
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

/** How many people have a field. The row opens the ones who still lack it. */
function CoverageRow({ label, coverage, missingLabel, onClick, localization, t }) {
  const num = (value) => formatInteger(value, localization);
  const openLabel = t('statistics.coverageOpenMissing', {
    label: missingLabel,
    count: num(coverage.missing),
  });
  return (
    <button
      type="button"
      onClick={onClick}
      title={openLabel}
      aria-label={openLabel}
      className={ROW}
    >
      <span className="flex items-baseline gap-3">
        <span className="flex-1 text-sm">{label}</span>
        <span className="text-base font-semibold text-foreground tabular-nums">
          {t('statistics.coverageValue', {
            have: num(coverage.sample),
            total: num(coverage.population),
          })}
        </span>
      </span>
      <span className="mt-1 flex items-center gap-2">
        <span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-secondary">
          <span className="block h-full bg-primary" style={{ width: `${coverage.percent}%` }} />
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('statistics.coverageDetail', {
            percent: num(Math.round(coverage.percent)),
            missing: num(coverage.missing),
          })}
        </span>
      </span>
    </button>
  );
}

/** A bar with its name and its number. The bar is never the only place the number is. */
function HBar({ value, max, label, provisional, onClick, localization }) {
  const width = max > 0 ? Math.max(1, (value / max) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="-mx-2 grid min-h-9 w-[calc(100%+1rem)] grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 text-start text-sm hover:bg-accent max-md:min-h-11"
    >
      <span className="truncate"><bdi>{label}</bdi></span>
      <span className="block h-3">
        {value > 0 ? <span className={cn('block h-full rounded-e', provisional ? 'bg-muted-foreground' : 'bg-primary')} style={{ width: `${width}%` }} /> : null}
      </span>
      <span className="min-w-8 text-end tabular-nums">{formatInteger(value, localization)}</span>
    </button>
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
  const basis = (key) => coverageBasisText(t, coverage[key], localization);
  const totalGender = stats.genderCounts.male + stats.genderCounts.female + stats.genderCounts.unknown + stats.genderCounts.intersex;
  const maxBirthCentury = Math.max(0, ...stats.birthsByCentury.map(([_, v]) => v));
  const maxSurname = Math.max(0, ...stats.topSurnames.map(([_, v]) => v));
  const maxCountry = Math.max(0, ...stats.countriesByCount.map(([_, v]) => v));
  const openDrilldown = (title, criterion) => {
    if (!records) return;
    setDrilldown({ title, rows: statisticsDrilldown(records, criterion) });
  };
  // The ordinal ("21st" vs "21th") is baked into the number, not the message,
  // so translations never have to carry English ordinal grammar.
  const centuryLabel = (century) => t('statistics.centuryLabel', {
    century: formatCenturyOrdinal(century, localization),
  });

  const coverageFields = [
    {
      key: 'birthDate',
      label: t('statistics.coverageBirthDate'),
      missingLabel: t('statistics.noBirthDate'),
      criterion: { kind: 'noBirthDate' },
    },
    {
      key: 'deathDate',
      label: t('statistics.coverageDeathDate'),
      missingLabel: t('statistics.noDeathDate'),
      criterion: { kind: 'noDeathDate' },
    },
    {
      key: 'photo',
      label: t('statistics.coveragePhoto'),
      missingLabel: t('statistics.noPhoto'),
      criterion: { kind: 'noPhoto' },
    },
  ];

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
        <div className="grid grid-cols-1 wide:grid-cols-3 gap-4 mb-4">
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

          <Card title={t('statistics.coverage')}>
            {coverageFields.map((field) => (
              <CoverageRow
                key={field.key}
                label={field.label}
                coverage={coverage[field.key]}
                missingLabel={field.missingLabel}
                localization={localization}
                t={t}
                onClick={() => openDrilldown(field.missingLabel, field.criterion)}
              />
            ))}
          </Card>
        </div>

        <div className="grid grid-cols-1 wide:grid-cols-2 gap-4 mb-4">
          <Card title={t('statistics.genderSplit')} basis={basis('gender')} provisional={coverage.gender.provisional}>
            <HBar localization={localization} label={t('onboarding.genderMale')} value={stats.genderCounts.male} max={totalGender} onClick={() => openDrilldown(t('onboarding.genderMale'), { kind: 'gender', value: 'male' })} />
            <HBar localization={localization} label={t('onboarding.genderFemale')} value={stats.genderCounts.female} max={totalGender} onClick={() => openDrilldown(t('onboarding.genderFemale'), { kind: 'gender', value: 'female' })} />
            {stats.genderCounts.unknown > 0 && <HBar localization={localization} label={t('statistics.genderUnknown')} value={stats.genderCounts.unknown} max={totalGender} onClick={() => openDrilldown(t('statistics.genderUnknown'), { kind: 'gender', value: 'unknown' })} />}
            {stats.genderCounts.intersex > 0 && <HBar localization={localization} label={t('statistics.genderIntersex')} value={stats.genderCounts.intersex} max={totalGender} onClick={() => openDrilldown(t('statistics.genderIntersex'), { kind: 'gender', value: 'intersex' })} />}
          </Card>

          <Card title={t('statistics.birthsByCentury')} basis={basis('birthsByCentury')} provisional={coverage.birthsByCentury.provisional}>
            {stats.birthsByCentury.length === 0 ? (
              <div className="text-sm text-muted-foreground">{t('statistics.noBirthDates')}</div>
            ) : stats.birthsByCentury.map(([c, v]) => (
              <HBar localization={localization} key={c} label={centuryLabel(c)} value={v} max={maxBirthCentury} provisional={coverage.birthsByCentury.provisional} onClick={() => openDrilldown(centuryLabel(c), { kind: 'birthCentury', value: c })} />
            ))}
          </Card>
        </div>

        <div className="grid grid-cols-1 wide:grid-cols-2 gap-4">
          <Card title={t('statistics.topSurnames')} basis={basis('surnames')} provisional={coverage.surnames.provisional}>
            {stats.topSurnames.length === 0 ? (
              <div className="text-sm text-muted-foreground">{t('statistics.noSurnames')}</div>
            ) : stats.topSurnames.map(([name, n]) => (
              <HBar localization={localization} key={name} label={name} value={n} max={maxSurname} provisional={coverage.surnames.provisional} onClick={() => openDrilldown(name, { kind: 'surname', value: name })} />
            ))}
          </Card>

          <Card title={t('statistics.placesByCountry')} basis={basis('countries')} provisional={coverage.countries.provisional}>
            {stats.countriesByCount.length === 0 ? (
              <div className="text-sm text-muted-foreground">{t('statistics.noCountries')}</div>
            ) : stats.countriesByCount.slice(0, 12).map(([name, n]) => (
              <HBar localization={localization} key={name} label={name} value={n} max={maxCountry} provisional={coverage.countries.provisional} onClick={() => openDrilldown(name, { kind: 'placeCountry', value: name })} />
            ))}
          </Card>
        </div>
      </div>
      {drilldown && <StatisticsDrilldownSheet value={drilldown} onClose={() => setDrilldown(null)} />}
    </div>
  );
}
