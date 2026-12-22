/**
 * Saving a report or book: the formats on offer and the file each one gives.
 * Everything with a look of its own is written by document-kit
 * (lib/documents); plain text and CSV are only words.
 */
import { fileNameFrom, saveFile } from '../saveFile.js';
import { CSV_MARK } from '../listExport.js';
import { renderCSV } from './renderers/csv.js';
import { renderText } from './renderers/text.js';

/**
 * Every format, in the order the pages offer them. Their names and hints are
 * `books.formats.<id>.*`.
 */
export const EXPORT_FORMATS = [
  { id: 'pdf', ext: 'pdf' },
  { id: 'docx', ext: 'docx' },
  { id: 'html', ext: 'html' },
  { id: 'xlsx', ext: 'xlsx' },
  { id: 'text', ext: 'txt' },
  { id: 'csv', ext: 'csv' },
];

/** The choices for ExportSheet. `extra` ids are the ones only one page has. */
export function exportFormatChoices(t, extra = []) {
  return [...EXPORT_FORMATS.map((format) => format.id), ...extra]
    .map((id) => ({ id, label: t(`books.formats.${id}.label`), hint: t(`books.formats.${id}.hint`) }));
}

export async function downloadReport(format, report, { theme, filenameBase, author, csvOptions } = {}) {
  const fmt = EXPORT_FORMATS.find((f) => f.id === format);
  if (!fmt) throw new Error('Unknown format ' + format);
  const filename = `${fileNameFrom(filenameBase || report.title, 'report')}.${fmt.ext}`;

  if (format === 'text') return saveFile(new Blob([renderText(report)], { type: 'text/plain' }), filename);
  if (format === 'csv') return saveFile(new Blob([CSV_MARK, renderCSV(report, csvOptions)], { type: 'text/csv;charset=utf-8' }), filename);

  // The credit line travels on the report, where every writer finds it.
  const credited = author ? { ...report, author } : report;
  const { UndrawableTextError, writeReport } = await import('../documents/index.js');
  try {
    return await saveFile(await writeReport(format, credited, { theme }), filename);
  } catch (error) {
    if (!(error instanceof UndrawableTextError)) throw error;
    // Chinese, Hebrew, emoji: the browser has letters for them, so it prints the page itself.
    return printPage(error.html);
  }
}

function printPage(html) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;inset:0;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow.onafterprint = () => frame.remove();
    frame.contentWindow.focus();
    frame.contentWindow.print();
  };
  document.body.append(frame);
}
