/**
 * How the stage looks and behaves. `LOOK` holds every setting with its default;
 * `lookFromOptions` reads them from the app's saved viewer options, so that the
 * web page and the phone app understand the same record.
 */
export const LOOK = {
  // Placement (see layout.js).
  direction: 'topToBottom', rtl: false, siblingGenerations: 1, ancestorScaleStart: 3, descendantScaleStart: 2,
  siblingScale: 0.6, ancestorSiblingScale: 0.6, personWidth: 1, partnerSpacing: 1, branchSpacing: 1, rowSpacing: 1.1,
  childSorting: 'byBirthAsc', alignment: 'centered', centerFocus: true, segmentBands: true, titles: 'side', detailRows: 1, markRow: false, labelScale: 1,
  // People.
  people: true, names: true, figure: 'simplified', pictures: 'rectangleRaised', coupleMarks: true, furtherPeople: true, highlightLiving: false,
  personColor: 'byGender', personCustom: '#7da9d8', personSaturation: 1, fadePartnerAncestors: true,
  // Bands, lines and ground.
  bandStyle: 'pedestalProminent', bandColors: 'byGeneration', bandCustom: '#ef9bc9', bandStrength: 1,
  lineColors: 'byGeneration', lineCustom: '#7b5af6', lineThickness: 1, litLines: true,
  ground: 'smallDots', groundColor: 'auto', groundCustom: '#e8eaed', dark: false,
  // Camera and light.
  camera: 'topDownSlight', lighting: 'normal', lightStrength: 1, shadowStrength: 1, shadowRadius: 1, shadowDistance: 18, shadowAngle: 315,
  // Movement.
  motion: 1, liftOnHover: true, enlargeNameOnHover: true, keepTitlesInView: true, revealSelected: true,
};

/** Names the saved options use for what palette.js calls otherwise. */
const BAND_COLORS = { calm: 'theme', macPink: 'pink' };
const LINE_COLORS = { calm: 'theme', byGenerationLight: 'byGeneration' };

/** Settings that move people; changing any other leaves everybody in place. */
export const LAYOUT_KEYS = [
  'direction', 'rtl', 'siblingGenerations', 'ancestorScaleStart', 'descendantScaleStart', 'siblingScale', 'ancestorSiblingScale', 'personWidth',
  'partnerSpacing', 'branchSpacing', 'rowSpacing', 'childSorting', 'alignment', 'centerFocus', 'segmentBands', 'titles', 'detailRows', 'markRow', 'labelScale', 'names', 'furtherPeople',
];

/**
 * @param {object} o the saved options (components/interactive/threeDTree/viewerOptions.js)
 * @param {{ dark?: boolean, rtl?: boolean, compact?: boolean }} setting where it is shown
 */
export function lookFromOptions(o, { dark = false, rtl = false, compact = false } = {}) {
  const detailRows = [
    o.displayBirthDate !== false || o.displayDeathDate !== false, o.displayKinships, o.displayNumberingSystem, o.displayEventDescription, o.displayPersonGroups,
  ].filter(Boolean).length;
  const markRow = Boolean(o.displayNotesIcon || o.displayMediaIcon || o.displayInfluentialIcon || o.displayFamilySearchIcons || o.ordinancesMode === 'icon');
  const titled = o.generationBandsShowGenerations !== false || o.generationBandsShowBirthDates !== false;
  return {
    ...LOOK,
    dark,
    rtl,
    direction: o.generationDirection,
    siblingGenerations: o.siblingGenerations,
    ancestorScaleStart: o.ancestorScaleStartLevel,
    descendantScaleStart: o.descendantScaleStartLevel,
    siblingScale: 1 - o.siblingMinification,
    ancestorSiblingScale: 1 - o.otherSiblingMinification,
    personWidth: o.personWidth,
    partnerSpacing: o.partnerSpacing,
    branchSpacing: o.branchSpacing,
    rowSpacing: o.parentsChildrenSpacing,
    childSorting: o.childSortingMode,
    alignment: o.boxAlignment,
    centerFocus: o.adjustParentPositions !== false,
    segmentBands: o.generationBandsSegmentByPedigree !== false,
    titles: !titled || o.generationBandStyle === 'none' ? 'none' : compact ? 'strip' : 'side',
    detailRows,
    markRow,
    labelScale: o.fontSize,
    names: o.displayLabels !== false,
    figure: o.personStyle,
    pictures: o.personImageStyle,
    furtherPeople: o.displayFurtherPersonsIndicators !== false,
    highlightLiving: Boolean(o.highlightLivingPersons),
    personColor: o.personColoringMode,
    personCustom: o.personCustomColor,
    personSaturation: o.personSaturation,
    fadePartnerAncestors: o.desaturatePartnerAncestors !== false,
    bandStyle: o.generationBandStyle,
    bandColors: BAND_COLORS[o.stageBandColorMode] || o.stageBandColorMode,
    bandCustom: o.generationBandCustomColor,
    bandStrength: 0.4 + o.generationBandOpacity / 0.62 * 0.6,
    lineColors: LINE_COLORS[o.connectionColorMode] || o.connectionColorMode,
    lineCustom: o.connectionCustomColor,
    lineThickness: o.connectionThickness,
    ground: o.bottomPlaneMode,
    groundColor: o.groundColorMode,
    groundCustom: o.groundCustomColor,
    camera: o.cameraMode,
    lighting: o.lightingMode,
    lightStrength: o.illuminationStrength,
    shadowStrength: o.shadowStrength,
    shadowRadius: o.shadowRadius,
    shadowDistance: o.shadowDistance,
    shadowAngle: o.shadowAngle,
    motion: o.animationDuration,
    liftOnHover: o.liftPersonsOnMouseOver !== false,
    enlargeNameOnHover: o.enlargeNameBadgesOnMouseOver !== false,
    keepTitlesInView: o.keepLabelsVisible !== false,
    revealSelected: o.scrollSelectedToVisible !== false,
  };
}
