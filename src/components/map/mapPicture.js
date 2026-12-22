/**
 * The map as it is on the screen, as a PNG file sharp enough to print. The map
 * is drawn again off screen, and what lies over it as page elements (the pins,
 * and the credit its makers ask for) is painted on.
 */
import { greatCircleArc } from '@pgmaps/geo-toolkit/calculations/geo';
import { maxRenderSide, renderMapCanvas } from '@pgmaps/geo-toolkit/map/map-render';
import { MAP_ACCENT } from '../../lib/visualViewOptions.js';
import { fileNameFrom, saveFile } from '../../lib/saveFile.js';
import { groupColors, groupRadius } from './pinGroups.js';

/** A side of paper at 300 dots an inch, roughly; screens are far less sharp. */
const LONG_SIDE = 3600;

export async function saveMapPicture(map, { groups, connections, arrows, formatCount, background, title }) {
  const { clientWidth, clientHeight } = map.getContainer();
  const scale = Math.min(LONG_SIDE, maxRenderSide()) / Math.max(clientWidth, clientHeight);
  const { canvas } = await renderMapCanvas(map, {
    width: Math.round(clientWidth * scale),
    height: Math.round(clientHeight * scale),
    overlay: (context, project) => {
      context.save();
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = background || '#ffffff';
      context.fillRect(0, 0, context.canvas.width, context.canvas.height);
      context.restore();
      // From here on in the pixels of the screen.
      context.scale(scale, scale);
      const place = (lngLat) => project(lngLat).map((value) => value / scale);
      if (arrows) connections.forEach((connection) => paintArrow(context, connection, place));
      groups.forEach((group) => paintPins(context, group, place([group.lng, group.lat]), formatCount));
      paintCredit(context, creditOf(map), clientWidth, clientHeight);
    },
  });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The map did not make a picture.');
  await saveFile(blob, `${fileNameFrom(title, 'map')}.png`);
}

function paintPins(context, group, [x, y], formatCount) {
  const disc = (radius, color) => {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  };
  const [pin] = group.items;
  if (group.items.length === 1) {
    disc(pin.size / 2, '#ffffff');
    disc(pin.size / 2 - 2, pin.color);
    return;
  }
  const radius = groupRadius(group);
  let from = -Math.PI / 2;
  for (const [color, count] of groupColors(group)) {
    const to = from + (count / group.items.length) * Math.PI * 2;
    context.beginPath();
    context.moveTo(x, y);
    context.arc(x, y, radius, from, to);
    context.fillStyle = color;
    context.fill();
    from = to;
  }
  disc(radius * 0.72, '#ffffff');
  context.fillStyle = '#0f172a';
  context.font = '700 12px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(formatCount(group.items.length), x, y);
}

/** One arrowhead halfway; the arrows of the screen are pictures the second drawing does not have. */
function paintArrow(context, { from, to, color }, place) {
  const path = greatCircleArc([from.lng, from.lat], [to.lng, to.lat]);
  const middle = Math.floor(path.length / 2);
  const [x, y] = place(path[middle]);
  const [backX, backY] = place(path[middle - 1]);
  context.save();
  context.translate(x, y);
  context.rotate(Math.atan2(y - backY, x - backX));
  context.beginPath();
  context.moveTo(6, 0);
  context.lineTo(-4, 5);
  context.lineTo(-4, -5);
  context.closePath();
  context.fillStyle = color || MAP_ACCENT;
  context.fill();
  context.restore();
}

/** Who made the background, in words: the licences of map data ask for it. */
function creditOf(map) {
  const credits = Object.values(map.getStyle().sources).map(({ attribution }) => attribution).filter(Boolean);
  const text = [...new Set(credits)].join(' ');
  return new DOMParser().parseFromString(text, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
}

function paintCredit(context, credit, width, height) {
  if (!credit) return;
  context.font = '10px system-ui, sans-serif';
  context.direction = 'ltr';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  const length = context.measureText(credit).width;
  context.fillStyle = 'rgba(255, 255, 255, 0.8)';
  context.fillRect(width - length - 12, height - 16, length + 12, 16);
  context.fillStyle = '#334155';
  context.fillText(credit, width - 6, height - 8);
}
