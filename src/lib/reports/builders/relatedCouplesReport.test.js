import { describe, expect, it, vi } from 'vitest';
import ar from '../../../locales/ar.json';
import { tree } from '../../kinship/testTree.js';
import { translate, registerCatalog } from '../../translate.js';
import { localizeReportAst } from '../localizeReport.js';
import { buildRelatedCouplesReport } from './relatedCouplesReport.js';

const mockState = vi.hoisted(() => ({ records: [] }));

vi.mock('../../data/AppDataClient.js', () => ({
  getAppDataClient: () => ({
    records: { query: async (type) => ({ records: mockState.records.filter((record) => record.recordType === type) }) },
  }),
}));

const COUSINS = {
  people: {
    jad: 'm', jadda: 'f', father: 'm', uncle: 'm', groom: 'm', bride: 'f',
    fosterDad: 'm', son: 'm', adopted: 'f', neighbour: 'm', nurse: 'f', milkBride: 'f',
  },
  families: [
    ['jad', 'jadda', ['father', 'uncle']],
    ['father', null, ['groom']],
    ['uncle', null, ['bride']],
    ['groom', 'bride', []],
    ['fosterDad', null, ['son', { id: 'adopted', childRelationType: 'Adopted' }]],
    ['son', 'adopted', []],
    [null, 'nurse', ['milkBride']],
    ['neighbour', 'milkBride', []],
  ],
  milk: [['neighbour', 'nurse']],
};

async function run(definition, locale = 'en') {
  mockState.records = tree(definition);
  return buildRelatedCouplesReport({ localization: { locale } });
}
const tables = (report) => report.blocks.filter((entry) => entry.kind === 'table');
const lines = (report) => report.blocks.flatMap((entry) => entry.items || entry.text || []);

describe('marriages between relatives', () => {
  it('lists a cousin couple with ancestors, term and coefficient, and no adoptive ties', async () => {
    const report = await run(COUSINS);
    expect(tables(report)[0].rows).toEqual([['groom', 'bride', '1st Cousin', 'jad, jadda', '6.25%']]);
    expect(lines(report)).toContain('Couples examined: 4');
    expect(lines(report)).toContain('Related couples: 1');
  });

  it('notes milk kinship between spouses separately', async () => {
    const report = await run(COUSINS, 'ar');
    expect(tables(report)[1].rows).toEqual([['neighbour', 'milkBride', 'أخت من الرضاعة']]);
  });

  it('is fully translated', async () => {
    registerCatalog('ar', ar);
    const t = (key, params) => translate(key, params, { localization: { locale: 'ar' } });
    const localized = localizeReportAst(await run(COUSINS, 'ar'), t);
    const structural = [
      localized.title,
      ...localized.blocks.flatMap((entry) => entry.columns || entry.items || entry.text || []),
    ];
    for (const text of structural) expect(text).not.toMatch(/[A-Za-z]{2,}/);
    expect(tables(localized)[0].rows[0][2]).toBe('ابنة عم');
  });

  it('says so when no couple is related', async () => {
    const report = await run({ people: { a: 'm', b: 'f' }, families: [['a', 'b', []]] });
    expect(tables(report)).toEqual([]);
    expect(lines(report)).toContain('No couples with a recorded common ancestor were found.');
  });
});
