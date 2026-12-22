/**
 * The words the tree views draw on their canvases, in one place so the 3D,
 * flat, sun and canvas views call a generation and a pair of dates the same
 * thing. Reads the live locale: canvas code has no React context.
 */
import { lifeSpanLabel } from '../../../models/index.js';
import { formatInteger, getCurrentLocalization } from '../../../lib/i18n.js';
import { localizeNoName } from '../../../lib/personDisplayName.js';
import { translate } from '../../../lib/translate.js';
import { yearLabel } from '../../../lib/vitalFormat.js';

export function canvasText(key, params = {}) {
  return translate(key, params, { localization: getCurrentLocalization() });
}

/** Generations count from the focus person: negative is up, positive is down. */
export function generationName(generation) {
  const distance = Math.abs(Number(generation) || 0);
  if (distance === 0) return canvasText('canvas.generation.own');
  const side = generation < 0 ? 'ancestor' : 'descendant';
  if (distance <= 3) return canvasText(`canvas.generation.${side}${distance}`);
  return canvasText(`canvas.generation.${side}N`, { value: formatInteger(distance) });
}

export function generationLabel(band, options = {}) {
  return [
    options.generationBandsShowGenerations !== false ? generationName(band.generation) : '',
    options.generationBandsShowBirthDates !== false ? band.subtitle : '',
  ].filter(Boolean).join(' · ');
}

export function personDates(person, options = {}) {
  const birth = options.displayBirthDate !== false;
  const death = options.displayDeathDate !== false;
  if (birth && death) return lifeSpanLabel(person) || '';
  if (birth) {
    const year = yearLabel(person?.birthDate);
    return year ? canvasText('canvas.born', { year }) : '';
  }
  const year = death ? yearLabel(person?.deathDate) : '';
  return year ? canvasText('canvas.died', { year }) : '';
}

function groupName(person) {
  const group = person?.personGroup || person?.personGroupName || '';
  return typeof group === 'string' ? group : (group?.name || '');
}

/** What is written under a person: their name, then one short line per detail. */
export function personLabel(node, options = {}) {
  const person = node?.person || {};
  return {
    name: localizeNoName(person.fullName),
    details: [
      personDates(person, options),
      options.displayKinships ? node?.kinship : '',
      options.displayNumberingSystem ? node?.refNumber : '',
      options.displayEventDescription ? node?.eventDescription : '',
      options.displayPersonGroups ? groupName(person) : '',
    ].filter(Boolean).map(String),
  };
}

/** How many detail lines a row must leave room for with these options. */
export function labelDetailRows(options = {}) {
  return [
    options.displayBirthDate !== false || options.displayDeathDate !== false,
    options.displayKinships,
    options.displayNumberingSystem,
    options.displayEventDescription,
    options.displayPersonGroups,
    options.displayNotesIcon || options.displayMediaIcon,
  ].filter(Boolean).length;
}
