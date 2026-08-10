/**
 * Statistics — aggregate counts + simple bar charts derived from the imported tree.
 *
 * Two kinds of number share this page and they are not equally trustworthy.
 * "Total persons" is a census: it counts every record and cannot be wrong.
 * "Average lifespan" is derived from whichever records happen to carry both a
 * birth and a death date, which on a typical imported tree is a handful. Set in
 * the same type, the second borrows the authority of the first, and a page that
 * says "Average lifespan 64 yrs" over six records while 755 people have no
 * dates at all reads as broken rather than as sparse.
 *
 * So: exact counts stay plain and confident; every derived figure carries its
 * own denominator as part of its label; and a figure computed from too little
 * of the tree is rendered as provisional — quieter value, grey bars, an
 * explicit badge — without ever hiding the number, which a genealogist with a
 * sparse tree still wants to see.
 */
import React, { useEffect, useState } from 'react';
import { computeStatistics, statisticsDrilldown } from '../lib/statistics.js';
import {
  MIN_REPRESENTATIVE_SAMPLE,
  MIN_REPRESENTATIVE_SHARE,
  formatCenturyOrdinal,
  loadGenealogyMetricRecords,
} from '../lib/genealogyMetrics.js';
import { formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { humanizeType } from '../utils/humanizeType.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { StatisticsDrilldownSheet } from '../components/charts/StatisticsDrilldownSheet.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';

/**
 * The denominator sentence, per unit of population. Written as whole sentences
 * rather than a shared "{sample} of {total} {noun}" template because the noun
 * inflects with the number in several of the languages this app ships.
 */
const BASIS_MESSAGES = {
  people: {
    partial: ['statistics.basisPeople', 'Based on {sample} of {total} people'],
    all: ['statistics.basisPeopleAll', 'Based on all {total} people'],
  },
  places: {
    partial: ['statistics.basisPlaces', 'Based on {sample} of {total} places'],
    all: ['statistics.basisPlacesAll', 'Based on all {total} places'],
  },
};

/**
 * Turn a `sampleCoverage` record into the line printed under a figure, e.g.
 * "Based on 6 of 836 people — fewer than 30 records contributed". Returns ''
 * for an empty population so an empty tree does not render "all 0 people".
 */
function coverageBasisText(t, coverage, localization) {
  if (!coverage || !coverage.population) return '';
  const num = (value) => formatInteger(value, localization);
  const messages = BASIS_MESSAGES[coverage.unit] || BASIS_MESSAGES.people;
  const [key, defaultValue] = coverage.complete ? messages.all : messages.partial;
  const basis = t(key, { sample: num(coverage.sample), total: num(coverage.population), defaultValue });
  if (!coverage.provisional) return basis;
  const reason = coverage.reason === 'smallSample'
    ? t('statistics.provisionalReasonSample', {
        min: num(MIN_REPRESENTATIVE_SAMPLE),
        defaultValue: 'fewer than {min} records contributed',
      })
    : t('statistics.provisionalReasonShare', {
        min: num(Math.round(MIN_REPRESENTATIVE_SHARE * 100)),
        defaultValue: 'under {min}% of the tree contributed',
      });
  return t('statistics.basisWithReason', { basis, reason, defaultValue: '{basis} — {reason}' });
}

/**
 * The badge is deliberately a caution and not an error: the figure beside it is
 * arithmetically exact, it just describes a slice too small or too skewed to
 * stand for the tree. The tooltip says exactly that, so "provisional" is never
 * read as "wrong".
 */
function ProvisionalBadge() {
  const { t } = useTranslation();
  return (
    <StatusBadge
      tone="warning"
      className="min-w-0"
      title={t('statistics.provisionalTitle', {
        defaultValue: 'This figure is exact for the records it covers, but too few of them contributed for it to describe the whole tree.',
      })}
    >
      {t('statistics.provisional', { defaultValue: 'Provisional' })}
    </StatusBadge>
  );
}

function Card({ title, basis, provisional, children }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
          {provisional && <ProvisionalBadge />}
        </div>
        {basis && <div className="mt-1 text-2xs text-muted-foreground">{basis}</div>}
      </div>
      {children}
    </div>
  );
}

/**
 * A single figure. `basis` is the denominator line; `provisional` also drops
 * the value from `font-semibold text-foreground` to `font-medium
 * text-muted-foreground`, so an exact count and a six-record estimate are
 * visibly different weights of claim even before the badge is read.
 */
function StatLine({ label, value, hint, basis, provisional, onClick, title }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={title}
      className="block w-full border-b border-border/40 py-1.5 text-start last:border-b-0 enabled:hover:bg-accent"
    >
      <span className="flex items-baseline gap-3">
        <span className="flex-1 text-sm text-muted-foreground">{label}</span>
        <span className={cn(
          'text-base tabular-nums',
          provisional ? 'font-medium text-muted-foreground' : 'font-semibold text-foreground',
        )}>{value}</span>
      </span>
      {(basis || provisional) && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {provisional && <ProvisionalBadge />}
          {basis && <span className="text-2xs text-muted-foreground">{basis}</span>}
        </span>
      )}
      {hint && <span className="mt-0.5 block text-2xs text-muted-foreground">{hint}</span>}
    </Tag>
  );
}

/**
 * One field's coverage: how many records carry it, out of how many, and how
 * many still do not. The row opens the records that are still missing the
 * field — that list is the genealogist's worklist and is what this card has
 * always linked to — so the accessible name names the missing set explicitly
 * rather than leaving the click ambiguous.
 */
function CoverageRow({ label, coverage, missingLabel, onClick, localization, t }) {
  const num = (value) => formatInteger(value, localization);
  const openLabel = t('statistics.coverageOpenMissing', {
    label: missingLabel,
    count: num(coverage.missing),
    defaultValue: '{label} — show {count} records',
  });
  return (
    <button
      type="button"
      onClick={onClick}
      title={openLabel}
      aria-label={openLabel}
      className="block w-full border-b border-border/40 py-1.5 text-start last:border-b-0 hover:bg-accent"
    >
      <span className="flex items-baseline gap-3">
        <span className="flex-1 text-sm text-muted-foreground">{label}</span>
        <span className="text-base font-semibold text-foreground tabular-nums">
          {t('statistics.coverageValue', {
            have: num(coverage.sample),
            total: num(coverage.population),
            defaultValue: '{have} / {total}',
          })}
        </span>
      </span>
      <span className="mt-1 flex items-center gap-2">
        <span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-secondary">
          <span className="block h-full bg-primary" style={{ width: `${coverage.percent}%` }} />
        </span>
        <span className="text-2xs text-muted-foreground tabular-nums">
          {t('statistics.coverageDetail', {
            percent: num(Math.round(coverage.percent)),
            missing: num(coverage.missing),
            defaultValue: '{percent}% · {missing} missing',
          })}
        </span>
      </span>
    </button>
  );
}

function HBar({ value, max, label, provisional, onClick }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="flex w-full items-center gap-3 py-1 text-start enabled:hover:bg-accent">
      <span className="text-xs text-muted-foreground w-24 flex-shrink-0 truncate" title={label}>{label}</span>
      <div className="flex-1 h-3 rounded-sm bg-secondary overflow-hidden">
        {/* A provisional series is drawn in grey, not the brand blue: the shape
            is still readable at full scale (hiding it would be worse than the
            old page) but it no longer looks like a finding. */}
        <div className={cn('h-full transition-[width]', provisional ? 'bg-muted-foreground' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-end text-xs tabular-nums text-foreground">{value}</span>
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

  if (!stats) return <div className="p-10 text-muted-foreground">{t('statistics.computing')}</div>;

  const num = (value) => formatInteger(value, localization);
  const coverage = stats.coverage;
  const basis = (key) => coverageBasisText(t, coverage[key], localization);
  const totalGender = stats.genderCounts.male + stats.genderCounts.female + stats.genderCounts.unknown + stats.genderCounts.intersex;
  const maxBirthCentury = Math.max(0, ...stats.birthsByCentury.map(([_, v]) => v));
  const maxSurname = Math.max(0, ...stats.topSurnames.map(([_, v]) => v));
  const maxCountry = Math.max(0, ...stats.countriesByCount.map(([_, v]) => v));
  // Only the figures this page actually renders: the caveat below promises a
  // badge further down, so it must not fire for a metric that lives elsewhere.
  const anyProvisional = ['probablyLiving', 'lifespan', 'gender', 'birthsByCentury', 'surnames', 'countries']
    .some((key) => coverage[key].provisional);
  const openDrilldown = (title, criterion) => {
    if (!records) return;
    setDrilldown({ title, rows: statisticsDrilldown(records, criterion) });
  };
  // The ordinal ("21st" vs "21th") is baked into the number, not the message,
  // so translations never have to carry English ordinal grammar.
  const centuryLabel = (century) => t('statistics.centuryLabel', {
    century: formatCenturyOrdinal(century, localization),
    defaultValue: '{century} c.',
  });

  const coverageFields = [
    {
      key: 'birthDate',
      label: t('statistics.coverageBirthDate', { defaultValue: 'Birth date' }),
      missingLabel: t('statistics.noBirthDate'),
      criterion: { kind: 'noBirthDate' },
    },
    {
      key: 'deathDate',
      label: t('statistics.coverageDeathDate', { defaultValue: 'Death date' }),
      missingLabel: t('statistics.noDeathDate'),
      criterion: { kind: 'noDeathDate' },
    },
    {
      key: 'photo',
      label: t('statistics.coveragePhoto', { defaultValue: 'Photo' }),
      missingLabel: t('statistics.noPhoto'),
      criterion: { kind: 'noPhoto' },
    },
  ];

  return (
    <div className="h-full overflow-auto bg-background">
      <div className="max-w-6xl mx-auto p-5">
        <h2 className="text-xl font-bold mb-1">{t('statistics.title')}</h2>
        <p className="text-sm text-muted-foreground mb-3">{t('statistics.subtitle')}</p>

        {/* Stated once, before any derived figure, so the rest of the page is
            read in the light of it rather than being second-guessed after. */}
        {stats.persons > 0 && (
          <div className="mb-5 rounded-lg border border-border bg-muted/40 px-4 py-3">
            <p className="text-sm text-foreground">
              {t('statistics.coverageSummary', {
                birth: num(coverage.birthDate.sample),
                death: num(coverage.deathDate.sample),
                total: num(stats.persons),
                defaultValue: '{birth} of {total} people have a birth date and {death} have a death date.',
              })}
            </p>
            {anyProvisional && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t('statistics.coverageCaveat', {
                  defaultValue: 'Anything below that depends on dates is derived from those records alone. Figures marked provisional are exact for the records they cover but describe too little of the tree to stand for it.',
                })}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 wide:grid-cols-3 gap-4 mb-5">
          {/* Exact counts. No denominator, no hedging — every record is counted. */}
          <Card title={t('statistics.records')}>
            {Object.entries(stats.counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([type, n]) => (
              <StatLine key={type} label={t(`recordTypes.${type}`, { defaultValue: humanizeType(type) })} value={num(n)} onClick={() => openDrilldown(t(`recordTypes.${type}`, { defaultValue: humanizeType(type) }), { kind: 'count', recordType: type })} />
            ))}
          </Card>

          <Card title={t('statistics.people')}>
            <StatLine label={t('statistics.totalPersons')} value={num(stats.persons)} onClick={() => openDrilldown(t('statistics.totalPersons'), { kind: 'allPersons' })} />
            {/* Inferred, and only inferrable for someone with a birth year — an
                undated person is neither counted nor ruled out — so this needs
                its denominator as much as the average below it does. */}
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

          {/* Was "Missing data", which had quietly become the page's only
              coverage report while reading as a list of complaints. It is the
              coverage report now: the same rows, stated as what is known out of
              what could be known, still linking to the records that lack the
              field. "With death date" used to sit in the People card as well;
              it is the death-date row here and does not need saying twice. */}
          <Card title={t('statistics.coverage', { defaultValue: 'Coverage' })}>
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

        <div className="grid grid-cols-1 wide:grid-cols-2 gap-4 mb-5">
          <Card title={t('statistics.genderSplit')} basis={basis('gender')} provisional={coverage.gender.provisional}>
            <HBar label={t('onboarding.genderMale')} value={stats.genderCounts.male} max={totalGender} onClick={() => openDrilldown(t('onboarding.genderMale'), { kind: 'gender', value: 'male' })} />
            <HBar label={t('onboarding.genderFemale')} value={stats.genderCounts.female} max={totalGender} onClick={() => openDrilldown(t('onboarding.genderFemale'), { kind: 'gender', value: 'female' })} />
            {stats.genderCounts.unknown > 0 && <HBar label={t('statistics.genderUnknown')} value={stats.genderCounts.unknown} max={totalGender} onClick={() => openDrilldown(t('statistics.genderUnknown'), { kind: 'gender', value: 'unknown' })} />}
            {stats.genderCounts.intersex > 0 && <HBar label={t('statistics.genderIntersex')} value={stats.genderCounts.intersex} max={totalGender} onClick={() => openDrilldown(t('statistics.genderIntersex'), { kind: 'gender', value: 'intersex' })} />}
          </Card>

          <Card title={t('statistics.birthsByCentury')} basis={basis('birthsByCentury')} provisional={coverage.birthsByCentury.provisional}>
            {stats.birthsByCentury.length === 0 ? (
              <div className="text-sm text-muted-foreground italic">{t('statistics.noBirthDates')}</div>
            ) : stats.birthsByCentury.map(([c, v]) => (
              <HBar key={c} label={centuryLabel(c)} value={v} max={maxBirthCentury} provisional={coverage.birthsByCentury.provisional} onClick={() => openDrilldown(centuryLabel(c), { kind: 'birthCentury', value: c })} />
            ))}
          </Card>
        </div>

        <div className="grid grid-cols-1 wide:grid-cols-2 gap-4">
          <Card title={t('statistics.topSurnames')} basis={basis('surnames')} provisional={coverage.surnames.provisional}>
            {stats.topSurnames.length === 0 ? (
              <div className="text-sm text-muted-foreground italic">{t('statistics.noSurnames')}</div>
            ) : stats.topSurnames.map(([name, n]) => (
              <HBar key={name} label={name} value={n} max={maxSurname} provisional={coverage.surnames.provisional} onClick={() => openDrilldown(name, { kind: 'surname', value: name })} />
            ))}
          </Card>

          <Card title={t('statistics.placesByCountry')} basis={basis('countries')} provisional={coverage.countries.provisional}>
            {stats.countriesByCount.length === 0 ? (
              <div className="text-sm text-muted-foreground italic">{t('statistics.noCountries')}</div>
            ) : stats.countriesByCount.slice(0, 12).map(([name, n]) => (
              <HBar key={name} label={name} value={n} max={maxCountry} provisional={coverage.countries.provisional} onClick={() => openDrilldown(name, { kind: 'placeCountry', value: name })} />
            ))}
          </Card>
        </div>
      </div>
      {drilldown && <StatisticsDrilldownSheet value={drilldown} onClose={() => setDrilldown(null)} />}
    </div>
  );
}
