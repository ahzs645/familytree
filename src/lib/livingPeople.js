/**
 * Who may still be alive, for anything that leaves the app.
 *
 * `isLiving` in privacy.js needs a birth date. Most trees lack many, and a
 * child nobody dated is exactly who should not end up on a public page. So a
 * missing year is estimated from the nearest dated relative, and somebody
 * nothing is known about counts as living.
 */
import { parseEventDate } from '../utils/formatDate.js';
import { gregorianDateText } from './genealogyDate.js';
import { readBoolean, readField, readRef } from './schema.js';

/** What to do with people without a birth date, most careful first. */
export const UNDATED_CHOICES = ['living', 'estimate', 'dead'];

const GENERATION = 28;
/** Lifetime assumed for a person of whom only the death is dated. */
const LIFETIME = 60;
const DEATH_EVENT = /(^|_)(Death|Burial|Cremation|Funeral|Probate|CauseOfDeath)$/;

const yearOf = (text) => (text ? parseEventDate(gregorianDateText(String(text)))?.year ?? null : null);

/**
 * @param {{ persons: any[], families?: any[], childRels?: any[], personEvents?: any[] }} tree
 *   all people, also those that stay out, since their dates help to estimate
 * @param {object} [options]
 * @param {number} [options.years] older than this counts as dead
 * @param {'living'|'estimate'|'dead'} [options.undated] people without a birth
 *   date: living unless relatives say otherwise; only if relatives' dates say
 *   so; or never
 * @returns {Set<string>} record names
 */
export function livingPersonIds({ persons, families = [], childRels = [], personEvents = [] }, { years = 110, undated = 'living', thisYear = new Date().getFullYear() } = {}) {
  const dead = new Set();
  const born = new Map();
  for (const person of persons) {
    const birth = yearOf(readField(person, ['cached_birthDate', 'birthDate', 'cached_birthYear'], ''));
    const deathText = readField(person, ['cached_deathDate', 'deathDate', 'cached_deathYear'], '');
    if (deathText || readBoolean(person, ['isDeceased'], false)) dead.add(person.recordName);
    if (birth != null) born.set(person.recordName, birth);
    else if (yearOf(deathText) != null) born.set(person.recordName, yearOf(deathText) - LIFETIME);
  }
  for (const event of personEvents) {
    const type = readRef(event.fields?.conclusionType) || readField(event, ['eventType', 'type'], '');
    if (DEATH_EVENT.test(type)) dead.add(readRef(event.fields?.person));
  }

  const known = undated === 'dead' ? born : spreadYears(born, relatives(families, childRels));
  return new Set(persons
    .map((person) => person.recordName)
    .filter((id) => !dead.has(id) && (known.has(id) ? thisYear - known.get(id) <= years : undated === 'living')));
}

/** For everyone, who is a parent, child or partner, and how many years later they were born. */
function relatives(families, childRels) {
  const near = new Map();
  const link = (a, b, years) => {
    if (!a || !b) return;
    if (!near.has(a)) near.set(a, []);
    if (!near.has(b)) near.set(b, []);
    near.get(a).push([b, years]);
    near.get(b).push([a, -years]);
  };
  const partners = new Map();
  for (const family of families) {
    const pair = [readRef(family.fields?.man), readRef(family.fields?.woman)];
    partners.set(family.recordName, pair);
    link(pair[0], pair[1], 0);
  }
  for (const relation of childRels) {
    for (const parent of partners.get(readRef(relation.fields?.family)) || []) link(parent, readRef(relation.fields?.child), GENERATION);
  }
  return near;
}

/** Everyone gets the year their nearest dated relative suggests; of several as near, the latest. */
function spreadYears(born, near) {
  const years = new Map(born);
  let edge = [...born.keys()];
  while (edge.length) {
    const next = new Map();
    for (const id of edge) {
      for (const [other, later] of near.get(id) || []) {
        if (!years.has(other)) next.set(other, Math.max(next.get(other) ?? -Infinity, years.get(id) + later));
      }
    }
    for (const [id, year] of next) years.set(id, year);
    edge = [...next.keys()];
  }
  return years;
}
