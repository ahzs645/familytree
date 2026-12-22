/** What the 3D tree writes and marks under a person, with the chosen options. */
import { ICONS } from '../../../lib/tree3d/index.js';
import { personLabel } from './canvasLabels.js';
import { isLivingPerson } from './personColors.js';

const some = (value) => (Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? value.trim().length > 0 : Boolean(value));

export function describePerson(node, options, { kinshipOf, numbers, ordinanceOwners } = {}) {
  const { person = {}, status = {} } = node;
  const ordinance = ordinanceOwners?.has(node.id);
  const { name, details } = personLabel({ ...node, kinship: kinshipOf?.(node.id), refNumber: numbers?.get(node.id) }, options);
  const mark = (icon, ground, extra) => ({ path: ICONS[icon], color: '#ffffff', ground, ...extra });
  return {
    name,
    details,
    photo: person.thumbnail || null,
    living: isLivingPerson(person),
    ordinance: options.ordinancesMode === 'color' && ordinance,
    marks: [
      options.displayNotesIcon && (person.hasNotes || some(person.notes)) && mark('notes', '#8A7A4E'),
      options.displayMediaIcon && (person.thumbnail || person.hasMedia || some(person.media)) && mark('media', '#5C7F8F'),
      options.displayFamilySearchIcons && status.familySearch && mark('linked', '#4E8A3C'),
      options.displayInfluentialIcon && status.influential && mark('influential', '#C08A1E', { fill: true }),
      options.ordinancesMode === 'icon' && ordinance && mark('ordinance', '#B08A2E'),
    ].filter(Boolean),
  };
}
