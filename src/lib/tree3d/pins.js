/**
 * Which people carry a sign for relatives who are not drawn, and on which side:
 * parents towards the older generations, families towards the younger ones.
 */
export function pinsOf(person, opened = false) {
  const more = person.more || {};
  const families = more.families > 0;
  return {
    older: more.parents > 0 || (more.relatives > 0 && !families) ? 'more' : null,
    younger: families ? 'more' : opened ? 'less' : null,
  };
}

/** From the end of a person's text to the middle of the sign, and past it. */
export const PIN = { away: 0.13, room: 0.25 };
