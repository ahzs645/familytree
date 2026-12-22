/**
 * Sizes of the 3D tree. One unit is the width of one person at full size; at
 * zoom 1 a unit is 100 pixels, so a name (0.14 units) is 14 pixels high.
 *
 * The board is the XY plane with Z up. With the default direction Y points at
 * the older generations and the camera looks from the younger side.
 */
export const PIXELS_PER_UNIT = 100;

export const TEXT = {
  name: 0.14,
  nameLine: 0.165,
  detail: 0.115,
  detailLine: 0.15,
  iconRow: 0.2,
  /** From the middle of a figure down to the top of its name. */
  top: 0.41,
};

/** The round plate the focus person stands on: it holds the figure and its text. */
export const FOCUS = { radius: 0.92, shift: -0.33, height: 0.05 };

export const BAND = {
  padSide: 0.2,
  padTop: 0.12,
  padBottom: 0.1,
  /** Space between two groups of one generation. */
  gap: 0.12,
  /** Space between two generations; the lines to the children turn in it. */
  rowGap: 0.58,
  laneStep: 0.13,
};

export const TITLE = { width: 1.42, height: 0.46, strip: 0.3, stripWidth: 2.3, inset: 0.18 };

/** No name is drawn smaller than this share of its full size. */
export const MIN_LABEL_SCALE = 0.8;
export const MIN_FIGURE_SCALE = 0.34;
/** Half the width a line starts at beside a figure, at full size. */
export const FIGURE_HALF = 0.28;
