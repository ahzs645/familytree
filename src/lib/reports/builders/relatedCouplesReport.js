/**
 * MARRIAGES BETWEEN RELATIVES — couples with a recorded common ancestor.
 *
 * The fixed sentences are translated whole by localizeReport.js, which splits
 * a line at its first colon to find a label. Keep colons out of them.
 */
import { formatInteger, getCurrentLocalization } from '../../i18n.js';
import { buildKinshipGraph, findRelatedCouples, joinKinshipNames, routeNames } from '../../kinship/index.js';
import { MILK_KINSHIP_RECORD_TYPE } from '../../milkKinship.js';
import { block, emptyReport } from '../ast.js';
import { formatCoefficient, getAppDataClient, isRecordVisibleInReport, nameOf, personSummary, reportPrivacyPolicy } from './_helpers.js';

export async function buildRelatedCouplesReport(options = {}) {
  const localization = options.localization || getCurrentLocalization();
  const db = getAppDataClient().records;
  const [persons, families, childRelations, milkKinships] = await Promise.all(
    ['Person', 'Family', 'ChildRelation', MILK_KINSHIP_RECORD_TYPE]
      .map(async (type) => (await db.query(type, { limit: 100000 })).records || [])
  );
  const policy = await reportPrivacyPolicy();
  const graph = buildKinshipGraph(
    { persons, families, childRelations, milkKinships },
    { isVisible: (record) => isRecordVisibleInReport(record, policy) }
  );
  const personById = new Map(persons.map((person) => [person.recordName, person]));
  const name = (id) => nameOf(personSummary(personById.get(id)));
  const relation = (routes) => joinKinshipNames(routeNames(routes, localization), localization);
  const { examined, related, milk } = findRelatedCouples(graph);

  const report = emptyReport('Marriages Between Relatives');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`Couples examined: ${formatInteger(examined, localization)}`));
  report.blocks.push(block.paragraph(`Related couples: ${formatInteger(related.length, localization)}`));
  if (related.length) {
    report.blocks.push(block.table(
      ['Husband', 'Wife', 'Wife’s Relationship to Husband', 'Common Ancestors', 'Children’s Inbreeding Coefficient (F)'],
      related.map((couple) => [
        name(couple.man),
        name(couple.woman),
        relation(couple.routes),
        joinKinshipNames(couple.commonAncestors.map(name), localization),
        formatCoefficient(couple.inbreeding),
      ])
    ));
  } else {
    report.blocks.push(block.paragraph('No couples with a recorded common ancestor were found.'));
  }
  if (milk.length) {
    report.blocks.push(block.title('Milk Kinship Between Spouses', 2));
    report.blocks.push(block.paragraph('Milk kinship is recorded between these spouses. It is listed for information and does not change the coefficient.'));
    report.blocks.push(block.table(
      ['Husband', 'Wife', 'Wife’s Relationship to Husband'],
      milk.map((couple) => [name(couple.man), name(couple.woman), relation(couple.routes)])
    ));
  }
  report.blocks.push(block.title('About These Figures', 2));
  report.blocks.push(block.list([
    'Only blood ties count. Adoptive, step and foster links are left out.',
    'The coefficients are lower bounds. Ancestors who are missing from the tree, or hidden as private, could make a couple more closely related than shown.',
    'This report describes what is recorded in the tree. It is not medical or religious advice.',
  ]));
  return report;
}
