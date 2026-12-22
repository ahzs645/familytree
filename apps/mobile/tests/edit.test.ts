import { beforeEach, describe, expect, it } from 'vitest';
import * as edit from '../src/data/edit';
import { FamilyModel } from '../src/data/family';
import { getLocalDatabase } from '../src/data/LocalDatabase';
import * as library from '../src/data/treeLibrary';
import { sampleDataset } from './fixtures';
import { memoryDrivers } from './nodeDriver';

const VALUES: edit.PersonValues = {
  namePrefix: '', firstName: 'Lina', nameMiddle: '', lastName: 'Olive', nameSuffix: '', gender: 1, isDeceased: false, isPrivate: false, isStartPerson: false,
};

const model = async () => new FamilyModel(await getLocalDatabase().getAllRecords());
const changes = async (target: string) => (await getLocalDatabase().getAllRecords())
  .filter((record) => record.recordType === 'ChangeLogEntry' && String(record.fields.target?.value).startsWith(`${target}---`))
  .map((record) => record.fields.changeType?.value);

beforeEach(async () => {
  library.useDriversForTesting(memoryDrivers());
  await library.createTree('Olive', sampleDataset());
});

describe('editing people', () => {
  it('adds a child to the named partner and logs it', async () => {
    const id = await edit.createPerson(VALUES, { relation: 'child', personId: 'salim', partnerId: 'mona' }, { birth: '1961' });
    const tree = await model();
    expect(tree.person(id)).toMatchObject({ name: 'Lina Olive', sex: 'female', birthYear: 1961, fatherId: 'salim', motherId: 'mona' });
    expect(tree.eventsOf(id)[0]).toMatchObject({ type: 'Birth', date: '1961' });
    expect(await changes(id)).toContain('Add');
  });

  it('adds parents, partners and siblings', async () => {
    const mother = await edit.createPerson(VALUES, { relation: 'parent', personId: 'yusuf' });
    const partner = await edit.createPerson({ ...VALUES, firstName: 'Dana' }, { relation: 'spouse', personId: 'yusuf' });
    const sister = await edit.createPerson({ ...VALUES, firstName: 'Sara' }, { relation: 'sibling', personId: 'yusuf' });
    const tree = await model();
    expect(tree.person('yusuf')).toMatchObject({ fatherId: 'omar', motherId: mother });
    expect(tree.partnerIn(tree.ownFamilies('yusuf')[0]!, 'yusuf')?.id).toBe(partner);
    expect(tree.siblings('yusuf').map((person) => person.id)).toEqual([sister]);
  });

  it('keeps fields it does not know and only one start person', async () => {
    const db = getLocalDatabase();
    const before = (await db.getRecord('omar'))!;
    await db.saveRecord({ ...before, fields: { ...before.fields, familySearchID: { value: 'X-1', type: 'STRING' } } });
    await edit.updatePerson('omar', { ...VALUES, firstName: 'عُمر', lastName: 'الزيتوني', gender: 0, isStartPerson: true });
    const after = (await db.getRecord('omar'))!;
    expect(after.fields.familySearchID?.value).toBe('X-1');
    expect(after.fields.isDeceased).toBeUndefined();
    expect((await model()).startPersonId).toBe('omar');
    expect((await db.getRecord('salim'))!.fields.isStartPerson?.value).toBe(false);
  });

  it('deletes a person but keeps the children in their family', async () => {
    await edit.deletePerson('omar');
    const tree = await model();
    expect(tree.person('omar')).toBeUndefined();
    expect(tree.person('yusuf')).toBeDefined();
  });

  it('refuses to change a locked record', async () => {
    const db = getLocalDatabase();
    const record = (await db.getRecord('omar'))!;
    await db.saveRecord({ ...record, fields: { ...record.fields, isLocked: { value: true, type: 'BOOLEAN' } } });
    await expect(edit.deletePerson('omar')).rejects.toBeInstanceOf(edit.LockedError);
  });

  it('takes a child out of a family and drops a union that says nothing', async () => {
    await edit.removeFromFamily('f2', 'ziad');
    expect((await model()).family('f2')?.children).toEqual(['omar']);
    await edit.removeFromFamily('f4', 'yusuf');
    const tree = await model();
    expect(tree.family('f4')).toBeUndefined();
    expect(tree.person('yusuf')).toBeDefined();
  });
});

describe('editing events', () => {
  const birth = { ...edit.EMPTY_EVENT, kind: 'person' as const, subjectId: 'ziad', type: 'Birth' };

  it('keeps the dates shown in lists in step with the events', async () => {
    const id = await edit.saveEvent({ ...birth, date: '3 MAY 1955', newPlace: 'Springfield' });
    let tree = await model();
    expect(tree.person('ziad')?.birthYear).toBe(1955);
    expect(tree.place(tree.eventsOf('ziad')[0]!.placeId)?.name).toBe('Springfield');
    await edit.saveEvent({ ...birth, id, date: '1956', placeId: tree.eventsOf('ziad')[0]!.placeId });
    tree = await model();
    expect(tree.person('ziad')?.birthYear).toBe(1956);
    expect(tree.places).toHaveLength(1);
    await edit.deleteEvent(id);
    tree = await model();
    expect(tree.person('ziad')?.birthYear).toBeNull();
    expect(tree.eventsOf('ziad')).toEqual([]);
  });

  it('marks a person with a death event as deceased', async () => {
    await edit.saveEvent({ ...birth, type: 'Death', date: '' });
    expect((await model()).person('ziad')).toMatchObject({ deceased: true, death: '' });
  });

  it('records a marriage on the family', async () => {
    await edit.saveEvent({ ...birth, kind: 'family', subjectId: 'f2', type: 'Marriage', date: '1948' });
    expect((await model()).family('f2')?.marriage).toBe('1948');
  });
});

describe('to-dos', () => {
  it('creates, finishes and deletes a to-do about a person', async () => {
    await edit.saveTodo({ title: 'Find the birth record', description: '', priority: 'High', status: 'Open', dueDate: '', targetId: 'ziad' });
    let [todo] = (await model()).todosOf('ziad');
    expect(todo).toMatchObject({ title: 'Find the birth record', priority: 'High', done: false });
    await edit.setTodoDone(todo!.id, true);
    [todo] = (await model()).todosOf('ziad');
    expect(todo?.done).toBe(true);
    await edit.deleteTodo(todo!.id);
    expect((await model()).todos).toEqual([]);
  });
});
