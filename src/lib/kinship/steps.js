/**
 * Kinship steps — the typed form of a relationship path.
 *
 * A path is the list `relationshipPath.js` and `graph.js` produce: the first
 * entry is the reference person, and every later entry says how it was reached
 * (`edgeFromPrev`) and who it is (`person`). Naming a relationship needs less
 * than that and slightly more: the direction of each step, the gender of the
 * person it lands on, and whether the link is by blood, adoption, marriage or
 * milk. `toKinshipPath` reduces a path to exactly those facts, so the Arabic,
 * English and Vietnamese namers all reason about the same thing.
 */
import { Gender } from '../../models/constants.js';
import { gregorianDateText } from '../genealogyDate.js';

export const UP = 'U';
export const DOWN = 'D';
export const SPOUSE = 'S';

const EDGE_DIRECTIONS = {
  parent: UP,
  child: DOWN,
  spouse: SPOUSE,
  milkParent: UP,
  milkChild: DOWN,
};

/** 'm', 'f', or 'u' when the record does not say. Never guessed. */
export function genderCode(value) {
  if (value === Gender.Male || value === 'male') return 'm';
  if (value === Gender.Female || value === 'female') return 'f';
  return 'u';
}

function yearOf(person) {
  const match = /\d{4}/.exec(gregorianDateText(person?.birthDate));
  return match ? Number(match[0]) : null;
}

const oppositeGender = (g) => (g === 'm' ? 'f' : g === 'f' ? 'm' : 'u');

/**
 * Classify the link between a parent and a child.
 *
 * GEDCOM records the type per parent ("Natural" father, "Adopted" mother on
 * one child), so the parent's own marker wins over the shared one.
 *
 * @returns {'blood'|'adoptive'|'step'|'foster'|'guardian'|'other'}
 */
export function childLinkNature(relation, parentRole = null) {
  const fields = relation?.fields || {};
  const own = parentRole === 'father' ? fields.fatherRelationType?.value
    : parentRole === 'mother' ? fields.motherRelationType?.value
      : null;
  const marker = String(own
    || fields.childRelationType?.value
    || fields.relationType?.value
    || fields.relationshipType?.value
    || '');
  if (!marker) return 'blood';
  if (/adopt/i.test(marker)) return 'adoptive';
  if (/step/i.test(marker)) return 'step';
  if (/foster/i.test(marker)) return 'foster';
  if (/guardian|ward/i.test(marker)) return 'guardian';
  if (/sealing|other|unknown/i.test(marker)) return 'other';
  return 'blood';
}

/**
 * @typedef {{ dir: 'U'|'D'|'S', g: 'm'|'f'|'u', year: number|null }} KinshipStep
 * @typedef {{
 *   steps: KinshipStep[],
 *   shape: string,
 *   milk: boolean,
 *   nature: 'blood'|'adoptive'|'foster'|'guardian'|'other',
 *   siblingKind: 'full'|'paternal'|'maternal'|null,
 *   egoYear: number|null,
 * }} KinshipPath
 */

/** @returns {KinshipPath|null} null when there is no path to name */
export function toKinshipPath(rawSteps) {
  if (!rawSteps?.length) return null;
  const steps = [];
  let milk = false;
  let nature = 'blood';
  let previousGender = genderCode(rawSteps[0]?.person?.gender);
  for (const raw of rawSteps.slice(1)) {
    const dir = EDGE_DIRECTIONS[raw?.edgeFromPrev];
    if (!dir) continue;
    const g = genderCode(raw.person?.gender);
    if (raw.edgeFromPrev === 'milkParent' || raw.edgeFromPrev === 'milkChild') milk = true;
    if (raw.nature === 'step') {
      // A step-parent is a parent's spouse and a stepchild a spouse's child,
      // whatever the link is called in the file; say it that way.
      if (dir === UP) steps.push({ dir: UP, g: oppositeGender(g), year: null }, { dir: SPOUSE, g, year: yearOf(raw.person) });
      else steps.push({ dir: SPOUSE, g: oppositeGender(previousGender), year: null }, { dir: DOWN, g, year: yearOf(raw.person) });
    } else {
      if (raw.nature && raw.nature !== 'blood') nature = raw.nature;
      steps.push({ dir, g, year: yearOf(raw.person) });
    }
    previousGender = g;
  }
  return {
    steps,
    shape: steps.map((step) => step.dir).join(''),
    milk,
    nature,
    siblingKind: rawSteps.length === 3 && !milk ? rawSteps[2]?.siblingKind || null : null,
    egoYear: yearOf(rawSteps[0]?.person),
  };
}

/** Which parents two siblings share, or null when the records do not settle it. */
export function siblingKindFromParents(a, b) {
  const known = (id) => id != null && id !== '';
  const sameFather = known(a?.father) && a.father === b?.father;
  const sameMother = known(a?.mother) && a.mother === b?.mother;
  if (sameFather && sameMother) return 'full';
  if (sameFather && known(a.mother) && known(b.mother)) return 'paternal';
  if (sameMother && known(a.father) && known(b.father)) return 'maternal';
  return null;
}

/**
 * Split a path into runs a reader can name in one word each: up any number of
 * generations and then down any number, or one marriage.
 */
export function kinshipRuns(steps) {
  const runs = [];
  for (const step of steps) {
    const last = runs[runs.length - 1];
    const continues = last && last.kind === 'blood' && step.dir !== SPOUSE
      && !(step.dir === UP && last.downs > 0);
    if (continues) {
      last.steps.push(step);
      if (step.dir === UP) last.ups += 1;
      else last.downs += 1;
    } else {
      runs.push({
        kind: step.dir === SPOUSE ? 'spouse' : 'blood',
        steps: [step],
        ups: step.dir === UP ? 1 : 0,
        downs: step.dir === DOWN ? 1 : 0,
      });
    }
  }
  return runs;
}
