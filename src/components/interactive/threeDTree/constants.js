import { Gender } from '../../../models/index.js';

export const GEN_STEP = 270;

// The native viewer has NO per-generation depth staggering: every band floor
// sits on the common ground plane and only the style-driven band elevation
// (raised/pedestal/stairs) lifts content (decompiled GenerationBandObject +
// elevationOfContentAboveBottomFloor...). Kept at 0; the helper remains so a
// future stairs-style implementation can reuse the plumbing.
const GENERATION_DEPTH_STEP = 0;
export function generationDepthZ(generation) {
  return (Number(generation) || 0) * GENERATION_DEPTH_STEP;
}
export const NODE_SPACING = 240;
export const PARTNER_OFFSET = 178;
export const ROOT_CARD = { w: 230, h: 230 };
export const SKIN = '#f4d3a5';
export const REFERENCE_MODEL_BASE = `${import.meta.env.BASE_URL}mft-models/`;
export const VIEWER_OPTIONS_STORAGE_KEY = 'cloudtreeweb:interactive-tree-viewer-options';
export const VIEWER_OPTIONS_VERSION = 11;
export const CAMERA_STATE_STORAGE_KEY = 'cloudtreeweb:interactive-tree-camera-state';
// Bumped when the layout changes what the tree contains: a saved camera frames
// the OLD extents. v13 = the focused person's partner and children are placed
// (they used to be missing entirely, so every stored view was framed on the
// ancestor half alone). v14 = every sibling and all chosen generations are
// drawn, and the opening view is framed so that names can be read.
export const CAMERA_STATE_VERSION = 14;
export const OPTIONS_PANEL_STATE_STORAGE_KEY = 'cloudtreeweb:interactive-tree-options-panel';
// Decompiled -[InteractiveTreeView3DViewerPersonObject(Body)
// buildNewBodyNodeAndReturnBodyNodeSize:] assigns the flattened .dae geometry
// to bodyNode with NO euler rotation: the Y_UP Collada figures simply stand
// upright in SceneKit's Y-up world, perpendicular to the flat bands (only the
// texts plane is rotated, euler-X = -π/2, to lie flat on the band). Our board
// is the XY plane with +Z up and the camera approaches from -Y, so the
// equivalent pose is a quarter turn about X: model-up (+Y) → board-up (+Z),
// model-front (+Z) → -Y, facing the camera.
export const REFERENCE_MODEL_GROUND_ROTATION_X = Math.PI / 2;

// The option lists below hold ids only. What each is called is in the locale
// files, under `treeOptions.<list>.<id>`.

// Person rendering style (matches Mac InteractiveTreeView3DViewer_PersonStyle_*)
export const PERSON_STYLES = [
  { id: 'simplified', suffix: '' },
  { id: 'cartoon', suffix: 'Cartoon' },
  { id: 'gender', suffix: 'Gender' },
  { id: 'flat', suffix: 'Flat' },
];

// 10 native camera presets (CoreInteractiveTreeView.strings _CameraMode_*).
// Pitch/yaw per mode live in camera.js MODE_ANGLES, extracted from the
// MacFamilyTree 11 binary; all presets render orthographic, native default
// is topDownSlight.
export const CAMERA_MODES = [
  { id: 'topDown' },
  { id: 'topDownSlight' },
  { id: 'topDownTilted' },
  { id: 'front' },
  { id: 'frontLeft' },
  { id: 'frontRight' },
  { id: 'topLeft' },
  { id: 'topRight' },
  { id: 'isoLeft' },
  { id: 'isoRight' },
];

// Legacy camera ids kept for migration: 'tilted', 'top', 'isoLeft', 'isoRight', 'front'.
export const LEGACY_CAMERA_MODE_MAP = {
  tilted: 'topDownTilted',
  top: 'topDown',
};

export const LIGHTING_MODES = [
  { id: 'normal' },
  { id: 'flat' },
  { id: 'sunset' },
  { id: 'blue' },
  { id: 'green' },
  { id: 'violet' },
];

export const BOTTOM_PLANE_MODES = [
  { id: 'plain' },
  { id: 'grid' },
  { id: 'smallGrid' },
  { id: 'largeGrid' },
  { id: 'checker' },
  { id: 'smallChecker' },
  { id: 'largeChecker' },
  { id: 'dots' },
  { id: 'smallDots' },
  { id: 'largeDots' },
  { id: 'smallPlaid' },
  { id: 'largePlaid' },
  { id: 'smallRectangles' },
  { id: 'largeRectangles' },
  { id: 'wood' },
  { id: 'concrete' },
  { id: 'marble' },
];

export const GENERATION_BAND_STYLES = [
  { id: 'raised' },
  { id: 'raisedProminent' },
  { id: 'flat' },
  { id: 'pedestal' },
  { id: 'pedestalProminent' },
  { id: 'smallStairs' },
  { id: 'smallStairsProminent' },
  { id: 'largeStairs' },
  { id: 'largeStairsProminent' },
  { id: 'none' },
];

// Native exposes 13 generation band color modes; subset wired for now.
export const GENERATION_BAND_COLOR_MODES = [
  { id: 'calm' },
  { id: 'macPink' },
  { id: 'byGeneration' },
  { id: 'gray' },
  { id: 'highSaturation' },
  { id: 'blueGradient' },
  { id: 'greenGradient' },
  { id: 'blueOrange' },
  { id: 'magentaOrange' },
  { id: 'customColor' },
];

export const DEFAULT_GENERATION_BAND_CUSTOM_COLOR = '#ef9bc9';

// Native: _PersonColoringMode_* (ByGender/Generation/Pedigree/Label/PersonGroup/Custom).
export const PERSON_COLORING_MODES = [
  { id: 'byGender' },
  { id: 'byGeneration' },
  { id: 'byPedigree' },
  { id: 'byBirthYear' },
  { id: 'byAge' },
  { id: 'byLabel' },
  { id: 'byPersonGroup' },
  { id: 'customColor' },
];

export const DEFAULT_PERSON_CUSTOM_COLOR = '#7da9d8';

// Native: _BottomPlaneColorMode_*. The ground pattern (BOTTOM_PLANE_MODES) is
// separate from its tint; the native viewer lets you set both independently.
export const GROUND_COLOR_MODES = [
  { id: 'auto' },
  { id: 'white' },
  { id: 'lightGray' },
  { id: 'gray' },
  { id: 'blue' },
  { id: 'green' },
  { id: 'sand' },
  { id: 'dark' },
  { id: 'customColor' },
];

export const GROUND_COLOR_VALUES = {
  white: '#ffffff',
  lightGray: '#eceef1',
  gray: '#c9ccd1',
  blue: '#d8e6f5',
  green: '#dceede',
  sand: '#efe6d2',
  dark: '#2a2d33',
};

export const DEFAULT_GROUND_CUSTOM_COLOR = '#e8eaed';

// Native: _FamilyConnectionColorMode_* (Gen Light/Dark/ByBlood/Gray/BlackOrWhite/Custom).
export const CONNECTION_COLOR_MODES = [
  { id: 'calm' },
  { id: 'byGenerationLight' },
  { id: 'byGenerationDark' },
  { id: 'byBlood' },
  { id: 'gray' },
  { id: 'blackOrWhite' },
  { id: 'customColor' },
];

// Native: _ChildSortingMode_*.
export const CHILD_SORTING_MODES = [
  { id: 'byBirthAsc' },
  { id: 'byBirthDesc' },
  { id: 'byName' },
];

// Native: _PersonImageStyleMode_*.
export const PERSON_IMAGE_STYLES = [
  { id: 'round' },
  { id: 'roundRaised' },
  { id: 'rectangle' },
  { id: 'rectangleRaised' },
  { id: 'none' },
];

export const APPEARANCE_MODES = [
  { id: 'macLight' },
  { id: 'app' },
];

export const REFERENCE_MODEL_GENDERS = {
  [Gender.Male]: 'Male',
  [Gender.Female]: 'Female',
  unknown: 'Unknown',
};

export const MIN_GENERATIONS = 1;
export const MAX_ANCESTOR_GENERATIONS = 10;
export const MAX_DESCENDANT_GENERATIONS = 8;

// Native: _GeneralLayout_Generations_* — which screen axis generations flow
// along. Default topToBottom keeps oldest generations at the top.
export const GENERATION_DIRECTIONS = [
  { id: 'topToBottom' },
  { id: 'bottomToTop' },
  { id: 'leftToRight' },
  { id: 'rightToLeft' },
];

// Brother/Sister Generations: how many generations away from the focused person
// still show collateral siblings. 4 ≈ the current native-style default.
export const MAX_SIBLING_GENERATIONS = 6;

// Scale Ancestors/Descendants at Generation: the generation at which person
// figures begin shrinking (0 = never). Mirrors the native minification start.
export const MAX_MINIFICATION_START = 8;

// Native: _DisplayNumberingSystem — the kinship/reference numbering shown on
// each person. Maps onto src/lib/referenceNumbering.js systems.
export const NUMBERING_SYSTEMS = [
  { id: 'ahnentafel' },
  { id: 'daboville' },
  { id: 'henry' },
  { id: 'generation' },
];

// Native: _OrdinancesMode_* — how LDS ordinance completion is surfaced.
export const ORDINANCES_MODES = [
  { id: 'none' },
  { id: 'icon' },
  { id: 'color' },
];

// Native: _InteractiveTreeViewFlatViewer_BackgroundStyle_* — the flat (2D)
// viewer's nine background presets (solid / spotlight / custom variants).
export const FLAT_BACKGROUND_STYLES = [
  { id: 'none' },
  { id: 'gray' },
  { id: 'blue' },
  { id: 'whiteSpotlight' },
  { id: 'lightBlueSpotlight' },
  { id: 'lightOrangeSpotlight' },
  { id: 'customColor' },
  { id: 'customGradient' },
  { id: 'customSpotlight' },
];

export const DEFAULT_FLAT_BACKGROUND_CUSTOM_COLOR = '#dce7f5';

// Native: _BuilderGenerationsAlignmentHint_* — how person boxes align within a
// generation band. We model the visible variants as a vertical offset/anchor.
export const BOX_ALIGNMENTS = [
  { id: 'centered' },
  { id: 'centeredUniform' },
  { id: 'baseline' },
  { id: 'leading' },
  { id: 'leadingUniform' },
];
