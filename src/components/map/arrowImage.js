/**
 * An arrowhead pointing along a line, as the distance field MapLibre can draw
 * in any colour and size. `notched` cuts a corner into its back.
 */
const SIZE = 32;
const EDGE = 192;
const PER_PIXEL = 255 / 16;

export function arrowImage(notched) {
  const outline = notched ? [[27, 16], [6, 27], [12, 16], [6, 5]] : [[26, 16], [8, 26], [8, 6]];
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      data[(y * SIZE + x) * 4 + 3] = EDGE + signedDistance([x + 0.5, y + 0.5], outline) * PER_PIXEL;
    }
  }
  return { id: `family-arrow${notched ? '-notched' : ''}`, width: SIZE, height: SIZE, data, pixelRatio: 2, sdf: true };
}

/** Pixels from `point` to the outline: positive inside, negative outside. */
function signedDistance([px, py], outline) {
  let nearest = Infinity;
  let inside = false;
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline[(index + 1) % outline.length];
    const along = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    nearest = Math.min(nearest, Math.hypot(px - ax - along * (bx - ax), py - ay - along * (by - ay)));
    if ((ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside ? nearest : -nearest;
}
