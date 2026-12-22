import {
  APPEARANCE_MODES,
  BOTTOM_PLANE_MODES,
  BOX_ALIGNMENTS,
  CAMERA_MODES,
  CHILD_SORTING_MODES,
  CONNECTION_COLOR_MODES,
  ORDINANCES_MODES,
  DEFAULT_FLAT_BACKGROUND_CUSTOM_COLOR,
  DEFAULT_GENERATION_BAND_CUSTOM_COLOR,
  DEFAULT_GROUND_CUSTOM_COLOR,
  DEFAULT_PERSON_CUSTOM_COLOR,
  FLAT_BACKGROUND_STYLES,
  GENERATION_BAND_COLOR_MODES,
  GENERATION_BAND_STYLES,
  GENERATION_DIRECTIONS,
  GROUND_COLOR_MODES,
  LEGACY_CAMERA_MODE_MAP,
  LIGHTING_MODES,
  MAX_ANCESTOR_GENERATIONS,
  MAX_DESCENDANT_GENERATIONS,
  MAX_MINIFICATION_START,
  MAX_SIBLING_GENERATIONS,
  MIN_GENERATIONS,
  NUMBERING_SYSTEMS,
  PERSON_COLORING_MODES,
  PERSON_IMAGE_STYLES,
  PERSON_STYLES,
  VIEWER_OPTIONS_STORAGE_KEY,
  VIEWER_OPTIONS_VERSION,
} from './constants.js';
import { MOBILE_MEDIA_QUERY } from '../../../lib/useIsMobile.js';

/**
 * How much of the family opens by default. A phone is about 450 units wide at
 * a size where names can be read, which is a couple and its four parents; the
 * wider screen has room for aunts and uncles and one generation more.
 */
const EXTENT = {
  compact: { ancestorGenerations: 2, descendantGenerations: 1, siblingGenerations: 0 },
  wide: { ancestorGenerations: 3, descendantGenerations: 2, siblingGenerations: 1 },
};

export function defaultViewerOptions({ compact = false } = {}) {
  return {
    version: VIEWER_OPTIONS_VERSION,
    appearanceMode: 'app',

    // General
    personStyle: 'simplified',
    personImageStyle: 'rectangleRaised',

    // Generations (drives layout traversal depth)
    ...(compact ? EXTENT.compact : EXTENT.wide),

    // Layout & spacing (multipliers; 1.0 = native default look)
    generationDirection: 'topToBottom',
    boxAlignment: 'centered',
    adjustParentPositions: true,
    parentsChildrenSpacing: 1.1, // native default (decompiled config)
    partnerSpacing: 1.0,
    branchSpacing: 1.0,
    // People get smaller (1/2, 1/3…) from these generations on. Their names stop
    // shrinking at a size that can still be read.
    ancestorScaleStartLevel: 3,
    descendantScaleStartLevel: 2,
    siblingMinification: 0.4,
    otherSiblingMinification: 0.4,
    personWidth: 1.0,
    personSaturation: 1.0,

    // Person Information (label content)
    displayBirthDate: true,
    displayDeathDate: true,
    displayKinships: false,
    displayLabels: true,
    displayPersonGroups: false,
    displayNotesIcon: false,
    displayMediaIcon: false,
    displayFurtherPersonsIndicators: true,
    displayInfluentialIcon: false,
    displayFamilySearchIcons: true,
    displayNumberingSystem: false,
    numberingSystem: 'ahnentafel',
    displayEventDescription: false,
    ordinancesMode: 'none',
    highlightLivingPersons: false,
    personColoringMode: 'byGender',
    personCustomColor: DEFAULT_PERSON_CUSTOM_COLOR,
    desaturatePartnerAncestors: true,
    childSortingMode: 'byBirthAsc',
    fontSize: 1.0,

    // Connections
    connectionThickness: 1.0,
    connectionColorMode: 'byGenerationLight',
    connectionCustomColor: '#7b5af6',

    // Generation Bands
    generationBandStyle: 'pedestalProminent', // native default mode 5 (decompiled config)
    // The flat view and the 3D stage are coloured apart: the first belongs to the
    // page, the second is a picture of its own.
    generationBandColorMode: 'calm',
    stageBandColorMode: 'byGeneration',
    generationBandCustomColor: DEFAULT_GENERATION_BAND_CUSTOM_COLOR,
    generationBandOpacity: 0.62,
    generationBandsFullWidth: true,
    generationBandsShowBirthDates: true,
    generationBandsShowGenerations: true,
    generationBandsSegmentByPedigree: true,
    keepLabelsVisible: true,

    cameraMode: 'topDownSlight',

    // Lighting
    lightingMode: 'normal',
    illuminationStrength: 1.0,
    shadowStrength: 1.0,
    shadowRadius: 1.0,
    shadowDistance: 18,
    shadowAngle: 315,

    // Ground
    bottomPlaneMode: 'smallDots',
    groundColorMode: 'auto',
    groundCustomColor: DEFAULT_GROUND_CUSTOM_COLOR,

    // Flat (2D) viewer background — native BackgroundStyle presets.
    flatBackgroundStyle: 'none',
    flatBackgroundCustomColor: DEFAULT_FLAT_BACKGROUND_CUSTOM_COLOR,

    // Animations
    animationDuration: 1.0,

    // Selection behavior
    liftPersonsOnMouseOver: true,
    enlargeNameBadgesOnMouseOver: true,
    scrollSelectedToVisible: true,
  };
}

export function readInitialViewerOptions({ compact = isCompactScreen() } = {}) {
  const fallback = defaultViewerOptions({ compact });
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(VIEWER_OPTIONS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return migrateAndValidate(parsed, fallback);
  } catch {
    return fallback;
  }
}

function isCompactScreen() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(MOBILE_MEDIA_QUERY)?.matches);
}

export function persistViewerOptions(options) {
  try {
    window.localStorage.setItem(VIEWER_OPTIONS_STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Persisting viewer preferences is optional.
  }
}

// What v10 stored for someone who never touched these options. The whole
// record is written on first use, so a stored value equal to the old default is
// not a choice: v11 moves it to the new one and leaves everything else alone.
const V10_DEFAULTS = {
  ancestorGenerations: 4,
  descendantGenerations: 6,
  siblingGenerations: 4,
  ancestorScaleStartLevel: 3,
  descendantScaleStartLevel: 2,
  connectionColorMode: 'byGenerationLight',
  generationBandColorMode: 'macPink',
  keepLabelsVisible: false,
};

// The same for v11: until then the 3D tree was tinted like the page and seen
// from lower down.
const V11_DEFAULTS = {
  personImageStyle: 'round',
  ancestorScaleStartLevel: 4,
  descendantScaleStartLevel: 3,
  siblingMinification: 0,
  otherSiblingMinification: 0,
  desaturatePartnerAncestors: false,
  connectionColorMode: 'calm',
  cameraMode: 'topDownTilted',
  bottomPlaneMode: 'grid',
};

function migrateAndValidate(stored, fallback) {
  const parsed = { ...stored };
  if ((Number(parsed.version) || 0) < 11) {
    for (const [key, value] of Object.entries(V10_DEFAULTS)) {
      if (parsed[key] === value) parsed[key] = fallback[key];
    }
  }
  if ((Number(parsed.version) || 0) < 12) {
    for (const [key, value] of Object.entries(V11_DEFAULTS)) {
      if (parsed[key] === value) parsed[key] = fallback[key];
    }
    // One setting coloured the bands of both views; a colour somebody chose stays in both.
    if (parsed.generationBandColorMode !== 'calm') parsed.stageBandColorMode = parsed.generationBandColorMode;
  }

  // Migrate legacy camera mode ids.
  const migratedCameraMode = LEGACY_CAMERA_MODE_MAP[parsed.cameraMode] || parsed.cameraMode;

  // One-time reset (pre-v5 stores) of the look-defining options to the
  // source-matching defaults, so users who had explored e.g. the multi-colour
  // "By Generation" bands or a different camera land on the MacFamilyTree pink
  // top-down look without having to hunt through Options.
  const resetLook = (Number(parsed.version) || 0) < 5;

  // The camera default has moved twice: v6 flat 'topDown' → 'topDownSlight'
  // (-63°), then v7 → 'topDownTilted' (-49.5°, flatter) so the generation
  // depth-stagger reads as nested bands. Stores still sitting on a prior default
  // get moved once; an explicitly chosen non-default mode is left alone.
  const version = Number(parsed.version) || 0;
  const resetCamera = (version < 6 && migratedCameraMode === 'topDown')
    || (version < 7 && (migratedCameraMode === 'topDown' || migratedCameraMode === 'topDownSlight'));

  return {
    version: VIEWER_OPTIONS_VERSION,
    appearanceMode: pickFrom(APPEARANCE_MODES, parsed.appearanceMode, fallback.appearanceMode),
    personStyle: pickFrom(PERSON_STYLES, parsed.personStyle, fallback.personStyle),
    personImageStyle: pickFrom(PERSON_IMAGE_STYLES, parsed.personImageStyle, fallback.personImageStyle),

    ancestorGenerations: clampInt(parsed.ancestorGenerations, MIN_GENERATIONS, MAX_ANCESTOR_GENERATIONS, fallback.ancestorGenerations),
    descendantGenerations: clampInt(parsed.descendantGenerations, 0, MAX_DESCENDANT_GENERATIONS, fallback.descendantGenerations),

    generationDirection: pickFrom(GENERATION_DIRECTIONS, parsed.generationDirection, fallback.generationDirection),
    boxAlignment: pickFrom(BOX_ALIGNMENTS, parsed.boxAlignment, fallback.boxAlignment),
    adjustParentPositions: pickBool(parsed.adjustParentPositions, fallback.adjustParentPositions),
    parentsChildrenSpacing: clampNumber(parsed.parentsChildrenSpacing, 0.6, 1.8, fallback.parentsChildrenSpacing),
    partnerSpacing: clampNumber(parsed.partnerSpacing, 0.6, 1.8, fallback.partnerSpacing),
    branchSpacing: clampNumber(parsed.branchSpacing, 0.6, 1.8, fallback.branchSpacing),
    siblingGenerations: clampInt(parsed.siblingGenerations, 0, MAX_SIBLING_GENERATIONS, fallback.siblingGenerations),
    ancestorScaleStartLevel: clampInt(parsed.ancestorScaleStartLevel, 0, MAX_MINIFICATION_START, fallback.ancestorScaleStartLevel),
    descendantScaleStartLevel: clampInt(parsed.descendantScaleStartLevel, 0, MAX_MINIFICATION_START, fallback.descendantScaleStartLevel),
    siblingMinification: clampNumber(parsed.siblingMinification, 0, 0.8, fallback.siblingMinification),
    otherSiblingMinification: clampNumber(parsed.otherSiblingMinification, 0, 0.8, fallback.otherSiblingMinification),
    personWidth: clampNumber(parsed.personWidth, 0.6, 1.6, fallback.personWidth),
    personSaturation: clampNumber(parsed.personSaturation, 0, 1.5, fallback.personSaturation),

    displayBirthDate: pickBool(parsed.displayBirthDate, fallback.displayBirthDate),
    displayDeathDate: pickBool(parsed.displayDeathDate, fallback.displayDeathDate),
    displayKinships: pickBool(parsed.displayKinships, fallback.displayKinships),
    displayLabels: pickBool(parsed.displayLabels, fallback.displayLabels),
    displayPersonGroups: pickBool(parsed.displayPersonGroups, fallback.displayPersonGroups),
    displayNotesIcon: pickBool(parsed.displayNotesIcon, fallback.displayNotesIcon),
    displayMediaIcon: pickBool(parsed.displayMediaIcon, fallback.displayMediaIcon),
    displayFurtherPersonsIndicators: pickBool(parsed.displayFurtherPersonsIndicators, fallback.displayFurtherPersonsIndicators),
    displayInfluentialIcon: pickBool(parsed.displayInfluentialIcon, fallback.displayInfluentialIcon),
    displayFamilySearchIcons: pickBool(parsed.displayFamilySearchIcons, fallback.displayFamilySearchIcons),
    displayNumberingSystem: pickBool(parsed.displayNumberingSystem, fallback.displayNumberingSystem),
    numberingSystem: pickFrom(NUMBERING_SYSTEMS, parsed.numberingSystem, fallback.numberingSystem),
    displayEventDescription: pickBool(parsed.displayEventDescription, fallback.displayEventDescription),
    ordinancesMode: pickFrom(ORDINANCES_MODES, parsed.ordinancesMode, fallback.ordinancesMode),
    highlightLivingPersons: pickBool(parsed.highlightLivingPersons, fallback.highlightLivingPersons),
    personColoringMode: pickFrom(PERSON_COLORING_MODES, parsed.personColoringMode, fallback.personColoringMode),
    personCustomColor: pickHex(parsed.personCustomColor, fallback.personCustomColor),
    desaturatePartnerAncestors: pickBool(parsed.desaturatePartnerAncestors, fallback.desaturatePartnerAncestors),
    childSortingMode: pickFrom(CHILD_SORTING_MODES, parsed.childSortingMode, fallback.childSortingMode),
    fontSize: clampNumber(parsed.fontSize, 0.7, 1.5, fallback.fontSize),

    connectionThickness: clampNumber(parsed.connectionThickness, 0.4, 2.5, fallback.connectionThickness),
    connectionColorMode: pickFrom(CONNECTION_COLOR_MODES, parsed.connectionColorMode, fallback.connectionColorMode),
    connectionCustomColor: pickHex(parsed.connectionCustomColor, fallback.connectionCustomColor),

    generationBandStyle: resetLook ? fallback.generationBandStyle : pickFrom(GENERATION_BAND_STYLES, parsed.generationBandStyle, fallback.generationBandStyle),
    generationBandColorMode: resetLook ? fallback.generationBandColorMode : pickFrom(GENERATION_BAND_COLOR_MODES, parsed.generationBandColorMode, fallback.generationBandColorMode),
    stageBandColorMode: pickFrom(GENERATION_BAND_COLOR_MODES, parsed.stageBandColorMode, fallback.stageBandColorMode),
    generationBandCustomColor: pickHex(parsed.generationBandCustomColor, fallback.generationBandCustomColor),
    generationBandOpacity: clampNumber(parsed.generationBandOpacity, 0, 1, fallback.generationBandOpacity),
    generationBandsFullWidth: pickBool(parsed.generationBandsFullWidth, fallback.generationBandsFullWidth),
    generationBandsShowBirthDates: pickBool(parsed.generationBandsShowBirthDates, fallback.generationBandsShowBirthDates),
    generationBandsShowGenerations: pickBool(parsed.generationBandsShowGenerations, fallback.generationBandsShowGenerations),
    generationBandsSegmentByPedigree: pickBool(parsed.generationBandsSegmentByPedigree, fallback.generationBandsSegmentByPedigree),
    keepLabelsVisible: pickBool(parsed.keepLabelsVisible, fallback.keepLabelsVisible),

    cameraMode: (resetLook || resetCamera) ? fallback.cameraMode : pickFrom(CAMERA_MODES, migratedCameraMode, fallback.cameraMode),

    lightingMode: pickFrom(LIGHTING_MODES, parsed.lightingMode, fallback.lightingMode),
    illuminationStrength: clampNumber(parsed.illuminationStrength, 0.2, 2.0, fallback.illuminationStrength),
    shadowStrength: clampNumber(parsed.shadowStrength, 0, 2.0, fallback.shadowStrength),
    shadowRadius: clampNumber(parsed.shadowRadius, 0, 4.0, fallback.shadowRadius),
    shadowDistance: clampNumber(parsed.shadowDistance, 0, 40, fallback.shadowDistance),
    shadowAngle: clampNumber(parsed.shadowAngle, 0, 360, fallback.shadowAngle),

    bottomPlaneMode: pickFrom(BOTTOM_PLANE_MODES, parsed.bottomPlaneMode, fallback.bottomPlaneMode),
    groundColorMode: pickFrom(GROUND_COLOR_MODES, parsed.groundColorMode, fallback.groundColorMode),
    groundCustomColor: pickHex(parsed.groundCustomColor, fallback.groundCustomColor),

    flatBackgroundStyle: pickFrom(FLAT_BACKGROUND_STYLES, parsed.flatBackgroundStyle, fallback.flatBackgroundStyle),
    flatBackgroundCustomColor: pickHex(parsed.flatBackgroundCustomColor, fallback.flatBackgroundCustomColor),

    animationDuration: clampNumber(parsed.animationDuration, 0, 2.0, fallback.animationDuration),

    liftPersonsOnMouseOver: pickBool(parsed.liftPersonsOnMouseOver, fallback.liftPersonsOnMouseOver),
    enlargeNameBadgesOnMouseOver: pickBool(parsed.enlargeNameBadgesOnMouseOver, fallback.enlargeNameBadgesOnMouseOver),
    scrollSelectedToVisible: pickBool(parsed.scrollSelectedToVisible, fallback.scrollSelectedToVisible),
  };
}

function pickFrom(options, value, fallback) {
  return options.some((option) => option.id === value) ? value : fallback;
}

function pickBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function pickHex(value, fallback) {
  if (typeof value !== 'string') return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
