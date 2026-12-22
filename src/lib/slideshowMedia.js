import { readConclusionType, readRef } from './schema.js';

/**
 * The media attached to events of one type ("birth", "marriage"…). Media do
 * not say what they show; the events they are linked to do.
 *
 *   relations   MediaRelation records
 *   events      PersonEvent and FamilyEvent records
 */
export function mediaOfEventType(media, relations, events, type) {
  if (!type || type === 'all') return media;
  const wanted = type.toLowerCase();
  const matching = new Set(events
    .filter((event) => String(readConclusionType(event)).toLowerCase().includes(wanted))
    .map((event) => event.recordName));
  const shown = new Set(relations
    .filter((relation) => matching.has(readRef(relation.fields?.target)))
    .map((relation) => readRef(relation.fields?.media)));
  return media.filter((record) => shown.has(record.recordName));
}

/** 0…count-1, in order or shuffled. */
export function playOrder(count, shuffled = false, random = Math.random) {
  const order = Array.from({ length: count }, (_, index) => index);
  if (!shuffled) return order;
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
