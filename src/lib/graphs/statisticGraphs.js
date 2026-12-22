/**
 * A family statistic in words: the plain graph that spec.js draws, tables and
 * read-outs are made from. See spec.js for its shape.
 */
import { formatCenturyOrdinal, sampleCoverage } from '../genealogyMetrics.js';
import { formatDecimal, formatInteger, languageCode, localeWithExtensions } from '../i18n.js';
import { translate } from '../translate.js';

export const SEX_LABELS = {
  male: 'onboarding.genderMale',
  female: 'onboarding.genderFemale',
  intersex: 'statistics.genderIntersex',
  unknown: 'statistics.genderUnknown',
};
const FIELD_LABELS = {
  surname: 'statistics.coverageSurname',
  given: 'statistics.coverageGiven',
  birthDate: 'statistics.coverageBirthDate',
  deathDate: 'statistics.coverageDeathDate',
  parents: 'statistics.coverageParents',
  photo: 'statistics.coveragePhoto',
};
/** The denominator sentence, whole per unit: the noun inflects with the number. */
const BASIS = {
  people: ['statistics.basisPeople', 'statistics.basisPeopleAll'],
  places: ['statistics.basisPlaces', 'statistics.basisPlacesAll'],
  families: ['statistics.basisFamilies', 'statistics.basisFamiliesAll'],
  spouses: ['statistics.basisSpouses', 'statistics.basisSpousesAll'],
};
const CATEGORY_TITLES = { period: 'years', century: 'century', ages: 'age', children: 'children', month: 'month', name: 'name', sex: 'sex', field: 'field' };

/** A year: the reader's digits without a thousands mark. */
const formatYear = (year, localization) => new Intl.NumberFormat(localeWithExtensions(localization), { useGrouping: false }).format(year);

function monthLabel(month, localization, form) {
  // Some languages number their months; "Tháng 3" twelve times would not fit an axis.
  if (form !== 'long' && languageCode(localization.locale) === 'vi') return formatInteger(month, localization);
  return new Intl.DateTimeFormat(localization.locale, { month: form, timeZone: 'UTC' }).format(new Date(Date.UTC(2000, month - 1, 15)));
}

/** A category as { label, full, short }: on the axis, on its own, and where there is little room. */
function categoryText(category, t, localization) {
  const { type, value, from, to } = category;
  switch (type) {
    case 'period': return { label: formatYear(from, localization), full: `${formatYear(from, localization)}–${formatYear(to, localization)}` };
    case 'century': return { label: t('statistics.centuryLabel', { century: formatCenturyOrdinal(value, localization) }) };
    case 'ages': {
      const label = `${formatInteger(from, localization)}–${formatInteger(to, localization)}`;
      return { label, full: t('graphs.ages', { ages: label }) };
    }
    case 'children': return { label: formatInteger(value, localization), full: t('heritageTree.analytics.childrenCount', { count: value, formattedCount: formatInteger(value, localization) }) };
    case 'month': return { label: monthLabel(value, localization, 'short'), short: monthLabel(value, localization, 'narrow'), full: monthLabel(value, localization, 'long') };
    case 'sex': return { label: t(SEX_LABELS[value]) };
    case 'field': return { label: t(FIELD_LABELS[value]) };
    default: return { label: String(value) };
  }
}

const SERIES_LABELS = { ...SEX_LABELS, birth: 'graphs.births', marriage: 'graphs.marriages', death: 'graphs.deaths' };

/**
 * @param {object} model from familyStatistic()
 * @param {object} localization a resolved localization
 */
export function graphFromStatistic(model, localization) {
  const t = (key, params) => translate(key, params, { localization });
  const number = (value) => formatInteger(value, localization);
  const text = (category) => {
    const words = categoryText(category, t, localization);
    return { ...words, full: words.full || words.label };
  };
  const { id, unit, used, total, impossible, percent } = model;
  const coverage = sampleCoverage(used, total, unit);
  const basis = BASIS[unit] && total ? t(BASIS[unit][coverage.complete ? 1 : 0], { sample: number(used), total: number(total) }) : '';
  const more = [impossible && t('graphs.impossible', { count: number(impossible) }), NOTES[id] && t(NOTES[id])].filter(Boolean).join(' ');
  const unitTitle = { people: 'people', spouses: 'people', families: 'families', places: 'places', events: 'number' }[unit];
  const graph = {
    id,
    kind: model.kind,
    title: t(`statistics.chart.sections.${id}`),
    note: more ? [basis && `${basis}.`, more].filter(Boolean).join(' ') : basis,
    provisional: coverage.provisional,
    horizontal: Boolean(model.horizontal),
    stacked: Boolean(model.stacked),
    percent: Boolean(percent),
    // One sex alone still has to say which its colour is.
    legend: model.series.length > 1 || Boolean(SEX_LABELS[model.series[0].key]),
    categoryTitle: t(`graphs.titles.${CATEGORY_TITLES[model.categories[0].type]}`),
    valueTitle: percent ? t('graphs.titles.filled') : model.kind === 'box' ? t('graphs.titles.age') : t(`graphs.titles.${unitTitle}`),
    categories: model.categories.map(text),
    series: model.series.map((row) => {
      const words = row.label && text(row.label);
      return {
        label: words ? words.full : SEX_LABELS[row.key] || (SERIES_LABELS[row.key] && model.series.length > 1) ? t(SERIES_LABELS[row.key]) : percent ? t('graphs.titles.filled') : t(`graphs.titles.${unitTitle}`),
        color: row.color,
        colors: row.colors,
        values: row.values,
        ids: row.ids,
      };
    }),
  };
  if (model.categories[0].type === 'period' && model.kind === 'lines') graph.positions = model.categories.map(({ from }) => from);
  if (model.kind === 'histogram') {
    graph.bins = model.categories.map(({ from, to }) => ({ from, to: to + 1 }));
    if (model.median != null) graph.markers = [{ value: model.median, label: t('graphs.median', { value: formatDecimal(model.median, localization) }) }];
  }
  if (model.kind === 'box') {
    graph.boxes = model.boxes;
    graph.boxNotes = model.boxes.map(({ n }) => t('graphs.sample', { count: n, formatted: number(n) }));
    graph.boxTitles = ['min', 'q1', 'median', 'q3', 'max'].map((key) => t(`graphs.box.${key}`));
  }
  if (percent) {
    graph.max = 100;
    graph.details = model.series[0].ids.map((ids) => t('statistics.coverageCounts', { have: number(total - ids.length), total: number(total), missing: number(ids.length) }));
    graph.listTitles = graph.categories.map(({ full }) => t('statistics.coverageMissing', { label: full }));
  }
  return graph;
}

const NOTES = {
  eventsOverTime: 'graphs.notes.eventsOverTime',
  lifespanByCentury: 'graphs.notes.lifespanByCentury',
  namesOverTime: 'graphs.notes.namesOverTime',
};

/** What a list of the records behind one mark is called. */
export function listTitle(graph, series, index) {
  if (graph.listTitles) return graph.listTitles[index];
  const category = graph.categories[index].full;
  return graph.series.length > 1 ? `${graph.kind === 'matrix' ? graph.series[series].label : category} · ${graph.kind === 'matrix' ? category : graph.series[series].label}` : category;
}
