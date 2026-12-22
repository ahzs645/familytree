import { expect, it } from 'vitest';
import { Gender } from '../../models/constants.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { translate } from '../translate.js';
import { writeSentence } from './reportSentences.js';

const write = (say, locale = 'en') => {
  const localization = { locale };
  return writeSentence({ name: 'Ada', gender: Gender.Female, ...say }, {
    localization,
    t: (key, params) => translate(key, params, { localization }),
    date: (raw) => formatEventDate(raw, localization),
    detail: (text) => text,
    type: (text) => text,
  });
};

it.each([
  ['1930', 'Ada was born in 1930.'],
  ['4 JUN 1930', 'Ada was born on Jun 4, 1930.'],
  ['ABT 1930', 'Ada was born about 1930.'],
  ['BEF 4 JUN 1930', 'Ada was born before Jun 4, 1930.'],
  ['BET 1930 AND 1932', 'Ada was born between 1930 and 1932.'],
])('writes %s into a sentence', (date, sentence) => {
  expect(write({ id: 'born', date })).toBe(sentence);
});

it('fits the month and the full stop to the language', () => {
  expect(write({ id: 'born', date: 'JUN 1930' }, 'de')).toBe('Ada wurde im Juni 1930 geboren.');
  expect(write({ id: 'born', date: '1930' }, 'de')).toBe('Ada wurde 1930 geboren.');
  expect(write({ id: 'born', date: '4 JUN 1930' }, 'ru')).toMatch(/[^.]\.$/);
});

it('counts years of life the way the language does', () => {
  expect(write({ id: 'died', birth: '1930', date: '1931' }, 'de')).toContain('im Alter von 1 Jahr.');
  expect(write({ id: 'died', birth: '1930', date: '1935' }, 'de')).toContain('im Alter von 5 Jahren.');
});
