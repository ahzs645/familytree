import { describe, expect, it } from 'vitest';
import { ANALYSIS_FILTERS, analysisCounts } from './personAnalysisFilters.js';

const row = (extra = {}) => ({
  impossibleAgeIssues: [], orphanedRelationships: 0, duplicateRisk: 'Low', missingDates: [], sourceState: 'Supported', unplacedEvents: 0, parentCount: 2, ...extra,
});

describe('person analysis queues', () => {
  it('does not flag a person only because the record is incomplete', () => {
    // In a tree without sources this used to flag every person.
    expect(ANALYSIS_FILTERS.attention(row({ missingDates: ['Birth'], sourceState: 'Unsourced', parentCount: 0, unplacedEvents: 3 }))).toBe(false);
  });

  it('flags records that contradict themselves', () => {
    expect(ANALYSIS_FILTERS.attention(row({ impossibleAgeIssues: ['Death before birth'] }))).toBe(true);
    expect(ANALYSIS_FILTERS.attention(row({ orphanedRelationships: 1 }))).toBe(true);
    expect(ANALYSIS_FILTERS.attention(row({ duplicateRisk: 'High' }))).toBe(true);
  });

  it('counts every queue', () => {
    expect(analysisCounts([row(), row({ sourceState: 'Weak' }), row({ parentCount: 0 })])).toMatchObject({ all: 3, unsourced: 1, parents: 1, attention: 0 });
  });
});
