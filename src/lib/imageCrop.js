/**
 * The part of a picture dragged out from one corner to the other, inside the
 * picture's own edges. Null while the drag is too small to mean anything.
 */
export function cropRect(start, end, width, height, minimum = 4) {
  const clamp = (value, max) => Math.min(max, Math.max(0, value));
  const left = clamp(Math.min(start.x, end.x), width);
  const right = clamp(Math.max(start.x, end.x), width);
  const top = clamp(Math.min(start.y, end.y), height);
  const bottom = clamp(Math.max(start.y, end.y), height);
  if (right - left < minimum || bottom - top < minimum) return null;
  return { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) };
}
