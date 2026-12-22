/**
 * The open tree as the screens read it: people, families and what hangs off
 * them, linked and ready to look up. Built in one pass from the stored records
 * and rebuilt when they change; nothing here is written back.
 */
import { isLiving, isMarkedPrivate } from '@core/privacy.js';
import { buildPersonLineage } from '@core/personLineage.js';
import { readBoolean, readConclusionType, readField, readRef } from '@core/schema.js';
import { isPrimaryChildRelation } from '@core/childRelationshipTypes.js';
import { formatName, namePartsFromRecord, NAME_FORMAT } from '@core/nameFormat.js';
import { normalizeConclusionTypeId } from '@core/catalogs.js';
import { parseEventDate } from '@core-src/utils/formatDate.js';
import { NO_NAME, personSummary, sourceSummary } from '@core-src/models/index.js';
import { coordinatesByPlace } from '@core-src/components/places/placeCoordinates.js';
import { placeDisplayName } from '@core/eventPlaceEdit.js';
import type { TreeRecord } from './records';

export type Sex = 'male' | 'female' | 'unknown';
/** How names read: as recorded, with the father's name, or with three forefathers. */
export type NameStyle = 'recorded' | 'father' | 'lineage';

export interface Person {
  id: string;
  record: TreeRecord;
  name: string;
  /** Given name alone, for tight spaces. */
  shortName: string;
  sortName: string;
  named: boolean;
  sex: Sex;
  birth: string;
  death: string;
  birthYear: number | null;
  deathYear: number | null;
  deceased: boolean;
  living: boolean;
  /** Dates and details withheld because the person may be living. */
  masked: boolean;
  isPrivate: boolean;
  bookmarked: boolean;
  fatherId: string | null;
  motherId: string | null;
  /** The Arabic patrilineal chain, when one can be built. */
  lineage: string;
  searchText: string;
  thumbnail: string | null;
}

export interface Family {
  id: string;
  record: TreeRecord;
  husbandId: string | null;
  wifeId: string | null;
  partners: string[];
  children: string[];
  /** Children linked by adoption, fostering or marriage rather than birth. */
  otherChildren: Set<string>;
  marriage: string;
  bookmarked: boolean;
}

export interface LifeEvent {
  id: string;
  record: TreeRecord;
  kind: 'person' | 'family';
  /** Catalog id, such as "Birth" or "Marriage". */
  type: string;
  /** Wording stored in the file, for types outside the catalog. */
  typeLabel: string;
  date: string;
  year: number | null;
  placeId: string | null;
  personId: string | null;
  familyId: string | null;
  description: string;
  cause: string;
}

export interface Fact {
  id: string;
  record: TreeRecord;
  type: string;
  typeLabel: string;
  value: string;
  date: string;
  personId: string;
}

export interface Place {
  id: string;
  record: TreeRecord;
  name: string;
  latitude: number | null;
  longitude: number | null;
  events: LifeEvent[];
  bookmarked: boolean;
}

export interface Source {
  id: string;
  record: TreeRecord;
  title: string;
  date: string;
  text: string;
  bookmarked: boolean;
  /** Records citing this source. */
  targets: string[];
}

export interface Todo {
  id: string;
  record: TreeRecord;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string;
  done: boolean;
  targets: string[];
}

export interface FamilyOptions {
  nameStyle?: NameStyle;
  maskLiving?: boolean;
  unnamed?: string;
}

const EMPTY: readonly never[] = [];
const ARABIC = /[\u0600-\u06ff]/;
const DONE = new Set(['done', 'completed', 'complete', 'closed']);

const text = (record: TreeRecord, names: string | string[]) => String(readField(record, names, '' as never) ?? '').trim();

function sexOf(value: unknown): Sex {
  if (value === 0 || value === '0') return 'male';
  if (value === 1 || value === '1') return 'female';
  return 'unknown';
}

export const yearOf = (raw: string): number | null => (raw ? (parseEventDate(raw)?.year ?? null) : null);

function push<K, V>(map: Map<K, V[]>, key: K | null | undefined, value: V) {
  if (key == null) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export class FamilyModel {
  readonly people: Person[] = [];
  readonly families: Family[] = [];
  readonly events: LifeEvent[] = [];
  readonly facts: Fact[] = [];
  readonly places: Place[] = [];
  readonly sources: Source[] = [];
  readonly todos: Todo[] = [];
  readonly records = new Map<string, TreeRecord>();
  startPersonId: string | null = null;

  private personById = new Map<string, Person>();
  private familyById = new Map<string, Family>();
  private placeById = new Map<string, Place>();
  private sourceById = new Map<string, Source>();
  private parentFamilyIds = new Map<string, string[]>();
  private ownFamilyIds = new Map<string, string[]>();
  private eventsBySubject = new Map<string, LifeEvent[]>();
  private factsByPerson = new Map<string, Fact[]>();
  private notesBySubject = new Map<string, TreeRecord[]>();
  private sourcesByTarget = new Map<string, Source[]>();
  private todosByTarget = new Map<string, Todo[]>();
  private mediaByTarget = new Map<string, TreeRecord[]>();
  private alternateNames = new Map<string, TreeRecord[]>();

  constructor(all: TreeRecord[], options: FamilyOptions = {}) {
    const byType = new Map<string, TreeRecord[]>();
    for (const record of all) {
      this.records.set(record.recordName, record);
      push(byType, record.recordType, record);
    }
    const of = (type: string): readonly TreeRecord[] => byType.get(type) ?? EMPTY;

    this.readPeople(of('Person'), of('Family'), of('ChildRelation'), options);
    this.readFamilies(of('Family'), of('ChildRelation'));
    this.readPlaces(of('Place'), of('Coordinate'));
    this.readEvents(of('PersonEvent'), of('FamilyEvent'));
    this.readFacts(of('PersonFact'));
    this.readAttachments(of);
  }

  private readPeople(persons: readonly TreeRecord[], families: readonly TreeRecord[], relations: readonly TreeRecord[], options: FamilyOptions) {
    const { nameStyle = 'recorded', maskLiving = false, unnamed = '' } = options;
    const lineageById = buildPersonLineage(persons as never, families as never, relations as never) as unknown as Map<string, {
      fatherId: string | null; motherId: string | null; arabicPatrilinealName: string; lineageSearchText: string;
    }>;
    const recordById = new Map(persons.map((record) => [record.recordName, record]));
    const given = (id: string | null) => {
      const record = id ? recordById.get(id) : undefined;
      return record ? text(record, 'firstName') || text(record, 'cached_fullName').split(/\s+/)[0] || '' : '';
    };

    const chain = (id: string, length: number) => {
      const own = given(id);
      if (!own) return '';
      let out = own;
      let current = id;
      for (let i = 0; i < length; i += 1) {
        const father = lineageById.get(current)?.fatherId ?? null;
        const name = given(father);
        if (!father || !name) break;
        const female = sexOf(recordById.get(current)?.fields.gender?.value) === 'female';
        const arabic = ARABIC.test(name);
        out += ` ${female ? (arabic ? 'بنت' : 'bint') : (arabic ? 'بن' : 'bin')} ${name}`;
        current = father;
      }
      return out === own ? '' : out;
    };

    for (const record of persons) {
      const summary = personSummary(record as never) as unknown as { fullName: string; fullNameForSorting: string; thumbnail: string | null };
      const line = lineageById.get(record.recordName);
      const parts = namePartsFromRecord(record as never);
      const recorded = summary.fullName === NO_NAME ? '' : summary.fullName;
      const lineage = line?.arabicPatrilinealName ?? '';

      let name = recorded;
      if (recorded && nameStyle !== 'recorded') {
        const patronymic = chain(record.recordName, nameStyle === 'father' ? 1 : 3);
        if (patronymic) name = [patronymic, parts.last].filter(Boolean).join(' ');
      }
      const living = isLiving(record as never);
      const masked = maskLiving && living;
      const birth = masked ? '' : text(record, ['cached_birthDate', 'birthDate']);
      const death = masked ? '' : text(record, ['cached_deathDate', 'deathDate']);

      const person: Person = {
        id: record.recordName,
        record,
        name: name || lineage || unnamed || NO_NAME,
        shortName: parts.first || recorded.split(/\s+/)[0] || lineage || unnamed || NO_NAME,
        sortName: recorded ? formatName(parts, NAME_FORMAT.FIRST_MIDDLE_LAST as never) || recorded : lineage,
        named: Boolean(recorded),
        sex: sexOf(record.fields.gender?.value),
        birth,
        death,
        birthYear: yearOf(birth),
        deathYear: yearOf(death),
        deceased: Boolean(death) || readBoolean(record, 'isDeceased'),
        living,
        masked,
        isPrivate: isMarkedPrivate(record as never),
        bookmarked: readBoolean(record, 'isBookmarked'),
        fatherId: line?.fatherId ?? null,
        motherId: line?.motherId ?? null,
        lineage,
        searchText: [recorded, line?.lineageSearchText, parts.first, parts.middle, parts.last].filter(Boolean).join(' '),
        thumbnail: summary.thumbnail,
      };
      this.people.push(person);
      this.personById.set(person.id, person);
      if (!this.startPersonId && readBoolean(record, 'isStartPerson')) this.startPersonId = person.id;
    }
  }

  private readFamilies(families: readonly TreeRecord[], relations: readonly TreeRecord[]) {
    for (const record of families) {
      const husbandId = readRef(record.fields.man);
      const wifeId = readRef(record.fields.woman);
      const family: Family = {
        id: record.recordName,
        record,
        husbandId: husbandId && this.personById.has(husbandId) ? husbandId : null,
        wifeId: wifeId && this.personById.has(wifeId) ? wifeId : null,
        partners: [husbandId, wifeId].filter((id): id is string => Boolean(id && this.personById.has(id))),
        children: [],
        otherChildren: new Set(),
        marriage: text(record, ['cached_marriageDate', 'marriageDate']),
        bookmarked: readBoolean(record, 'isBookmarked'),
      };
      this.families.push(family);
      this.familyById.set(family.id, family);
      for (const partner of family.partners) push(this.ownFamilyIds, partner, family.id);
    }

    const order = new Map<string, number>();
    for (const relation of relations) {
      const family = this.familyById.get(readRef(relation.fields.family) ?? '');
      const childId = readRef(relation.fields.child);
      if (!family || !childId || !this.personById.has(childId) || family.children.includes(childId)) continue;
      family.children.push(childId);
      if (!isPrimaryChildRelation(relation as never)) family.otherChildren.add(childId);
      push(this.parentFamilyIds, childId, family.id);
      const position = Number(relation.fields.order?.value);
      if (Number.isFinite(position)) order.set(`${family.id} ${childId}`, position);
    }
    // Eldest first where birth years are known; otherwise the recorded order.
    for (const family of this.families) {
      const rank = new Map(family.children.map((id, index) => [id, order.get(`${family.id} ${id}`) ?? index]));
      family.children.sort((a, b) => {
        const ya = this.personById.get(a)?.birthYear;
        const yb = this.personById.get(b)?.birthYear;
        if (ya != null && yb != null && ya !== yb) return ya - yb;
        return rank.get(a)! - rank.get(b)!;
      });
    }
  }

  private readPlaces(places: readonly TreeRecord[], coordinates: readonly TreeRecord[]) {
    const positions = coordinatesByPlace(coordinates as never, places as never) as unknown as Map<string, { latitude: number; longitude: number }>;
    for (const record of places) {
      const position = positions.get(record.recordName);
      const place: Place = {
        id: record.recordName,
        record,
        name: placeDisplayName(record),
        latitude: position?.latitude ?? null,
        longitude: position?.longitude ?? null,
        events: [],
        bookmarked: readBoolean(record, 'isBookmarked'),
      };
      this.places.push(place);
      this.placeById.set(place.id, place);
    }
  }

  private readEvents(personEvents: readonly TreeRecord[], familyEvents: readonly TreeRecord[]) {
    for (const record of [...personEvents, ...familyEvents]) {
      const kind = record.recordType === 'FamilyEvent' ? 'family' : 'person';
      const typeRef = record.fields.conclusionType?.value ?? record.fields.eventType?.value;
      const date = text(record, ['date', 'cached_dateAsDate']);
      const event: LifeEvent = {
        id: record.recordName,
        record,
        kind,
        type: normalizeConclusionTypeId(typeRef),
        typeLabel: String(readConclusionType(record as never) ?? ''),
        date,
        year: yearOf(date),
        placeId: readRef(record.fields.place) ?? readRef(record.fields.assignedPlace),
        personId: kind === 'person' ? readRef(record.fields.person) : null,
        familyId: kind === 'family' ? readRef(record.fields.family) : null,
        description: text(record, ['description', 'userDescription']),
        cause: text(record, 'cause'),
      };
      this.events.push(event);
      push(this.eventsBySubject, event.personId ?? event.familyId, event);
      if (event.placeId) this.placeById.get(event.placeId)?.events.push(event);
    }
  }

  private readFacts(facts: readonly TreeRecord[]) {
    for (const record of facts) {
      const personId = readRef(record.fields.person);
      if (!personId) continue;
      const fact: Fact = {
        id: record.recordName,
        record,
        type: normalizeConclusionTypeId(record.fields.conclusionType?.value ?? record.fields.type?.value),
        typeLabel: String(readConclusionType(record as never) ?? ''),
        value: text(record, ['description', 'value', 'text']),
        date: text(record, 'date'),
        personId,
      };
      this.facts.push(fact);
      push(this.factsByPerson, personId, fact);
    }
  }

  private readAttachments(of: (type: string) => readonly TreeRecord[]) {
    for (const record of of('Source')) {
      const summary = sourceSummary(record as never) as unknown as { title: string; date: string | null; text: string; bookmarked: boolean };
      const source: Source = {
        id: record.recordName,
        record,
        title: String(summary.title ?? '').trim(),
        date: String(summary.date ?? ''),
        text: summary.text,
        bookmarked: summary.bookmarked,
        targets: [],
      };
      this.sources.push(source);
      this.sourceById.set(source.id, source);
    }
    for (const relation of of('SourceRelation')) {
      const source = this.sourceById.get(readRef(relation.fields.source) ?? '');
      const target = readRef(relation.fields.target);
      if (!source || !target) continue;
      source.targets.push(target);
      push(this.sourcesByTarget, target, source);
    }

    const todoById = new Map<string, Todo>();
    for (const record of of('ToDo')) {
      const status = text(record, 'status') || 'Open';
      const todo: Todo = {
        id: record.recordName,
        record,
        title: text(record, ['title', 'name']),
        description: text(record, ['description', 'text']),
        status,
        priority: text(record, 'priority') || 'Normal',
        dueDate: text(record, 'dueDate'),
        done: DONE.has(status.toLowerCase()),
        targets: [],
      };
      this.todos.push(todo);
      todoById.set(todo.id, todo);
    }
    for (const relation of of('ToDoRelation')) {
      const todo = todoById.get(readRef(relation.fields.todo) ?? '');
      const target = readRef(relation.fields.target);
      if (!todo || !target) continue;
      todo.targets.push(target);
      push(this.todosByTarget, target, todo);
    }

    for (const note of of('Note')) {
      const subjects = new Set([readRef(note.fields.person), readRef(note.fields.family), readRef(note.fields.target)]);
      for (const subject of subjects) push(this.notesBySubject, subject, note);
    }
    for (const relation of of('MediaRelation')) {
      const media = this.records.get(readRef(relation.fields.media) ?? '');
      if (media) push(this.mediaByTarget, readRef(relation.fields.target), media);
    }
    for (const record of of('AdditionalName')) push(this.alternateNames, readRef(record.fields.person), record);
  }

  // -- Lookups --

  person(id: string | null | undefined): Person | undefined {
    return id ? this.personById.get(id) : undefined;
  }

  family(id: string | null | undefined): Family | undefined {
    return id ? this.familyById.get(id) : undefined;
  }

  place(id: string | null | undefined): Place | undefined {
    return id ? this.placeById.get(id) : undefined;
  }

  source(id: string | null | undefined): Source | undefined {
    return id ? this.sourceById.get(id) : undefined;
  }

  /** Families this person was born or adopted into. */
  parentFamilies(id: string): Family[] {
    return (this.parentFamilyIds.get(id) ?? []).map((family) => this.familyById.get(family)!);
  }

  /** Families this person is a partner in, earliest marriage first. */
  ownFamilies(id: string): Family[] {
    return (this.ownFamilyIds.get(id) ?? []).map((family) => this.familyById.get(family)!)
      .sort((a, b) => (yearOf(a.marriage) ?? 9999) - (yearOf(b.marriage) ?? 9999));
  }

  partnerIn(family: Family, id: string): Person | undefined {
    return this.person(family.partners.find((partner) => partner !== id));
  }

  children(id: string): Person[] {
    const ids = new Set(this.ownFamilies(id).flatMap((family) => family.children));
    return [...ids].map((child) => this.personById.get(child)!);
  }

  siblings(id: string): Person[] {
    const ids = new Set(this.parentFamilies(id).flatMap((family) => family.children));
    ids.delete(id);
    return [...ids].map((sibling) => this.personById.get(sibling)!);
  }

  eventsOf(id: string): LifeEvent[] {
    return [...(this.eventsBySubject.get(id) ?? [])];
  }

  factsOf(id: string): Fact[] {
    return this.factsByPerson.get(id) ?? [];
  }

  notesOf(id: string): TreeRecord[] {
    return this.notesBySubject.get(id) ?? [];
  }

  sourcesOf(id: string): Source[] {
    return [...new Set(this.sourcesByTarget.get(id) ?? [])];
  }

  todosOf(id: string): Todo[] {
    return this.todosByTarget.get(id) ?? [];
  }

  mediaOf(id: string): TreeRecord[] {
    return this.mediaByTarget.get(id) ?? [];
  }

  alternateNamesOf(id: string): TreeRecord[] {
    return this.alternateNames.get(id) ?? [];
  }

  familyTitle(family: Family, separator: string, unnamed: string): string {
    return family.partners.map((id) => this.personById.get(id)!.name).join(separator) || unnamed;
  }

  /** The start person, or whoever has the most descendants. */
  defaultPersonId(): string | null {
    if (this.startPersonId) return this.startPersonId;
    let best: string | null = this.people[0]?.id ?? null;
    let bestCount = -1;
    for (const person of this.people) {
      if (person.fatherId || person.motherId) continue;
      const count = this.descendantCount(person.id);
      if (count > bestCount) {
        best = person.id;
        bestCount = count;
      }
    }
    return best;
  }

  descendantCount(id: string): number {
    const seen = new Set<string>([id]);
    const stack = [id];
    while (stack.length) {
      for (const family of this.ownFamilyIds.get(stack.pop()!) ?? []) {
        for (const child of this.familyById.get(family)!.children) {
          if (!seen.has(child)) {
            seen.add(child);
            stack.push(child);
          }
        }
      }
    }
    return seen.size - 1;
  }

  ancestorCount(id: string): number {
    const seen = new Set<string>([id]);
    const stack = [id];
    while (stack.length) {
      for (const family of this.parentFamilyIds.get(stack.pop()!) ?? []) {
        for (const parent of this.familyById.get(family)!.partners) {
          if (!seen.has(parent)) {
            seen.add(parent);
            stack.push(parent);
          }
        }
      }
    }
    return seen.size - 1;
  }
}
