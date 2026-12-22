import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { defaultSplitPerson, previewChartSplit, splitChartName } from './chartSplitWizard.js';

const persons = [{ recordName: 'first' }, { recordName: 'start' }, { recordName: 'active' }];

describe('who the split starts with', () => {
  it('is the person being worked on, not the first in the list', () => {
    expect(defaultSplitPerson(persons, 'active', 'start')).toBe('active');
  });

  it('falls back to the start person, then the first', () => {
    expect(defaultSplitPerson(persons, null, 'start')).toBe('start');
    expect(defaultSplitPerson(persons, 'deleted', 'start')).toBe('start');
    expect(defaultSplitPerson(persons, 'deleted', undefined)).toBe('first');
    expect(defaultSplitPerson([], 'active', 'start')).toBe('');
  });
});

describe('names of split charts', () => {
  it('puts the prefix first, and leaves the name alone without one', () => {
    expect(splitChartName(' Reunion ', 'Generations 1–3')).toBe('Reunion: Generations 1–3');
    expect(splitChartName('  ', 'Generations 1–3')).toBe('Generations 1–3');
  });
});

describe('the charts a tree is split into', () => {
  const record = (recordType, recordName, fields) => [recordName, { recordName, recordType, fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])) }];
  const person = (id, lastName) => record('Person', id, { firstName: id, lastName });
  const family = (id, man, woman, ...children) => [
    record('Family', id, { man, woman }),
    ...children.map((child) => record('ChildRelation', `${id}-${child}`, { family: id, child })),
  ];
  const split = async (options) => (await previewChartSplit(options)).map(({ chartType, rootPersonId, generations, options: { secondId } }) => [chartType, rootPersonId, generations, ...(secondId ? [secondId] : [])]);

  // Four generations of Quills; the grandmother is a Reed.
  beforeAll(() => getAppDataClient().records.importDataset({ records: Object.fromEntries([
    person('me', 'Quill'), person('dad', 'Quill'), person('grandpa', 'Quill'), person('grandma', 'Reed'), person('great', 'Quill'), person('reed', 'Reed'), person('loner', 'Lund'),
    ...family('f1', 'dad', null, 'me'), ...family('f2', 'grandpa', 'grandma', 'dad'), ...family('f3', 'great', null, 'grandpa'), ...family('f4', 'reed', null, 'grandma'),
  ]) }));

  it('go on from the last generation of the chart before, one for each branch that goes on', async () => {
    expect(await split({ method: 'generation', rootPersonId: 'me', generations: 4, generationsPerChart: 3 })).toEqual([
      ['ancestor', 'me', 2], ['ancestor', 'grandpa', 1], ['ancestor', 'grandma', 1],
    ]);
  });

  it('follow each surname from its oldest member down', async () => {
    expect(await split({ method: 'surname', rootPersonId: 'me', generations: 5 })).toEqual([['descendant', 'great', 5], ['descendant', 'reed', 5]]);
    expect(await split({ method: 'surname', rootPersonId: 'me', generations: 5, surnames: 'reed' })).toEqual([['descendant', 'reed', 5]]);
  });

  it('draw one line of descent as the path between its ends', async () => {
    expect(await split({ method: 'lineage', rootPersonId: 'me', startPersonId: 'great', endPersonId: 'me' })).toEqual([['relationship', 'great', 4, 'me']]);
  });
});
