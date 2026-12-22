/**
 * Privacy model for records.
 *
 * MacFamilyTree splits privacy into three distinct concepts:
 *   1. `isMarkedPrivate`  — explicit per-record flag (`isPrivate` / `markedPrivate`).
 *   2. `isLiving`         — computed: no death date + birth within threshold.
 *   3. render policy      — export/chart/report chooses which of the above to hide.
 *
 * Earlier releases treated all three as a single boolean, so chart builders,
 * the website exporter, and the GEDCOM exporter never honored "hide living
 * person details" at render time. `isVisibleRecord(record, policy)` is the new
 * policy-aware gate; `isPublicRecord` is preserved for back-compat and is the
 * equivalent of `isVisibleRecord(record, DEFAULT_PRIVACY_POLICY)`.
 */

import { UNDATED_CHOICES } from './livingPeople.js';
import { readBoolean } from './schema.js';
import { parseEventDate } from '../utils/formatDate.js';

const DEFAULT_LIVING_THRESHOLD_YEARS = 110;

export const DEFAULT_PRIVACY_POLICY = Object.freeze({
  hideMarkedPrivate: true,
  hideLivingPersons: false,
  hideLivingDetailsOnly: false, // keep the person node, strip sensitive fields
  livingPersonThresholdYears: DEFAULT_LIVING_THRESHOLD_YEARS,
  undatedPersons: 'living', // see livingPersonIds()
});

const PRIVACY_PROFILES = Object.freeze({
  privateArchive: {
    id: 'privateArchive',
    label: 'Private archive',
    policy: { hideMarkedPrivate: false, hideLivingPersons: false, hideLivingDetailsOnly: false },
  },
  familyShare: {
    id: 'familyShare',
    label: 'Family share',
    policy: { hideMarkedPrivate: true, hideLivingPersons: true, hideLivingDetailsOnly: true },
  },
  publicWebsite: {
    id: 'publicWebsite',
    label: 'Public website',
    policy: { hideMarkedPrivate: true, hideLivingPersons: true, hideLivingDetailsOnly: false },
  },
  livingMasked: {
    id: 'livingMasked',
    label: 'Living masked',
    policy: { hideMarkedPrivate: true, hideLivingPersons: true, hideLivingDetailsOnly: true },
  },
});

export function isMarkedPrivate(record) {
  return readBoolean(record, ['isPrivate', 'private', 'markedPrivate'], false);
}

/**
 * A record counts as living when it looks like a Person record with a birth
 * date in the last `thresholdYears` years and no death date.
 */
export function isLiving(record, thresholdYears = DEFAULT_LIVING_THRESHOLD_YEARS) {
  if (!record || record.recordType !== 'Person') return false;
  // Explicitly marked deceased ("dead, no further info" — GEDCOM `1 DEAT Y`):
  // confirmed not living even when no death date is recorded.
  if (record.fields?.isDeceased?.value) return false;
  const deathDate = record.fields?.cached_deathDate?.value
    || record.fields?.deathDate?.value
    || record.fields?.cached_deathYear?.value;
  if (deathDate) return false;
  const birthDate = record.fields?.cached_birthDate?.value
    || record.fields?.birthDate?.value
    || record.fields?.cached_birthYear?.value;
  const parsed = parseEventDate(birthDate);
  if (!parsed?.year) return false;
  const currentYear = new Date().getFullYear();
  return (currentYear - parsed.year) <= thresholdYears;
}

/** Goes by `policy.livingIds` (from livingPersonIds, which looks at relatives too) where the caller has them. */
function isLivingUnder(record, policy) {
  return policy.livingIds ? policy.livingIds.has(record.recordName) : isLiving(record, policy.livingPersonThresholdYears);
}

export function isPrivateRecord(record) {
  return isMarkedPrivate(record);
}

export function isPublicRecord(record) {
  return !!record && !isMarkedPrivate(record);
}

let showPrivateRecords = false;

/** Mirrors Settings > Privacy & sharing > "Show private people in the tree". */
export function setShowPrivateRecords(value) {
  showPrivateRecords = !!value;
}

/**
 * Whether a record appears on screen in this browser. Never use it for
 * anything that leaves the app — charts, reports, books and exports go through
 * `isPublicRecord` / `isVisibleRecord`, which this preference does not touch.
 */
export function isShownRecord(record) {
  return !!record && (showPrivateRecords || !isMarkedPrivate(record));
}

/**
 * Policy-aware visibility check. Returns false when a record should be hidden
 * entirely (omitted from exports/charts). When only the sensitive fields
 * should be masked (policy.hideLivingDetailsOnly), callers should keep the
 * record but pass it through `maskLivingDetails`.
 */
export function isVisibleRecord(record, policy = DEFAULT_PRIVACY_POLICY) {
  if (!record) return false;
  if (policy.hideMarkedPrivate !== false && isMarkedPrivate(record)) return false;
  if (policy.hideLivingPersons && !policy.hideLivingDetailsOnly && isLivingUnder(record, policy)) return false;
  return true;
}

export function filterVisibleRecords(records, policy = DEFAULT_PRIVACY_POLICY) {
  return (records || []).filter((record) => isVisibleRecord(record, policy));
}

const SENSITIVE_PERSON_FIELDS = ['cached_birthDate', 'birthDate', 'cached_deathDate', 'deathDate', 'ssn', 'socialSecurity', 'phone', 'email', 'address'];

/**
 * Return a shallow clone of `record` with sensitive fields stripped. Used
 * when `policy.hideLivingDetailsOnly` is true — the person node stays visible
 * in the tree but dates/addresses don't leak.
 */
export function maskLivingDetails(record, policy = DEFAULT_PRIVACY_POLICY) {
  if (!record) return record;
  if (!policy.hideLivingDetailsOnly) return record;
  if (!isLivingUnder(record, policy)) return record;
  return maskDetails(record);
}

export function maskDetails(record) {
  const fields = { ...(record.fields || {}) };
  for (const name of SENSITIVE_PERSON_FIELDS) delete fields[name];
  return { ...record, fields };
}

export function privacyPolicyFromPreferences(prefs) {
  const p = prefs?.privacy || {};
  return {
    hideMarkedPrivate: p.hideMarkedPrivate !== false,
    hideLivingPersons: !!p.hideLivingPersons,
    hideLivingDetailsOnly: !!p.hideLivingDetailsOnly,
    livingPersonThresholdYears: Number.isFinite(+p.livingPersonThresholdYears) ? +p.livingPersonThresholdYears : DEFAULT_LIVING_THRESHOLD_YEARS,
    undatedPersons: UNDATED_CHOICES.includes(p.undatedPersons) ? p.undatedPersons : UNDATED_CHOICES[0],
  };
}

export function privacyPolicyFromProfile(profileId, overrides = {}) {
  const profile = PRIVACY_PROFILES[profileId] || PRIVACY_PROFILES.familyShare;
  return {
    ...DEFAULT_PRIVACY_POLICY,
    ...profile.policy,
    ...overrides,
    livingPersonThresholdYears: Number.isFinite(+overrides.livingPersonThresholdYears)
      ? +overrides.livingPersonThresholdYears
      : DEFAULT_LIVING_THRESHOLD_YEARS,
  };
}
