/**
 * From a plain graph to what graph-kit draws, and to a table.
 *
 * A plain graph is data and finished words, nothing about size or colour
 * scheme:
 *
 *   kind        bars | lines | histogram | box | matrix | ring | segments
 *   title, note
 *   categories  [{ label, full, short? }]   positions on the axis
 *   series      [{ label, values, color?, colors? }]   colour roles (theme.js) or #rrggbb
 *   categoryTitle, valueTitle
 *   subtitle    drawn under the title in a picture
 *   horizontal, stacked, percent, provisional
 *   max         where the value axis ends
 *   legend      name the series under the graph, by default when there are several
 *   valueLabels write the numbers beside the marks, or not. By default where they fit
 *   positions   years for a `lines` graph over time
 *   bins, markers (histogram)   boxes, boxNotes, boxTitles (box)
 *   details     one more line per category for the read-out
 *
 * A matrix has one series per row. A ring and a segmented bar have one series.
 */
import { formatDecimal, formatInteger, localeWithExtensions } from '../i18n.js';
import { colorOf } from './theme.js';

/** graph-kit refuses longer labels and control characters. */
const clean = (value, most = 200) => {
  // eslint-disable-next-line no-control-regex
  const text = String(value ?? '').replace(/[\u0000-\u001f\ud800-\udfff\ufffe\uffff]/gu, ' ');
  return text.length > most ? `${text.slice(0, most - 1)}…` : text;
};

/**
 * @param {object} graph a plain graph
 * @param {object} options
 * @param {object} options.theme one of GRAPH_THEMES, or one like it
 * @param {object} options.localization a resolved localization
 * @param {number} options.width
 * @param {number} [options.height] of a graph with a vertical value axis
 * @param {number} [options.rowHeight] of a bar, a box or a matrix row
 * @param {boolean} [options.heading] draw the title and note into the picture
 * @param {'bars'|'lines'} [options.shape] draw bars as a line, or a line as bars
 */
export function graphSpec(graph, { theme, localization, width, height = 280, rowHeight = 32, textSize = 13, heading = false, shape, transparent = false }) {
  const narrow = width < 480;
  const words = (category) => clean((narrow && category.short) || category.label);
  const color = (value) => colorOf(theme, graph.provisional && value === 'accent' ? 'quiet' : value);
  const size = { width: Math.round(Math.max(240, Math.min(2400, width))), height: Math.round(height) };
  const base = {
    version: 1,
    style: {
      direction: localization.direction,
      locale: localeWithExtensions(localization),
      background: transparent ? 'none' : theme.background,
      surface: theme.background,
      ink: theme.ink,
      muted: theme.muted,
      grid: theme.grid,
      font: theme.font,
      ramp: theme.ramp,
      textSize,
      rowHeight,
    },
    ...(heading && graph.note ? { source: clean(graph.note, 480) } : {}),
  };
  const options = { ...size, title: heading ? clean(graph.title) : '', description: clean(heading ? graph.subtitle : graph.title) };
  const [first] = graph.series;
  const unit = clean(graph.valueTitle);

  if (graph.kind === 'ring' || graph.kind === 'segments') {
    return {
      ...base, kind: 'parts', options, unit,
      view: graph.kind === 'ring' ? 'ring' : 'bar',
      legend: narrow ? 'bottom' : 'right',
      parts: graph.categories.map((category, index) => ({ label: words(category), value: first.values[index], color: color(first.colors?.[index]) })),
    };
  }
  if (graph.kind === 'matrix') {
    return {
      ...base, kind: 'matrix', options, unit: '',
      rows: graph.series.map((row) => clean(row.label)),
      columns: graph.categories.map(words),
      cells: graph.series.map((row) => row.values),
    };
  }
  if (graph.kind === 'box') {
    return {
      ...base, kind: 'box', options, unit,
      boxes: graph.categories.map((category, index) => ({ label: words(category), summary: graph.boxes[index], note: width < 300 ? formatInteger(graph.boxes[index].n, localization) : graph.boxNotes?.[index], color: color(first.color) })),
    };
  }
  if (graph.kind === 'histogram' && shape !== 'lines') {
    return {
      ...base, kind: 'histogram', options, unit, xLabel: clean(graph.categoryTitle), below: 0, above: 0, missing: 0,
      bins: graph.bins.map((bin, index) => ({ ...bin, count: first.values[index], color: color(first.color) })),
      markers: graph.markers,
    };
  }

  const lines = shape ? shape === 'lines' : graph.kind === 'lines';
  const horizontal = graph.horizontal && !lines;
  // Without a single position a line has nothing to join.
  const overTime = lines && graph.positions?.length > 1;
  const count = graph.categories.length;
  return {
    ...base,
    kind: 'xy',
    options: {
      ...options,
      view: lines ? 'line' : 'bar',
      legend: graph.legend ?? graph.series.length > 1 ? 'bottom' : 'none',
      yMin: 0,
      ...(horizontal ? { horizontal: true } : { yLabel: unit, xLabel: clean(graph.categoryTitle) }),
      ...(graph.stacked && !lines ? { stacked: true } : {}),
      ...(graph.valueLabels ?? (horizontal || (!lines && graph.series.length === 1)) ? { dataLabels: true } : {}),
      ...(graph.percent ? { yFormat: 'percent' } : {}),
      ...(graph.max ? { yMax: graph.max } : {}),
      ...(overTime ? {} : { categories: uniqueLabels(graph.categories.map(words)) }),
    },
    series: graph.series.map((row) => ({
      name: clean(row.label),
      color: color(row.color),
      points: Array.from({ length: count }, (_, index) => [overTime ? graph.positions[index] : index, row.values[index]]),
      ...(row.colors && !lines ? { colors: row.colors.map(color) } : {}),
    })),
  };
}

/** Two places can share a name. A mark that takes no room keeps their labels apart. */
function uniqueLabels(labels) {
  const seen = new Set();
  return labels.map((label) => {
    let own = label.trim() || '—';
    while (seen.has(own)) own += '\u200b';
    seen.add(own);
    return own;
  });
}

const share = (value, total) => (total ? (value / total) * 100 : 0);

function formats(localization) {
  const [whole, percent] = [0, 1].map((digits) => new Intl.NumberFormat(localeWithExtensions(localization), { style: 'percent', maximumFractionDigits: digits }));
  const tiny = new Intl.NumberFormat(localeWithExtensions(localization), { style: 'percent', maximumSignificantDigits: 1 });
  return {
    number: (value) => formatInteger(value, localization),
    decimal: (value) => formatDecimal(value, localization),
    percent: (value) => (value > 0 && value < 1 ? tiny : percent).format(value / 100),
    share: (value) => (value > 0 && value < 1 ? tiny : whole).format(value / 100),
  };
}

const isWhole = (graph) => graph.kind === 'ring' || graph.kind === 'segments';

/** What to say about one mark: `{ heading, rows: [{ label, value, color, active }], detail }`. */
export function graphReadout(graph, series, index, { theme, localization }) {
  const format = formats(localization);
  const category = graph.categories[index];
  const color = (row) => colorOf(theme, graph.provisional && row.color === 'accent' ? 'quiet' : row.colors?.[index] || row.color);
  const detail = graph.details?.[index];
  if (graph.kind === 'box') {
    const box = graph.boxes[index];
    return {
      heading: category.full,
      detail: graph.boxNotes?.[index],
      rows: ['max', 'q3', 'median', 'q1', 'min'].map((key) => ({ label: graph.boxTitles[['min', 'q1', 'median', 'q3', 'max'].indexOf(key)], value: format.decimal(box[key]) })),
    };
  }
  if (graph.kind === 'matrix') {
    return { heading: `${graph.series[series].label} · ${category.full}`, detail, rows: [{ label: graph.valueTitle, value: format.number(graph.series[series].values[index]) }] };
  }
  if (isWhole(graph)) {
    const [row] = graph.series;
    return { heading: category.full, detail, rows: [{ label: '', value: format.share(share(row.values[index], row.values.reduce((a, b) => a + b, 0))), color: color(row) }] };
  }
  return {
    heading: category.full,
    detail,
    rows: graph.series.map((row, at) => ({
      label: row.label,
      value: (graph.percent ? format.percent : format.number)(row.values[index]),
      color: color(row),
      active: graph.series.length > 1 && at === series,
    })),
  };
}

/** The whole graph as a table. `rows` holds numbers, `text` the same cells as they are read. */
export function graphTable(graph, localization) {
  const format = formats(localization);
  const read = graph.percent ? format.percent : format.number;
  let columns = [graph.categoryTitle, ...graph.series.map((row) => row.label)];
  let rows = graph.categories.map((category, index) => [category.full, ...graph.series.map((row) => row.values[index])]);
  let text = rows.map(([label, ...values]) => [label, ...values.map(read)]);
  if (isWhole(graph)) {
    const total = graph.series[0].values.reduce((a, b) => a + b, 0);
    rows = rows.map(([label, value]) => [label, Math.round(share(value, total) * 100) / 100]);
    text = rows.map(([label, value]) => [label, format.share(value)]);
    columns = [graph.categoryTitle, graph.valueTitle];
  } else if (graph.kind === 'box') {
    const keys = ['min', 'q1', 'median', 'q3', 'max'];
    columns = [graph.categoryTitle, ...graph.boxTitles, graph.series[0].label];
    rows = graph.categories.map((category, index) => [category.full, ...keys.map((key) => graph.boxes[index][key]), graph.boxes[index].n]);
    text = rows.map(([label, ...values]) => [label, ...values.map(format.decimal)]);
  } else if (graph.kind === 'matrix') {
    columns = ['', ...graph.categories.map((category) => category.full)];
    rows = graph.series.map((row) => [row.label, ...row.values]);
    text = rows.map(([label, ...values]) => [label, ...values.map(read)]);
  } else if (graph.percent) {
    rows = rows.map(([label, ...values]) => [label, ...values.map((value) => Math.round(value * 10) / 10)]);
  }
  return { columns, rows, text };
}

/** CSV for spreadsheets. A text cell that looks like a formula is quoted so that it stays text. */
export function graphCsv(graph, localization) {
  const { columns, rows } = graphTable(graph, localization);
  const cell = (value) => {
    const text = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? `'${value}` : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `${[columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
