/** Pictures for a document: the report's own, the page colour and the watermark. Browser only (uses a canvas). */

const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPEG = [0xff, 0xd8, 0xff];
const startsWith = (bytes, signature) => signature.every((value, index) => bytes[index] === value);

/** Longest side kept. Larger photographs only make the file heavy; this still prints at 300 dpi. */
const MAX_SIDE = 2000;

/** Image source → document-kit ImageData. A picture that cannot be read is left out, its caption stays. */
export async function loadReportPictures(report) {
  const sources = [...new Set((report.blocks || []).filter((entry) => entry.kind === 'image' && entry.src).map((entry) => entry.src))];
  const pictures = new Map();
  for (const source of sources) {
    try {
      pictures.set(source, await readPicture(source));
    } catch (error) {
      console.warn('A picture was left out of the document', error);
    }
  }
  return pictures;
}

async function readPicture(source) {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Picture answered ${response.status}`);
  const blob = await response.blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Drawn by the browser, which reads SVG and WebP too and turns a photo the way its camera says.
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || 1200;
    const height = image.naturalHeight || 800;
    // A drawing has no pixels of its own: as many as the page can use.
    const scale = Math.min(blob.type.startsWith('image/svg') ? 3 : 1, MAX_SIDE / Math.max(width, height));
    if (startsWith(bytes, PNG) && scale === 1) return { bytes, width, height };
    const canvas = newCanvas(Math.round(width * scale), Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasPicture(canvas, startsWith(bytes, JPEG) ? 'image/jpeg' : 'image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function newCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

export async function canvasPicture(canvas, type = 'image/png', quality = 0.92) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });
  if (!blob) throw new Error('The browser could not draw this picture.');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** One flat colour, stretched over the page. */
export async function paperPicture(hex) {
  if (!hex) return null;
  const canvas = newCanvas(4, 4);
  const context = canvas.getContext('2d');
  context.fillStyle = `#${hex}`;
  context.fillRect(0, 0, 4, 4);
  return canvasPicture(canvas);
}

/** The watermark's words, slanted and pale. The browser draws them, so every script joins as it should. */
export async function watermarkPicture(words, { opacity = 0.12, ink = '1a1d27', rtl = false } = {}) {
  const value = String(words || '').trim();
  if (!value) return null;
  const scale = 2;
  const size = 64 * scale;
  const font = `700 ${size}px "IBM Plex Sans Arabic", "IBM Plex Sans Variable", system-ui, sans-serif`;
  await document.fonts?.load?.(font, value).catch(() => {});
  const probe = newCanvas(1, 1).getContext('2d');
  probe.font = font;
  const textWidth = Math.max(1, probe.measureText(value).width);
  const fit = Math.min(1, (560 * scale) / textWidth);
  const slant = -Math.PI / 6;
  const width = textWidth * fit;
  const height = size * 1.5 * fit;
  const boxWidth = Math.abs(width * Math.cos(slant)) + Math.abs(height * Math.sin(slant));
  const boxHeight = Math.abs(width * Math.sin(slant)) + Math.abs(height * Math.cos(slant));
  const canvas = newCanvas(Math.ceil(boxWidth), Math.ceil(boxHeight));
  const context = canvas.getContext('2d');
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(slant);
  context.scale(fit, fit);
  context.font = font;
  context.direction = rtl ? 'rtl' : 'ltr';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.globalAlpha = opacity;
  context.fillStyle = `#${ink}`;
  context.fillText(value, 0, 0);
  return { image: await canvasPicture(canvas), widthPt: canvas.width / scale, heightPt: canvas.height / scale };
}
