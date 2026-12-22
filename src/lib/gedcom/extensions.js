/**
 * The extension tags this app writes, for data GEDCOM has no structure for.
 *
 * In 5.5.1 a leading underscore is all it takes. In 7.0 each one is declared
 * in HEAD.SCHMA with a URI; the URI points here, so this list is their
 * documentation:
 *
 *   _HIJRI  under DATE   (5.5.1 only) the Hijri date as it was recorded; the
 *                        DATE itself is the Gregorian day or span it covers.
 *                        7.0 uses the standard PHRASE.
 *   _TIME   beside DATE  a recorded time that is not a valid GEDCOM time, or
 *                        (5.5.1) one with no date to put it under.
 *   _FNAM   under NAME   the first name, when it is more than the first word
 *                        of GIVN; the rest of GIVN is the middle name.
 *   _FREL   under CHIL   the child's relation to the HUSB of the family.
 *   _MREL   under CHIL   the child's relation to the WIFE of the family.
 *   _DATE   under ASSO   when the association is recorded for.
 *   _ASSO   under FAM    (5.5.1 only) an associate of the couple, such as a
 *                        witness; 7.0 has the standard FAM.ASSO.
 *   _MILK   under ASSO   milk kinship: the associate nursed this person
 *                        (relation "Nursing mother") or was the nurse's
 *                        husband ("Milk father").
 *     _FATH              the milk father, below the nursing mother's ASSO.
 *     _MOTH              the nursing mother, below the milk father's ASSO.
 *     DATE               the nursing period; _STRT and _END hold its two ends
 *                        when they are not two plain dates.
 *     _ACTV              "N" when the relation is marked inactive.
 *   _TITL   under NOTE   the title of the note.
 *   _SEX    under INDI   (5.5.1 only) "X", for which 5.5.1's SEX has no value.
 *   _TREE   under HEAD   (7.0 only) the name of the tree.
 *
 * Tags kept from an imported file that 7.0 does not define are written with an
 * underscore in front, undeclared, because only that file knew their meaning.
 */
export const EXTENSION_TAGS = new Set([
  '_TIME', '_FNAM', '_FREL', '_MREL', '_DATE', '_MILK', '_FATH', '_MOTH', '_STRT', '_END', '_ACTV', '_TITL', '_TREE',
]);

export const EXTENSION_URI = 'https://github.com/ahzs645/familytree/blob/main/src/lib/gedcom/extensions.js#';

const READ_TAGS = new Set([...EXTENSION_TAGS, '_HIJRI', '_ASSO', '_SEX']);

/** Whether the importer turns this extension tag into a field, so the review need not mention it. */
export function isReadExtensionTag(tag) {
  return READ_TAGS.has(tag);
}
