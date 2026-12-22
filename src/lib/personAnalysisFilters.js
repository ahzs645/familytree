/**
 * The queues of the Person analysis page, over the rows of
 * `loadResearchCompleteness`.
 *
 * `attention` is for records that contradict themselves: impossible dates, a
 * link to someone who is not there, a probable duplicate. A missing date or
 * source is work still to do and has its own queue; counting it here flagged
 * every single person in a tree without sources.
 */
export const ANALYSIS_FILTERS = {
  attention: (row) => ageProblems(row).length > 0 || row.orphanedRelationships > 0 || row.duplicateRisk === 'High',
  impossible: (row) => ageProblems(row).length > 0,
  orphaned: (row) => row.orphanedRelationships > 0,
  duplicates: (row) => row.duplicateRisk !== 'Low',
  'missing-dates': (row) => row.missingDates.length > 0,
  unsourced: (row) => row.sourceState !== 'Supported',
  unplaced: (row) => row.unplacedEvents > 0,
  parents: (row) => row.parentCount === 0,
  all: () => true,
};

export function analysisCounts(rows) {
  return Object.fromEntries(Object.entries(ANALYSIS_FILTERS).map(([id, test]) => [id, rows.filter(test).length]));
}

/**
 * What is wrong with one row, as `{ key, type?, count? }` for the page to put
 * into words: `loadResearchCompleteness` describes problems in English.
 */
export function analysisProblems(row) {
  const problems = ageProblems(row).map((issue) => {
    if (issue === 'Death before birth') return { key: 'deathBeforeBirth' };
    if (issue.startsWith('Lifespan')) return { key: 'over120' };
    const [, type, side] = issue.match(/^(.*) (before birth|after death)$/) || [];
    return { key: side === 'after death' ? 'afterDeath' : 'beforeBirth', type: type || issue };
  });
  if (row.orphanedRelationships) problems.push({ key: 'brokenLinks', count: row.orphanedRelationships });
  if (row.duplicateRisk !== 'Low') problems.push({ key: row.duplicateRisk === 'High' ? 'duplicate' : 'sameName' });
  return problems;
}

/** Broken child links arrive in the same list; they are not about ages. */
function ageProblems(row) {
  return row.impossibleAgeIssues.filter((issue) => !issue.startsWith('Child relation '));
}
