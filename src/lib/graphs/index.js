/**
 * The app's data graphs without a screen: for reports, books and exports.
 *
 * Everything here runs in a worker or in Node. It pulls in graph-kit, so import
 * it lazily from code that the start of the app loads.
 */
import { figureArtwork } from '@ahzs645/graph-kit/report';
import { resolveLocalization } from '../i18n.js';
import { isVisibleRecord, maskLivingDetails } from '../privacy.js';
import { refToRecordName } from '../recordRef.js';
import { STATISTICS, familyStatistic } from './familyStatistics.js';
import { graphSpec, graphTable } from './spec.js';
import { graphFromStatistic } from './statisticGraphs.js';
import { GRAPH_THEMES } from './theme.js';

export { STATISTICS };

/** Draw a plain graph (see spec.js). `measure(text, size)` fits labels to a known font. */
export function drawGraph(graph, { measure, ...options }) {
  const spec = graphSpec(graph, options);
  return { spec, ...figureArtwork(spec, measure && { measure }) };
}

/**
 * One statistic of a tree as a finished picture with its table, or null when
 * the tree has nothing to show for it.
 *
 * @param {string} name one of STATISTICS
 * @param {object} records what loadGenealogyMetricRecords() returns
 * @param {object} [options]
 * @param {object} [options.localization] language, direction and digits; its catalog must be loaded (loadCatalog)
 * @param {'light'|'dark'|'print'|object} [options.theme]
 * @param {number} [options.width]
 * @param {number} [options.height] graphs made of rows take the height they need
 * @param {boolean} [options.heading] draw the title and the note into the picture
 * @param {object} [options.privacy] a policy from privacy.js: who may be counted. Always pass it for a file that leaves the app
 * @returns {null | { name, title, note, provisional, table: { columns, rows, text }, spec, svg, width, height }}
 */
export function statisticGraph(name, records, { localization, theme = 'print', width = 720, height, heading = true, privacy, ...options } = {}) {
  const language = resolveLocalization(localization);
  const model = familyStatistic(name, privacy ? permittedRecords(records, privacy) : records, language);
  if (!model) return null;
  const graph = graphFromStatistic(model, language);
  const colors = typeof theme === 'string' ? GRAPH_THEMES[theme] || GRAPH_THEMES.print : theme;
  const { spec, svg, ...size } = drawGraph(graph, { ...options, theme: colors, localization: language, width, height, heading });
  return { name, title: graph.title, note: graph.note, provisional: graph.provisional, table: graphTable(graph, language), spec, svg, width: size.width, height: size.height };
}

const permitted = new WeakMap();

/** The same records without what the policy hides. */
export function permittedRecords(records, policy) {
  if (!permitted.has(records)) permitted.set(records, new Map());
  const done = permitted.get(records);
  const key = JSON.stringify(policy);
  if (!done.has(key)) {
    const visible = (list) => (list || []).filter((record) => isVisibleRecord(record, policy));
    const persons = visible(records.persons).map((person) => maskLivingDetails(person, policy));
    const people = new Set(persons.map((person) => person.recordName));
    const families = visible(records.families);
    const known = new Set(families.map((family) => family.recordName));
    const about = (list, field, ids) => visible(list).filter((record) => ids.has(refToRecordName(record.fields?.[field]?.value)));
    done.set(key, {
      persons,
      families,
      places: visible(records.places),
      childRelations: about(about(records.childRelations, 'child', people), 'family', known),
      personEvents: about(records.personEvents, 'person', people),
      familyEvents: about(records.familyEvents, 'family', known),
      facts: about(records.facts, 'person', people),
    });
  }
  return done.get(key);
}
