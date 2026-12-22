/** Test helper: a tree written as couples and their children. */
const GENDERS = { m: 0, f: 1, u: 2 };
const text = (value) => ({ value, type: 'STRING' });
const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });

/**
 * tree({ people: { ali: 'm' }, families: [['ali', 'mona', ['omar']]] }) → records.
 * A child may be `{ id, ...fields }` to set ChildRelation fields.
 */
export function tree({ people, families = [], milk = [] }) {
  const records = Object.entries(people).map(([id, spec]) => {
    const { gender = spec, name = id, ...fields } = typeof spec === 'object' ? spec : {};
    return {
      recordName: id,
      recordType: 'Person',
      fields: {
        gender: { value: GENDERS[gender], type: 'INT64' },
        cached_fullName: text(name),
        ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, text(value)])),
      },
    };
  });
  families.forEach(([man, woman, children = []], index) => {
    const familyId = `fam${index}`;
    records.push({
      recordName: familyId,
      recordType: 'Family',
      fields: { ...(man ? { man: ref(man, 'Person') } : {}), ...(woman ? { woman: ref(woman, 'Person') } : {}) },
    });
    for (const entry of children) {
      const { id = entry, ...fields } = typeof entry === 'object' ? entry : {};
      records.push({
        recordName: `${familyId}-${id}`,
        recordType: 'ChildRelation',
        fields: {
          family: ref(familyId, 'Family'),
          child: ref(id, 'Person'),
          ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, text(value)])),
        },
      });
    }
  });
  milk.forEach(([child, nursingMother, milkFather], index) => {
    records.push({
      recordName: `milk${index}`,
      recordType: 'MilkKinship',
      fields: {
        child: ref(child, 'Person'),
        nursingMother: ref(nursingMother, 'Person'),
        ...(milkFather ? { milkFather: ref(milkFather, 'Person') } : {}),
      },
    });
  });
  return records;
}

/** The same records grouped the way `buildKinshipGraph` takes them. */
export function treeTables(definition) {
  const records = tree(definition);
  const of = (type) => records.filter((record) => record.recordType === type);
  return { persons: of('Person'), families: of('Family'), childRelations: of('ChildRelation'), milkKinships: of('MilkKinship') };
}
