import { parseEventDate } from '@core-src/utils/formatDate.js';
import { hasQualifier } from '@core/dateQualifiers.js';
import type { FamilyModel } from './family';

export interface Anniversary {
  key: string;
  type: 'Birth' | 'Death' | 'Marriage';
  personId: string | null;
  familyId: string | null;
  title: string;
  month: number;
  day: number;
  year: number;
  /** Days from today to the next time the date comes round. */
  inDays: number;
  /** How many years it will be then. */
  years: number;
}

const DAY = 86_400_000;

export function listAnniversaries(model: FamilyModel, today: Date, familyTitle: (id: string) => string): Anniversary[] {
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const out: Anniversary[] = [];
  const add = (type: Anniversary['type'], id: string, raw: string, title: string) => {
    if (!raw || hasQualifier(raw)) return;
    const date = parseEventDate(raw) as { year: number; month: number | null; day: number | null } | null;
    if (!date?.month || !date.day || date.month > 12 || date.day > 31) return;
    let year = today.getFullYear();
    let next = Date.UTC(year, date.month - 1, date.day);
    if (next < start) next = Date.UTC(year += 1, date.month - 1, date.day);
    out.push({
      key: `${type}:${id}`,
      type,
      personId: type === 'Marriage' ? null : id,
      familyId: type === 'Marriage' ? id : null,
      title,
      month: date.month,
      day: date.day,
      year: date.year,
      inDays: Math.round((next - start) / DAY),
      years: year - date.year,
    });
  };
  for (const person of model.people) {
    add('Birth', person.id, person.birth, person.name);
    add('Death', person.id, person.death, person.name);
  }
  for (const family of model.families) {
    if (family.partners.some((id) => model.person(id)?.masked)) continue;
    add('Marriage', family.id, family.marriage, familyTitle(family.id));
  }
  return out.sort((a, b) => a.inDays - b.inDays);
}
