/** Paths for the tests of the relationship names. */
const GENDERS = { m: 0, f: 1, u: 2 };
const EDGES = { U: 'parent', D: 'child', S: 'spouse', MU: 'milkParent', MD: 'milkChild' };

/** 'Um Ud…' is unreadable, so: path('Um', 'Df') = my father's daughter. */
export function path(...steps) {
  return [
    { recordName: 'me', edgeFromPrev: null, person: { gender: 0 } },
    ...steps.map((step, index) => {
      const spec = typeof step === 'string' ? { at: step } : step;
      const { at, year, ...rest } = spec;
      return {
        recordName: `p${index}`,
        edgeFromPrev: EDGES[at.slice(0, -1)],
        person: { gender: GENDERS[at.slice(-1)], birthDate: year ? String(year) : '' },
        ...rest,
      };
    }),
  ];
}
