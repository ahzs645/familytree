import { describe, expect, it } from 'vitest';
import {
  buildGenealogyIndexes,
  computeAncestorCompleteness,
  computeRichStatistics,
  formatCenturyOrdinal,
  parseMetricYear,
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
