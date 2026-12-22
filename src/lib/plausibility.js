/**
 * Rule-based data quality checks. Each rule yields warnings of shape
 * { rule, severity, recordName, recordType, message }.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { refToRecordName } from './recordRef.js';
import { compareIssues, makeValidationIssue } from './validationIssues.js';
import { personSummary } from '../models/index.js';
import { gregorianDateText } from './genealogyDate.js';
import { getCurrentLocalization } from './i18n.js';
import { localizeNoName } from './personDisplayName.js';
import { translate } from './translate.js';

function parseDate(s) {
  if (!s) return null;
  const m = gregorianDateText(s).match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!m) return null;
  return new Date(parseInt(m[1], 10), parseInt(m[2] || '1', 10) - 1, parseInt(m[3] || '1', 10));
}
function yearOf(s) {
  const m = gregorianDateText(s).match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

export const PLAUSIBILITY_ANALYZERS = Object.freeze([
  { id: 'death-before-birth', label: 'Death before birth', defaultEnabled: true },
  { id: 'lifespan-over-120', label: 'Lifespan over N years', defaultEnabled: true, threshold: 'maxLifespan' },
  { id: 'birth-year-suspicious', label: 'Birth year before 1000', defaultEnabled: true },
  { id: 'marriage-too-young', label: 'Marriage under age N', defaultEnabled: true, threshold: 'minMarriageAge' },
  { id: 'parent-too-young', label: 'Parent under age N', defaultEnabled: true, threshold: 'minParentAge' },
  { id: 'parent-too-old', label: 'Parent over age N', defaultEnabled: true, threshold: 'maxParentAge' },
  { id: 'child-after-parent-death', label: 'Child born after parent death', defaultEnabled: true },
  { id: 'event-outside-lifespan', label: 'Event before birth / after death', defaultEnabled: true },
  { id: 'birth-order-mismatch', label: 'Children birth order vs dates', defaultEnabled: true },
]);

const DEFAULT_PLAUSIBILITY_CONFIG = Object.freeze({
  enabled: {
    'death-before-birth': true,
    'lifespan-over-120': true,
    'birth-year-suspicious': true,
    'marriage-too-young': true,
    'parent-too-young': true,
    'parent-too-old': true,
    'child-after-parent-death': true,
    'event-outside-lifespan': true,
    'birth-order-mismatch': true,
  },
  thresholds: {
    maxLifespan: 120,
    minMarriageAge: 12,
    minParentAge: 12,
    maxParentAge: 70,
  },
});

function resolveConfig(config) {
  const base = DEFAULT_PLAUSIBILITY_CONFIG;
  return {
    enabled: { ...base.enabled, ...(config?.enabled || {}) },
    thresholds: { ...base.thresholds, ...(config?.thresholds || {}) },
  };
}

export async function runPlausibilityChecks(config) {
  const { enabled, thresholds } = resolveConfig(config);
  const db = getAppDataClient().records;
  const persons = (await db.query('Person', { limit: 100000 })).records;
  const families = (await db.query('Family', { limit: 100000 })).records;
  const childRels = (await db.query('ChildRelation', { limit: 100000 })).records;
  const needEvents = enabled['event-outside-lifespan'];
  const personEvents = needEvents ? (await db.query('PersonEvent', { limit: 100000 })).records : [];

  const personById = new Map(persons.map((p) => [p.recordName, p]));
  const eventsByPerson = new Map();
  if (needEvents) {
    for (const ev of personEvents) {
      const pid = refToRecordName(ev.fields?.person?.value);
      if (!pid) continue;
      if (!eventsByPerson.has(pid)) eventsByPerson.set(pid, []);
      eventsByPerson.get(pid).push(ev);
    }
  }
  const warnings = [];

  for (const p of persons) {
    const f = p.fields || {};
    const by = yearOf(f.cached_birthDate?.value);
    const dy = yearOf(f.cached_deathDate?.value);
    if (enabled['death-before-birth'] && by && dy && dy < by) {
      warnings.push(rule('death-before-birth', 'high', p, 'deathBeforeBirth', { birth: by, death: dy }));
    }
    if (enabled['lifespan-over-120'] && by && dy && dy - by > thresholds.maxLifespan) {
      warnings.push(rule('lifespan-over-120', 'medium', p, 'lifespan', { age: dy - by }));
    }
    if (enabled['birth-year-suspicious'] && by && by < 1000) {
      warnings.push(rule('birth-year-suspicious', 'low', p, 'birthYear', { birth: by }));
    }
    if (needEvents && (by || dy)) {
      for (const ev of eventsByPerson.get(p.recordName) || []) {
        const ey = yearOf(ev.fields?.date?.value);
        if (!ey) continue;
        if (by && ey < by - 1) {
          warnings.push(rule('event-outside-lifespan', 'medium', p, 'eventBeforeBirth', { year: ey, birth: by }));
        } else if (dy && ey > dy + 1) {
          warnings.push(rule('event-outside-lifespan', 'medium', p, 'eventAfterDeath', { year: ey, death: dy }));
        }
      }
    }
  }

  for (const fam of families) {
    const manId = refToRecordName(fam.fields?.man?.value);
    const womanId = refToRecordName(fam.fields?.woman?.value);
    const man = personById.get(manId);
    const woman = personById.get(womanId);
    const my = yearOf(fam.fields?.cached_marriageDate?.value);

    if (my && enabled['marriage-too-young']) {
      for (const p of [man, woman]) {
        if (!p) continue;
        const by = yearOf(p.fields?.cached_birthDate?.value);
        if (by && my - by < thresholds.minMarriageAge) {
          warnings.push(rule('marriage-too-young', 'high', p, my < by ? 'marriedBeforeBirth' : 'marriedYoung', { age: my - by, year: my, birth: by }));
        }
      }
    }

    const rels = childRels.filter((r) => refToRecordName(r.fields?.family?.value) === fam.recordName);

    if (enabled['birth-order-mismatch'] && rels.length > 1) {
      const ordered = rels
        .map((r) => ({ order: r.fields?.order?.value ?? 0, child: personById.get(refToRecordName(r.fields?.child?.value)) }))
        .filter((entry) => entry.child)
        .sort((a, b) => a.order - b.order);
      for (let i = 1; i < ordered.length; i++) {
        const prevY = yearOf(ordered[i - 1].child.fields?.cached_birthDate?.value);
        const curY = yearOf(ordered[i].child.fields?.cached_birthDate?.value);
        if (prevY && curY && curY < prevY) {
          warnings.push(rule('birth-order-mismatch', 'low', ordered[i].child, 'birthOrder', { birth: curY, sibling: prevY }));
        }
      }
    }

    for (const rel of rels) {
      const childId = refToRecordName(rel.fields?.child?.value);
      const child = personById.get(childId);
      if (!child) continue;
      const cby = yearOf(child.fields?.cached_birthDate?.value);
      if (!cby) continue;
      for (const parent of [man, woman]) {
        if (!parent) continue;
        const pby = yearOf(parent.fields?.cached_birthDate?.value);
        const pdy = yearOf(parent.fields?.cached_deathDate?.value);
        if (enabled['parent-too-young'] && pby && cby - pby < thresholds.minParentAge) {
          warnings.push(rule('parent-too-young', 'high', parent, cby < pby ? 'childBeforeParent' : 'parentAge', { age: cby - pby, child: nameOf(child) }));
        }
        if (enabled['parent-too-old'] && pby && cby - pby > thresholds.maxParentAge) {
          warnings.push(rule('parent-too-old', 'medium', parent, 'parentAge', { age: cby - pby, child: nameOf(child) }));
        }
        if (enabled['child-after-parent-death'] && pdy && cby > pdy + 1) {
          warnings.push(rule('child-after-parent-death', 'high', parent, 'childAfterDeath', { years: cby - pdy, child: nameOf(child) }));
        }
      }
    }
  }

  return warnings.sort(compareIssues);
}

function nameOf(person) {
  return localizeNoName(personSummary(person)?.fullName || '');
}

/** What an issue says without naming the person: "Died in 1890, before being born in 1901". */
export function plausibilityText(issue, localization = getCurrentLocalization()) {
  const { key, params } = issue.details;
  return translate(`plausibility.message.${key}`, params, { localization });
}

function rule(id, severity, record, key, params) {
  const details = { key, params, name: nameOf(record) };
  return makeValidationIssue({
    scope: 'plausibility',
    code: id,
    severity,
    recordName: record.recordName,
    recordType: record.recordType,
    message: `${details.name}: ${plausibilityText({ details })}`,
    details,
  });
}
