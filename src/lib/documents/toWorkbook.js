/** Tables as an Excel workbook: one sheet per table, or one sheet for a list of records. */
import { writeWorkbook } from 'document-kit/xlsx';

const SHEET_NAME_LIMIT = 31;

/** Every table of a report on a sheet of its own, named after the heading above it. */
export function reportToWorkbook(report, { localization, emptyName = 'Report' } = {}) {
  const sheets = [];
  const names = new Set();
  let title = report.title || '';
  for (const entry of report.blocks || []) {
    if (entry.kind === 'title') title = entry.text;
    if (entry.kind !== 'table') continue;
    sheets.push(tableSheet(sheetName(title || emptyName, names), entry.columns, entry.rows, localization));
  }
  if (!sheets.length) {
    // A written report still opens in Excel: one line of text per row.
    const lines = (report.blocks || []).flatMap((entry) => (entry.kind === 'list' ? entry.items : [entry.text || entry.caption])).filter(Boolean);
    sheets.push({ name: sheetName(report.title || emptyName, names), columns: [{ width: 100 }], rows: lines.map((line) => [String(line)]), view: view(localization) });
  }
  return workbookBytes(sheets, report.title);
}

export function rowsToWorkbook({ title, columns, rows, localization }) {
  return workbookBytes([tableSheet(sheetName(title || 'Sheet', new Set()), columns, rows, localization)], title);
}

function workbookBytes(sheets, title) {
  const { bytes, losses } = writeWorkbook({
    properties: { title: String(title || '') },
    styles: {
      header: { font: { bold: true }, fill: 'E9EFEA', border: { bottom: 'thin' }, alignment: { vertical: 'top', wrapText: true } },
      cell: { alignment: { vertical: 'top', wrapText: true } },
    },
    sheets,
  });
  if (losses.length) console.warn('Parts of the workbook were left out', losses);
  return bytes;
}

function tableSheet(name, columns, rows, localization) {
  return {
    name,
    columns: columns.map((column, index) => ({ width: columnWidth(column, rows, index) })),
    rows: [
      columns.map((column) => ({ value: String(column), style: 'header' })),
      ...rows.map((cells) => columns.map((_, index) => ({ value: cellValue(cells[index]), style: 'cell' }))),
    ],
    freeze: 'A2',
    view: view(localization),
  };
}

const view = (localization) => ({ rightToLeft: localization?.direction === 'rtl' });

/** A plain number stays a number, so Excel can sort and add it. An id or phone number with leading zeros does not. */
export function cellValue(value) {
  if (value === null || value === undefined || value === '-') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value);
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text)) return Number(text);
  // Longer than Excel allows in one cell.
  return text.slice(0, 32767);
}

function columnWidth(column, rows, index) {
  let longest = String(column).length;
  for (const cells of rows.slice(0, 500)) longest = Math.max(longest, String(cells[index] ?? '').length);
  return Math.max(8, Math.min(48, longest + 2));
}

/** Excel refuses some characters, more than 31 letters, and two sheets of one name. */
function sheetName(title, taken) {
  const base = String(title).replace(/[\\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet';
  let name = base.slice(0, SHEET_NAME_LIMIT).trim();
  for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) {
    const suffix = ` (${copy})`;
    name = base.slice(0, SHEET_NAME_LIMIT - suffix.length).trim() + suffix;
  }
  taken.add(name.toLowerCase());
  return name;
}
