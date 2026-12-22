/**
 * A report or book (reports/ast.js) as a document-kit document: the one
 * description that Word, PDF and web page files are all written from.
 *
 * Pure: pictures are already bytes (see pictures.js), so it runs in a worker,
 * a test or the phone app.
 */
import {
  document, figure, floatingImage, headerRow, heading, list, pageBreak, pageCount, pageNumber,
  paragraph, row, section, spacer, tab, table, text, toc,
} from 'document-kit';
import { translate } from '../translate.js';
import { documentFontFor } from './fontFamilies.js';
import { documentLook } from './look.js';

/**
 * @param {object} report the localized report AST
 * @param {{ theme?: object, localization: object, pictures?: Map<string, object>, watermark?: object, paper?: object, coverPaper?: object }} options
 *   `pictures`: image source → document-kit ImageData; `watermark`, `paper` and `coverPaper`: pictures laid behind the pages.
 */
export function reportToDocument(report, { theme, localization, pictures = new Map(), watermark, paper, coverPaper } = {}) {
  const look = documentLook(theme, report.pageStyle);
  const rtl = localization.direction === 'rtl';
  const t = (key, params) => translate(key, params, { localization });
  // In a book every section opens a chapter, so its contents list the sections alone.
  const chapters = report.blocks.some((entry) => entry.opensSection);
  const context = { look, pictures, pageStyle: report.pageStyle || {}, chapters };
  const page = pageSetup(report.pageStyle);
  const backdrop = backdropBlocks(paper, watermark, page);
  const { cover, body } = splitCover(report.blocks);

  const sections = [];
  if (cover.length) {
    sections.push(section(cover.flatMap((entry) => coverBlocks(entry, context)), {
      page: { ...page, verticalAlign: 'center' },
      header: backdropBlocks(coverPaper || paper, null, page),
      footer: [],
    }));
  }
  if (body.length || !cover.length) {
    sections.push(section(body.flatMap((entry, index) => toBlocks(entry, { ...context, next: body[index + 1] })), {
      page,
      header: backdrop,
      footer: footerBlocks(report, t),
    }));
  }

  const author = report.author || {};
  return document(sections, {
    ...(rtl ? { direction: 'rtl' } : {}),
    metadata: {
      title: report.title || '',
      ...(author.authorName ? { author: author.authorName } : {}),
      ...(author.copyright ? { description: author.copyright } : {}),
      ...(report.createdAt ? { created: new Date(report.createdAt).toISOString() } : {}),
    },
    theme: kitTheme(look, documentFontFor(localization.locale)),
  });
}

/** Page set-up in points. The app keeps its margin in CSS pixels. */
function pageSetup(pageStyle = {}) {
  const margin = (Number.isFinite(pageStyle.margin) ? Math.max(24, Math.min(96, pageStyle.margin)) : 48) * 0.75;
  // The page number has to fit under the text, however narrow the margin.
  const bottom = Math.max(margin, 40);
  return {
    paper: ['a4', 'legal'].includes(pageStyle.pageSize) ? pageStyle.pageSize : 'letter',
    orientation: pageStyle.orientation === 'landscape' ? 'landscape' : 'portrait',
    margins: { top: margin, right: margin, bottom, left: margin, header: margin / 2, footer: Math.min(margin / 2 + 4, 24) },
  };
}

/** A book opens on its cover and title sections, each on a page of its own. */
function splitCover(blocks = []) {
  let end = 0;
  while (end < blocks.length && (blocks[end].bookSectionKind === 'cover' || (end > 0 && blocks[end].kind === 'pageBreak' && blocks[end + 1]?.bookSectionKind === 'title') || blocks[end].bookSectionKind === 'title')) end += 1;
  const cover = blocks.slice(0, end);
  let start = end;
  while (blocks[start]?.kind === 'pageBreak') start += 1;
  return { cover: cover.length ? cover : [], body: blocks.slice(start) };
}

function coverBlocks(entry, context) {
  const { cover } = context.look;
  const line = (value, style) => paragraph(String(value), { style, align: 'center', ...(cover ? { text: { color: cover.ink } } : {}) });
  if (entry.kind === 'title') return [line(entry.text, entry.level === 1 ? 'title' : 'subtitle')];
  if (entry.kind === 'paragraph') return entry.text ? [line(entry.text, 'subtitle')] : [];
  if (entry.kind === 'list') return entry.items.map((item) => line(item, 'note'));
  return toBlocks(entry, context);
}

function toBlocks(entry, context) {
  if (entry.contents) return entry.kind === 'title' ? [toc({ title: entry.text, levels: 1 })] : [];
  switch (entry.kind) {
    case 'title':
      return [heading(headingLevel(entry, context), entry.text)];
    case 'paragraph':
      // What a picture shows is said on the same page as the picture.
      return entry.text ? [paragraph(entry.text, context.next?.kind === 'image' ? { keepWithNext: true } : {})] : [];
    case 'list':
      return entry.items?.length ? [list(entry.items.map(String))] : [];
    case 'table':
      return tableBlocks(entry, context);
    case 'pageBreak':
      return [pageBreak()];
    case 'spacer':
      return [spacer(Math.max(0, (entry.size || 12) * 0.75))];
    case 'image':
      return imageBlocks(entry, context);
    default:
      return [];
  }
}

function headingLevel(entry, { chapters }) {
  if (entry.opensSection) return 1;
  return Math.min(3, Math.max(chapters ? 2 : 1, entry.level || 1));
}

function tableBlocks(entry, { pageStyle, look }) {
  if (!entry.columns?.length) return [];
  const line = { style: 'single', width: 0.5, color: look.line };
  const none = { style: 'none' };
  const grid = pageStyle.tableGridLines || 'horizontal';
  const across = grid === 'none' ? none : line;
  const down = grid === 'all' ? line : none;
  return [table([
    headerRow(entry.columns.map(String), { repeat: pageStyle.repeatTableHeader !== false }),
    ...entry.rows.map((cells, index) => row(cells.map((cell) => ({
      content: String(cell),
      // The side the page starts at (left is right in an Arabic one), whatever script the cell is in.
      align: 'left',
      ...(pageStyle.stripeTableRows && index % 2 ? { shading: look.stripe } : {}),
    })))),
  ], {
    columnWidths: columnShares(entry),
    cantSplit: true,
    borders: { top: down, bottom: across, left: down, right: down, insideHorizontal: across, insideVertical: down },
  })];
}

/** Widths by what the columns hold, so a column of years does not take as much room as one of places. */
function columnShares({ columns, rows }) {
  const sample = rows.slice(0, 200);
  return columns.map((column, index) => {
    const lengths = sample.map((cells) => String(cells[index] ?? '').length).sort((a, b) => a - b);
    // Dates and years stay on one line even where few people have one.
    const typical = Math.max(lengths[Math.floor(lengths.length * 0.9)] || 0, Math.min(lengths.at(-1) || 0, 12));
    const word = Math.max(...String(column).split(/\s+/).map((part) => part.length), 1);
    return Math.max(4, Math.min(40, Math.max(typical, word * 1.2)));
  });
}

function imageBlocks(entry, { pictures }) {
  const image = pictures.get(entry.src);
  if (!image) return entry.caption ? [paragraph(entry.caption, { style: 'note', align: 'center' })] : [];
  return [figure(image, {
    fit: { width: 468, height: 420 },
    align: 'center',
    ...(entry.caption ? { note: entry.caption, alt: entry.caption } : entry.alt ? { alt: entry.alt } : {}),
  })];
}

/** What lies behind every page. It sits in the header, which Word and the layout repeat. */
function backdropBlocks(paper, watermark, page) {
  const blocks = [];
  if (paper) blocks.push(floatingImage(paper, 'page'));
  if (watermark) {
    const { widthPt, heightPt } = watermark;
    const [width, height] = paperSize(page);
    blocks.push(floatingImage(watermark.image, {
      x: (width - widthPt) / 2, y: (height - heightPt) / 2, width: widthPt, height: heightPt,
    }));
  }
  return blocks;
}

const PAPER = { letter: [612, 792], legal: [612, 1008], a4: [595.3, 841.9] };

export function paperSize({ paper, orientation }) {
  const [width, height] = PAPER[paper] || PAPER.letter;
  return orientation === 'landscape' ? [height, width] : [width, height];
}

function footerBlocks(report, t) {
  const author = report.author || {};
  const credit = [author.authorName, author.organization, author.email, author.copyright].filter(Boolean).join(' · ');
  // "Page 2 of 9" in the document's language, with live numbers in it.
  const [before, between = '', after = ''] = t('documents.pageOf', { page: '\u0000', pages: '\u0000' }).split('\u0000');
  const lead = credit || report.title || '';
  return [paragraph(
    [...(lead ? [text(lead)] : []), tab(), before, pageNumber(), between, pageCount(), after].filter((part) => part !== ''),
    { tabs: [{ at: 'end', align: 'right' }] },
  )];
}

function kitTheme(look, font) {
  const headingLook = { font, color: look.heading, keepWithNext: true };
  return {
    body: { font, size: 10.5, color: look.ink, after: 6, line: 1.3 },
    title: { font, size: 30, bold: true, color: look.heading, after: 12, align: 'center' },
    subtitle: { font, size: 14, color: look.muted, after: 8, align: 'center' },
    headings: [
      { ...headingLook, size: 20, bold: true, before: 0, after: 8 },
      { ...headingLook, size: 14.5, bold: true, before: 16, after: 6 },
      { ...headingLook, size: 12, bold: true, before: 12, after: 4 },
    ],
    note: { font, size: 9, color: look.muted, after: 8 },
    header: { font, size: 8, color: look.muted },
    footer: { font, size: 8, color: look.muted },
    link: { color: look.accent, underline: true },
    table: {
      size: 9,
      headerFill: look.tableHead,
      headerText: { bold: true, color: look.heading },
      headerAlign: 'left',
      cellPadding: { top: 3, bottom: 3, left: 5, right: 5 },
      spaceAfter: 10,
    },
  };
}
