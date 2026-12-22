import { translate } from './translate.js';
import { describe, expect, it } from 'vitest';
import {
  MIN_REPRESENTATIVE_SAMPLE,
  MIN_REPRESENTATIVE_SHARE,
  buildGenealogyIndexes,
  computeAncestorCompleteness,
  computeRichStatistics,
  formatCenturyOrdinal,
  parseMetricYear,
  sampleCoverage,
} from './genealogyMetrics.js';

const ref = (recordName) => ({ recordName });
const field = (value) => ({ value });

function person(recordName, firstName, lastName, birth, death = '') {
  return {
    recordName,
    recordType: 'Person',
    fields: {
      firstName: field(firstName),
      lastName: field(lastName),
      cached_birthDate: field(birth),
      ...(death ? { cached_deathDate: field(death) } : {}),
    },
  };
}

function family(recordName, man, woman, marriageDate = '') {
  return {
    recordName,
    recordType: 'Family',
    fields: {
      man: field(ref(man)),
      woman: field(ref(woman)),
      cached_marriageDate: field(marriageDate),
    },
  };
}

function childRelation(recordName, familyId, childId) {
  return {
    recordName,
    recordType: 'ChildRelation',
    fields: {
      family: field(ref(familyId)),
      child: field(ref(childId)),
    },
  };
}

describe('genealogy metrics', () => {
  it('computes rich statistics from modular record sets', () => {
    const records = {
      persons: [
        person('p1', 'Root', 'Smith', '1980'),
        person('p2', 'Father', 'Smith', '1950'),
        person('p3', 'Mother', 'Jones', '1952'),
      ],
      families: [family('f1', 'p2', 'p3', '1978')],
      childRelations: [childRelation('cr1', 'f1', 'p1')],
      places: [],
      personEvents: [],
      familyEvents: [],
      facts: [],
    };
    const stats = computeRichStatistics({ ...records, ...buildGenealogyIndexes(records) });
    expect(stats.totals.persons).toBe(3);
    expect(stats.childrenPerFamily).toEqual([{ children: '1', count: 1 }]);
    expect(stats.ageAtMarriage).toEqual([{ name: '25-29', count: 2 }]);
    expect(stats.completeness.parentFamily).toBe(33.3);
  });

  it('gives every derived figure a denominator, and never flags a complete one', () => {
    const records = {
      persons: [
        person('p1', 'Root', 'Smith', '1980'),
        person('p2', 'Father', 'Smith', '1950'),
        person('p3', 'Mother', 'Jones', '1952'),
      ],
      families: [family('f1', 'p2', 'p3', '1978')],
      childRelations: [childRelation('cr1', 'f1', 'p1')],
      places: [],
      personEvents: [],
      familyEvents: [],
      facts: [],
    };
    const { coverage } = computeRichStatistics({ ...records, ...buildGenealogyIndexes(records) });

    // Every spouse and every parent-child link contributed, so these figures
    // are the exact values for their whole population — not estimates of it —
    // and must not be marked provisional despite being far under n=30.
    expect(coverage.ageAtMarriage).toMatchObject({ sample: 2, population: 2, complete: true, provisional: false });
    expect(coverage.parentChildAgeGaps).toMatchObject({ sample: 2, population: 2, complete: true, provisional: false });
    expect(coverage.gender).toMatchObject({ sample: 3, population: 3, complete: true, provisional: false });
    expect(coverage.childrenPerFamily).toMatchObject({ sample: 1, population: 1, provisional: false });

    // Nobody has a death date, so lifespan saw none of the three.
    expect(coverage.lifespan).toMatchObject({ sample: 0, population: 3, provisional: true, reason: 'smallSample' });
    expect(coverage.birthDate).toMatchObject({ sample: 3, population: 3, missing: 0, complete: true });
    expect(coverage.deathDate).toMatchObject({ sample: 0, population: 3, missing: 3 });

    // The one family carries a marriage year, so the month chart saw it all;
    // nobody has an occupation recorded, so that chart saw none of the three.
    expect(coverage.marriageMonths).toMatchObject({ sample: 0, population: 1, provisional: true });
    expect(coverage.occupations).toMatchObject({ sample: 0, population: 3, provisional: true });
  });

  it('reports the coverage of a large, mostly undated tree', () => {
    // Shaped like a real import: 836 people, 81 of them with a birth date, 9
    // with a death date, and only 6 with both. Ages are fixed years rather
    // than offsets from today; the "probably living" cutoff (<110 years since
    // birth) keeps this stable for any run year between 2010 and 2059.
    const persons = [];
    const add = (count, birth, death) => {
      for (let i = 0; i < count; i++) persons.push(person(`p${persons.length}`, 'Given', 'Family', birth, death));
    };
    add(3, '1850', '1910');  // 19th-century births, lifespan 60
    add(2, '1850', '');      // 19th-century births, no death
    add(3, '1905', '1973');  // 20th-century births, lifespan 68
    add(6, '1900', '');      // 20th-century births, too old to be living
    add(56, '1950', '');     // 20th-century births, probably living
    add(11, '2005', '');     // 21st-century births, probably living
    add(3, '', '1980');      // death date only
    add(752, '', '');        // no dates at all
    const records = { persons, families: [], childRelations: [], places: [], personEvents: [], familyEvents: [], facts: [] };
    const stats = computeRichStatistics({ ...records, ...buildGenealogyIndexes(records) });

    expect(stats.totals.persons).toBe(836);
    expect(stats.totals.withDeath).toBe(9);
    expect(stats.totals.probablyLiving).toBe(67);
    expect(stats.lifespan).toEqual({ averageYears: 64, sampleSize: 6 });
    expect(stats.missingData).toEqual({ noBirthDate: 755, noDeathDate: 827, noPhoto: 836 });
    expect(stats.birthsByCentury).toEqual([
      { century: '19', count: 5 },
      { century: '20', count: 65 },
      { century: '21', count: 11 },
    ]);

    // The average lifespan is real and exact for six people. Six is far below
    // the stability floor, so it is provisional and says which floor it missed.
    expect(stats.coverage.lifespan).toMatchObject({ sample: 6, population: 836, provisional: true, reason: 'smallSample' });
    // The births chart has plenty of records (81 >= 30) but covers under a
    // tenth of the tree, which is the case the share floor exists to catch.
    expect(stats.coverage.birthsByCentury).toMatchObject({ sample: 81, population: 836, provisional: true, reason: 'lowShare' });
    // "Probably living" can only be decided for the dated-and-undeceased.
    expect(stats.coverage.probablyLiving).toMatchObject({ sample: 75, population: 836, provisional: true, reason: 'lowShare' });
    expect(stats.coverage.birthDate).toMatchObject({ sample: 81, population: 836, missing: 755, percent: 9.7 });
    expect(stats.coverage.deathDate).toMatchObject({ sample: 9, missing: 827, provisional: true, reason: 'smallSample' });
    expect(stats.coverage.photo).toMatchObject({ sample: 0, missing: 836 });
    // A census of every record, so it stays confident.
    expect(stats.coverage.gender).toMatchObject({ sample: 836, population: 836, complete: true, provisional: false });
  });

  it('computes ancestor completeness and repeated ancestors', () => {
    const records = {
      persons: [
        person('p1', 'Root', 'Smith', '1980'),
        person('p2', 'Father', 'Smith', '1950'),
        person('p3', 'Mother', 'Jones', '1952'),
        person('p4', 'Shared', 'Ancestor', '1920'),
      ],
      families: [
        family('f1', 'p2', 'p3'),
        family('f2', 'p4', 'p4'),
      ],
      childRelations: [
        childRelation('cr1', 'f1', 'p1'),
        childRelation('cr2', 'f2', 'p2'),
        childRelation('cr3', 'f2', 'p3'),
      ],
      places: [],
    };
    const metrics = computeAncestorCompleteness('p1', { ...records, ...buildGenealogyIndexes(records) }, { maxGenerations: 3 });
    expect(metrics.generations[0].coverage).toBe(100);
    expect(metrics.generations[1].unique).toBe(2);
    expect(metrics.generations[2].unique).toBe(1);
    expect(metrics.repeatedAncestors[0].personId).toBe('p4');
  });
});

describe('sampleCoverage', () => {
  it('carries the numerator, denominator, and remainder', () => {
    expect(sampleCoverage(6, 836, 'people')).toMatchObject({
      unit: 'people', sample: 6, population: 836, missing: 830, percent: 0.7,
    });
  });

  it('flags a figure fed by too few records', () => {
    const below = sampleCoverage(MIN_REPRESENTATIVE_SAMPLE - 1, 1000);
    expect(below).toMatchObject({ provisional: true, reason: 'smallSample' });
  });

  it('flags a figure that covers too little of its population, however many records it has', () => {
    // 81 of 836 — over the sample floor, under a tenth of the tree.
    expect(sampleCoverage(81, 836)).toMatchObject({ provisional: true, reason: 'lowShare' });
    // Same record count against a smaller tree clears both floors.
    expect(sampleCoverage(81, 200)).toMatchObject({ provisional: false, reason: null });
  });

  it('reports the small sample first when a figure misses both floors', () => {
    expect(sampleCoverage(6, 836)).toMatchObject({ provisional: true, reason: 'smallSample' });
  });

  it('never flags a figure that read every record it claims to describe', () => {
    // Complete means there is no unseen remainder to be wrong about, so an
    // exact five-record answer for a five-record tree is not an estimate.
    expect(sampleCoverage(5, 5)).toMatchObject({ complete: true, provisional: false, reason: null });
    expect(sampleCoverage(0, 0)).toMatchObject({ complete: true, provisional: false, percent: 0 });
    expect(sampleCoverage(1, 1)).toMatchObject({ complete: true, provisional: false });
  });

  it('keeps the two floors as the documented values the UI quotes', () => {
    expect(MIN_REPRESENTATIVE_SAMPLE).toBe(30);
    expect(MIN_REPRESENTATIVE_SHARE).toBe(0.1);
    // Exactly at the floors is good enough; only strictly below is provisional.
    expect(sampleCoverage(30, 300).provisional).toBe(false);
    expect(sampleCoverage(29, 300).provisional).toBe(true);
    expect(sampleCoverage(50, 500).provisional).toBe(false);
    expect(sampleCoverage(49, 500).provisional).toBe(true);
  });

  it('coerces junk input instead of producing NaN percentages', () => {
    expect(sampleCoverage(undefined, undefined)).toMatchObject({ sample: 0, population: 0, percent: 0 });
    expect(sampleCoverage(-4, 10)).toMatchObject({ sample: 0, missing: 10 });
    expect(sampleCoverage(20, 10)).toMatchObject({ sample: 20, missing: 0, complete: true });
  });
});

describe('parseMetricYear', () => {
  it('reads the year out of every date shape the importer stores', () => {
    // GEDCOM day-first — the regression that made every lifespan negative.
    expect(parseMetricYear('18 APR 1830')).toBe(1830);
    expect(parseMetricYear('12 MAR 1914')).toBe(1914);
    expect(parseMetricYear('1830')).toBe(1830);
    expect(parseMetricYear('ABT 1925')).toBe(1925);
    expect(parseMetricYear('BET 1830 AND 1840')).toBe(1830);
    expect(parseMetricYear('FROM 1900 TO 1945')).toBe(1900);
    expect(parseMetricYear('1830-04-18')).toBe(1830);
    expect(parseMetricYear('7 JUL 892')).toBe(892);
  });

  it('returns null for empty and absent values', () => {
    expect(parseMetricYear('')).toBeNull();
    expect(parseMetricYear('   ')).toBeNull();
    expect(parseMetricYear(null)).toBeNull();
    expect(parseMetricYear(undefined)).toBeNull();
    expect(parseMetricYear('UNKNOWN')).toBeNull();
  });

  it('unwraps CloudKit-style field objects and plain numbers', () => {
    expect(parseMetricYear({ value: '18 APR 1830' })).toBe(1830);
    expect(parseMetricYear(1830)).toBe(1830);
  });

  it('derives lifespan and century from GEDCOM day-first dates', () => {
    const records = {
      persons: [person('p1', 'Gedcom', 'Dates', '18 APR 1830', '12 MAR 1914')],
      families: [],
      childRelations: [],
      places: [],
      personEvents: [],
      familyEvents: [],
      facts: [],
    };
    const stats = computeRichStatistics({ ...records, ...buildGenealogyIndexes(records) });
    expect(stats.lifespan).toEqual({ averageYears: 84, sampleSize: 1 });
    expect(stats.birthsByCentury).toEqual([{ century: '19', count: 1 }]);
    expect(stats.deathsByCentury).toEqual([{ century: '20', count: 1 }]);
  });
});

describe('formatCenturyOrdinal', () => {
  it.each([['de', '19. Jh.'], ['fr', 'XIXe s.'], ['it', 'XIX sec.'], ['pl', 'XIX w.'], ['ru', 'XIX в.'], ['sv', '19:e årh.'], ['es', 's. XIX']])('reads right in a label in %s', (locale, label) => {
    expect(translate('statistics.centuryLabel', { century: formatCenturyOrdinal(19, { locale }) }, { localization: { locale } })).toBe(label);
  });

  const en = { locale: 'en' };

  it('uses the correct English ordinal suffix', () => {
    expect(formatCenturyOrdinal(1, en)).toBe('1st');
    expect(formatCenturyOrdinal(2, en)).toBe('2nd');
    expect(formatCenturyOrdinal(3, en)).toBe('3rd');
    expect(formatCenturyOrdinal(4, en)).toBe('4th');
    expect(formatCenturyOrdinal(11, en)).toBe('11th');
    expect(formatCenturyOrdinal(12, en)).toBe('12th');
    expect(formatCenturyOrdinal(13, en)).toBe('13th');
    expect(formatCenturyOrdinal(21, en)).toBe('21st');
  });

  it('accepts the string century keys the metrics emit', () => {
    expect(formatCenturyOrdinal('21', en)).toBe('21st');
    expect(formatCenturyOrdinal('', en)).toBe('');
    expect(formatCenturyOrdinal('n/a', en)).toBe('n/a');
  });

  it('never appends an English suffix outside English', () => {
    expect(formatCenturyOrdinal(21, { locale: 'vi' })).toBe('21');
    expect(formatCenturyOrdinal(1, { locale: 'vi' })).toBe('1');
    expect(formatCenturyOrdinal(21, { locale: 'ar' })).not.toMatch(/(st|nd|rd|th)$/);
  });
});
