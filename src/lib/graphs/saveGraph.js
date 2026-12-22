/** Save one graph as a file: a picture with its title and note, or its numbers. */
import { fileNameFrom, saveFile } from '../saveFile.js';
import { graphCsv, graphSpec } from './spec.js';
import { GRAPH_THEMES } from './theme.js';

const PIXELS = 2;
const MARGIN = 24;

/** A picture on its own needs air around it. */
function framed({ body, width, height }, background, name) {
  const [w, h] = [width + 2 * MARGIN, height + 2 * MARGIN];
  const title = name.replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img"><title>${title}</title><rect width="${w}" height="${h}" fill="${background}"/><g transform="translate(${MARGIN} ${MARGIN})">${body}</g></svg>`,
    width: w,
    height: h,
  };
}

async function toPng({ svg, width, height }) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('The browser could not draw the graph.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PIXELS);
    canvas.height = Math.round(height * PIXELS);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The browser could not make a picture.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * @param {object} graph a plain graph (spec.js)
 * @param {'svg'|'png'|'csv'} format
 */
export async function saveGraph(graph, format, { localization, shape }) {
  const name = `${fileNameFrom(graph.title, 'graph')}.${format}`;
  if (format === 'csv') {
    // The mark at the start tells Excel that the letters are UTF-8.
    return saveFile(new Blob(['\ufeff', graphCsv(graph, localization)], { type: 'text/csv;charset=utf-8' }), name);
  }
  const { figureArtwork } = await import('@ahzs645/graph-kit/report');
  const theme = GRAPH_THEMES.print;
  const artwork = framed(figureArtwork(graphSpec(graph, { theme, localization, shape, width: 800, height: 420, heading: true })), theme.background, graph.title);
  return saveFile(format === 'png' ? await toPng(artwork) : new Blob([artwork.svg], { type: 'image/svg+xml' }), name);
}
