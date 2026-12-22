import { getActiveExportDefaults } from './appPreferences.js';
import { getCurrentLocalization } from './i18n.js';
import { renderCSV } from './reports/renderers/csv.js';
import { fileNameFrom, saveFile } from './saveFile.js';

/** Without it Excel reads Arabic and Vietnamese in a CSV file as the wrong letters. */
export const CSV_MARK = '\ufeff';

const SEPARATORS = { comma: ',', semicolon: ';', tab: '\t' };

function resolveSeparator(separator) {
  const raw = separator || getActiveExportDefaults().csvSeparator || ',';
  return SEPARATORS[raw] || raw;
}

function valueFor(row, column) {
  if (column.exportValue) return column.exportValue(row);
  if (column.sortValue) return column.sortValue(row);
  if (column.key) return row[column.key];
  return '';
}

function downloadText(filename, text, mime) {
  return saveFile(new Blob([text], { type: mime }), filename);
}

/** The list as an Excel workbook: numbers stay numbers, and an Arabic sheet reads right to left. */
export async function downloadRowsAsWorkbook(filenameBase, rows, columns, { title } = {}) {
  const exportable = columns.filter((column) => column.export !== false);
  const [{ rowsToWorkbook }, { DOCUMENT_TYPES }] = await Promise.all([import('./documents/toWorkbook.js'), import('./documents/index.js')]);
  const bytes = rowsToWorkbook({
    title: title || filenameBase,
    columns: exportable.map((column) => column.label || column.key),
    rows: rows.map((row) => exportable.map((column) => valueFor(row, column))),
    localization: getCurrentLocalization(),
  });
  return saveFile(new Blob([bytes], { type: DOCUMENT_TYPES.xlsx }), `${fileNameFrom(filenameBase, 'list')}.xlsx`);
}

export function downloadRowsAsCsv(filenameBase, rows, columns, { separator } = {}) {
  const sep = resolveSeparator(separator);
  const isTab = sep === '\t';
  downloadText(`${filenameBase}.${isTab ? 'tsv' : 'csv'}`, `${CSV_MARK}${rowsToCsv(rows, columns, { separator: sep })}`, isTab ? 'text/tab-separated-values' : 'text/csv');
}

/** Build entity-list CSV through the same AST renderer used by reports. */
export function rowsToCsv(rows, columns, { separator } = {}) {
  const exportable = columns.filter((column) => column.export !== false);
  return renderCSV({
    blocks: [{
      kind: 'table',
      columns: exportable.map((column) => column.label || column.key),
      rows: rows.map((row) => exportable.map((column) => valueFor(row, column))),
    }],
  }, { delimiter: resolveSeparator(separator), includeHeader: true });
}

export function downloadRowsAsJson(filenameBase, rows, columns) {
  const exportable = columns.filter((column) => column.export !== false);
  const data = rows.map((row) => Object.fromEntries(
    exportable.map((column) => [column.label || column.key, valueFor(row, column)])
  ));
  downloadText(`${filenameBase}.json`, JSON.stringify(data, null, 2), 'application/json');
}
