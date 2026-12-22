export const TASK_META_KEY = 'familySearchTasks';

/** Kinds of to-do. Their names are settingsPage.connections.tasks.*. */
export const TASK_TYPES = ['match-review', 'record-match-review', 'picture-review', 'ordinance-review', 'sync-review'];

/** Some kinds may only be used after agreeing to a FamilySearch policy. */
export const POLICY_FOR_TASK = { 'picture-review': 'memories', 'ordinance-review': 'ordinances' };

/** The eleven panes this page used to have, for links that still name one. */
const PANES = {
  matches: { view: 'people', filter: 'unmatched' },
  'auto-matches': { view: 'todo', type: 'match-review' },
  'record-matches': { view: 'todo', type: 'record-match-review' },
  ordinances: { view: 'todo', type: 'ordinance-review' },
  memories: { view: 'todo', type: 'picture-review' },
  discussions: { view: 'todo', type: 'record-match-review' },
  'change-history': { view: 'todo', type: 'sync-review' },
  records: { view: 'todo', type: 'record-match-review' },
  'further-information': { view: 'news' },
  statistics: { view: 'todo' },
};

export function placeForPane(pane) {
  return { view: 'people', filter: '', type: '', ...PANES[pane] };
}
