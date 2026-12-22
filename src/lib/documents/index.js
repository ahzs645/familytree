/**
 * Every document the app writes: Word, PDF, web page and Excel, all by
 * document-kit (vendor/document-kit, docs/kits.md). Import this module
 * lazily; each format loads its own writer when it is first used.
 */
import { getCurrentLocalization } from '../i18n.js';

export const DOCUMENT_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html',
};

/** Thrown for a PDF when the document holds letters none of our typefaces has. Carries the web page to print instead. */
export class UndrawableTextError extends Error {
  constructor(html) {
    super('The document has letters the PDF typefaces do not include.');
    this.name = 'UndrawableTextError';
    this.html = html;
  }
}

/**
 * Write a report or book in one format.
 *
 * @param {'pdf'|'docx'|'xlsx'|'html'} format
 * @param {object} report the localized report AST
 * @param {{ theme?: object, localization?: object }} options
 * @returns {Promise<Blob>}
 */
export async function writeReport(format, report, { theme, localization: requested } = {}) {
  const localization = requested || report.localization || getCurrentLocalization();
  if (format === 'xlsx') {
    const { reportToWorkbook } = await import('./toWorkbook.js');
    return fileOf(format, reportToWorkbook(report, { localization }));
  }

  const [{ reportToDocument }, { documentLook }, pictureTools] = await Promise.all([
    import('./fromReport.js'), import('./look.js'), import('./pictures.js'),
  ]);
  const look = documentLook(theme, report.pageStyle);
  const [pictures, paper, coverPaper, watermark] = await Promise.all([
    pictureTools.loadReportPictures(report),
    pictureTools.paperPicture(look.paper),
    pictureTools.paperPicture(look.cover?.paper),
    pictureTools.watermarkPicture(report.pageStyle?.watermarkText, {
      opacity: Number(report.pageStyle?.watermarkOpacity) || 0.12, ink: look.ink, rtl: localization.direction === 'rtl',
    }),
  ]);
  const model = reportToDocument(report, { theme, localization, pictures, paper, coverPaper, watermark });
  return writeModel(format, model, { lang: localization.locale });
}

/** Write any document-kit document. */
export async function writeModel(format, model, { lang = 'en' } = {}) {
  const asPage = async (fonts) => {
    const { writeHtml } = await import('document-kit/html');
    return writeHtml(model, { lang, responsive: true, desk: 'e9ebee', ...(fonts ? { fonts } : {}) });
  };
  const { loadDocumentFonts } = await import('./fonts.js');
  const all = await loadDocumentFonts();
  const main = all.filter((font) => font.family === model.theme?.body?.font);
  if (format === 'html') return fileOf(format, await asPage(main));

  const { writeDocx } = await import('document-kit/docx');
  const docx = await writeDocx(model, { embedFonts: format === 'docx' ? main : [], creator: 'CloudTreeWeb' });
  if (format === 'docx') return fileOf(format, docx);

  const { docxToPdf } = await import('document-kit/layout');
  const { bytes, losses } = await docxToPdf(docx, { namedFonts: all });
  if (losses.some((loss) => loss.feature === 'text' && loss.severity === 'dropped')) throw new UndrawableTextError(await asPage(main));
  return fileOf(format, bytes);
}

/**
 * Finished pictures as a PDF, one to a page and filling it: charts and the
 * poster of a whole tree. Sizes in points.
 *
 * @param {Array<{ image: object, widthPt: number, heightPt: number }>} pages
 */
export async function writePicturePdf(pages, { title = '' } = {}) {
  const { document, floatingImage, paragraph, section } = await import('document-kit');
  const { writeDocx } = await import('document-kit/docx');
  const { docxToPdf } = await import('document-kit/layout');
  // No letters are drawn, but a page cannot be laid out without a typeface.
  const { loadDocumentFonts } = await import('./fonts.js');
  const none = { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 };
  const model = document(pages.map(({ image, widthPt, heightPt }) => section(
    [floatingImage(image, 'page'), paragraph('', { spacing: { before: 0, after: 0, line: { exact: 1 } } })],
    {
      page: {
        paper: { width: Math.min(widthPt, heightPt), height: Math.max(widthPt, heightPt) },
        orientation: widthPt > heightPt ? 'landscape' : 'portrait',
        margins: none,
      },
      header: [],
      footer: [],
    },
  )), { metadata: { title } });
  const { bytes } = await docxToPdf(await writeDocx(model, { creator: 'CloudTreeWeb' }), { namedFonts: await loadDocumentFonts() });
  return fileOf('pdf', bytes);
}

const fileOf = (format, content) => new Blob([content], { type: DOCUMENT_TYPES[format] });
