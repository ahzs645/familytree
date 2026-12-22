import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { strFromU8, unzipSync } from 'fflate';
import { docxToPdf, layoutDocx } from 'document-kit/layout';
import { writeDocx } from 'document-kit/docx';
import { writeHtml } from 'document-kit/html';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveLocalization } from '../i18n.js';
import { block, emptyReport } from '../reports/ast.js';
import { ARABIC_FAMILY, LATIN_FAMILY } from './fontFamilies.js';
import { reportToDocument } from './fromReport.js';
import { writePicturePdf } from './index.js';
import { cellValue, reportToWorkbook } from './toWorkbook.js';

const require = createRequire(import.meta.url);
const face = (path) => new Uint8Array(readFileSync(require.resolve(`@expo-google-fonts/${path}`)));
const FONTS = [
  { family: LATIN_FAMILY, bytes: face('ibm-plex-sans/400Regular/IBMPlexSans_400Regular.ttf') },
  { family: LATIN_FAMILY, weight: 700, bytes: face('ibm-plex-sans/700Bold/IBMPlexSans_700Bold.ttf') },
  { family: ARABIC_FAMILY, bytes: face('ibm-plex-sans-arabic/400Regular/IBMPlexSansArabic_400Regular.ttf') },
  { family: ARABIC_FAMILY, weight: 700, bytes: face('ibm-plex-sans-arabic/700Bold/IBMPlexSansArabic_700Bold.ttf') },
];

function sampleReport(texts, extra = {}) {
  return {
    ...emptyReport(texts.title),
    createdAt: Date.UTC(2026, 0, 5),
    author: { authorName: texts.author, copyright: '© 2026' },
    pageStyle: { pageSize: 'a4', margin: 48, tableGridLines: 'horizontal', stripeTableRows: true },
    blocks: [
      block.title(texts.title, 1),
      block.paragraph(texts.sentence),
      block.list(texts.items),
      block.title(texts.section, 2),
      block.table(texts.columns, Array.from({ length: 60 }, (_, index) => [texts.name, String(1900 + index), texts.place])),
    ],
    ...extra,
  };
}

const ENGLISH = {
  title: 'Ancestors of Lena Sample', author: 'Ada Example', sentence: 'Lena was born in 1931.', items: ['One', 'Two'],
  section: 'Generation 1', columns: ['Name', 'Birth', 'Place'], name: 'Tom Sample', place: 'Springfield',
};
const ARABIC = {
  title: 'أسلاف ليلى', author: 'سالم', sentence: 'ولدت ليلى في بغداد (Baghdad) عام 1931.', items: ['الأول', 'الثاني'],
  section: 'الجيل 1', columns: ['الاسم', 'الميلاد', 'المكان'], name: 'سالم ناصر', place: 'البصرة',
};
const VIETNAMESE = {
  title: 'Tổ tiên của Hạnh', author: 'Bình', sentence: 'Hạnh sinh năm 1931 tại Huế.', items: ['Một', 'Hai'],
  section: 'Đời thứ 1', columns: ['Tên', 'Năm sinh', 'Nơi'], name: 'Nguyễn Văn Bình', place: 'Đà Nẵng',
};

const localized = (locale) => resolveLocalization({ locale });
const part = (docx, name) => strFromU8(unzipSync(docx)[name]);

describe('reports as documents', () => {
  it.each([['en', ENGLISH], ['ar', ARABIC], ['vi', VIETNAMESE]])('lays out every letter of a report in %s', async (locale, texts) => {
    const model = reportToDocument(sampleReport(texts), { localization: localized(locale) });
    const laid = await layoutDocx(await writeDocx(model), { namedFonts: FONTS });
    expect(laid.losses.filter((loss) => loss.severity === 'dropped')).toEqual([]);
    expect(laid.pageCount).toBeGreaterThan(1);
    const words = laid.pageText.join('\n');
    for (const value of [texts.title, texts.section, texts.items[1], texts.place]) expect(words).toContain(value);
    // The table's head comes back on the next page, over its rows.
    expect(laid.pageText[1]).toContain(texts.columns[0]);
  }, 30000);

  it('turns an Arabic report right to left and leaves an English one alone', async () => {
    const arabic = await writeDocx(reportToDocument(sampleReport(ARABIC), { localization: localized('ar') }));
    const english = await writeDocx(reportToDocument(sampleReport(ENGLISH), { localization: localized('en') }));
    expect(part(arabic, 'word/document.xml')).toContain('<w:bidiVisual/>');
    expect(part(english, 'word/document.xml')).not.toContain('<w:bidi');
    expect(writeHtml(reportToDocument(sampleReport(ARABIC), { localization: localized('ar') }), { lang: 'ar' })).toContain('<html lang="ar" dir="rtl">');
  });

  it.each([
    ['en', 'Tom سالم ناصر (البصرة) wrote to Nguyễn Văn Bình and Иван.'],
    ['ar', 'كتب سالم إلى Nguyễn Văn Bình وإلى Tom وإلى Иван.'],
  ])('has the letters of every name in a report in %s, also in the contents', async (locale, sentence) => {
    const report = { ...emptyReport('t'), author: { authorName: 'سالم Bình' }, blocks: [
      Object.defineProperty(block.title('سالم Bình', 2), 'contents', { value: true }), block.title(sentence, 1), block.paragraph(sentence), block.list([sentence]), block.table(['سالم Bình'], [[sentence]]),
    ] };
    const { losses } = await layoutDocx(await writeDocx(reportToDocument(report, { localization: localized(locale) })), { namedFonts: FONTS });
    expect(losses.filter((loss) => loss.severity === 'dropped')).toEqual([]);
  }, 30000);

  it('numbers its pages in its own language', async () => {
    const docx = await writeDocx(reportToDocument(sampleReport(VIETNAMESE), { localization: localized('vi') }));
    const { pageText } = await layoutDocx(docx, { namedFonts: FONTS });
    expect(pageText[1]).toMatch(/Trang 2 \/ \d/);
  }, 30000);

  it('gives a book a cover page and a table of contents with page numbers', async () => {
    const tag = (entry, tags) => Object.defineProperties(entry, Object.fromEntries(Object.entries(tags).map(([key, value]) => [key, { value }])));
    const cover = tag(block.title('The Samples', 1), { bookSectionKind: 'cover', opensSection: true });
    const report = { ...emptyReport('The Samples'), blocks: [
      cover, block.pageBreak(),
      tag(block.title('Contents', 2), { contents: true }), tag(block.list(['1. Chapter one', '2. Chapter two']), { contents: true }), block.pageBreak(),
      tag(block.title('Chapter one', 2), { opensSection: true }), block.title('A part', 2), block.paragraph('Text.'), block.pageBreak(),
      tag(block.title('Chapter two', 2), { opensSection: true }),
    ] };
    const docx = await writeDocx(reportToDocument(report, { localization: localized('en') }));
    const { pageCount, pageText } = await layoutDocx(docx, { namedFonts: FONTS });
    expect(pageCount).toBe(4);
    expect(pageText[0].trim()).toBe('The Samples');
    expect(pageText[1]).toMatch(/Chapter one\.*3\b/);
    expect(pageText[1]).toMatch(/Chapter two\.*4\b/);
    expect(pageText[1]).not.toContain('A part');
  }, 30000);

  it('writes a PDF that carries its title and author', async () => {
    const docx = await writeDocx(reportToDocument(sampleReport(ENGLISH), { localization: localized('en') }));
    const { bytes } = await docxToPdf(docx, { namedFonts: FONTS });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('/Author');
  }, 30000);
});

describe('reports as workbooks', () => {
  it('puts each table on a sheet named after its heading', () => {
    const report = sampleReport(ARABIC);
    report.blocks.push(block.title('الجيل 1', 2), block.table(['a/b'], [['001'], ['12'], ['=1+1']]));
    const files = unzipSync(reportToWorkbook(report, { localization: localized('ar') }));
    const workbook = strFromU8(files['xl/workbook.xml']);
    expect(workbook).toContain('name="الجيل 1"');
    expect(workbook).toContain('name="الجيل 1 (2)"');
    expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('rightToLeft="1"');
    // Text that looks like a formula stays text.
    expect(strFromU8(files['xl/worksheets/sheet2.xml'])).not.toContain('<f>');
  });

  it('keeps numbers as numbers and codes as text', () => {
    expect(cellValue('1931')).toBe(1931);
    expect(cellValue('-3.5')).toBe(-3.5);
    expect(cellValue('0049')).toBe('0049');
    expect(cellValue('12 Mar 1931')).toBe('12 Mar 1931');
    expect(cellValue('-')).toBeNull();
  });
});

describe('pictures as a PDF', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives each picture a page of its own size', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => FONTS[0].bytes.slice().buffer }));
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const picture = (width, height) => ({ image: { bytes, type: 'png', width, height, alt: '' }, widthPt: width, heightPt: height });
    const pdf = strFromU8(new Uint8Array(await (await writePicturePdf([picture(900, 500), picture(300, 3000)])).arrayBuffer()), true);
    expect([...pdf.matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map(([, box]) => box.trim().split(/\s+/).slice(2).map((n) => Math.round(Number(n))))).toEqual([[900, 500], [300, 3000]]);
  });
});
