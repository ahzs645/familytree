/**
 * translateSvgPath — offset an SVG path string by (dx, dy).
 *
 * Handles the absolute M/H/V commands emitted by the descendant layout, used
 * when an ancestor and descendant subtree are stitched together and one half
 * has to be shifted to align on the proband.
 */
export function translateSvgPath(d, dx, dy) {
  return d
    .replace(/M (-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `M ${parseFloat(x) + dx} ${parseFloat(y) + dy}`)
    .replace(/H (-?[\d.]+)/g, (_, x) => `H ${parseFloat(x) + dx}`)
    .replace(/V (-?[\d.]+)/g, (_, y) => `V ${parseFloat(y) + dy}`);
}

/** The same path seen in a mirror whose axis is at `width / 2`. */
export function mirrorSvgPath(d, width) {
  return d
    .replace(/([ML]) (-?[\d.]+) (-?[\d.]+)/g, (_, command, x, y) => `${command} ${width - parseFloat(x)} ${y}`)
    .replace(/H (-?[\d.]+)/g, (_, x) => `H ${width - parseFloat(x)}`);
}

/**
 * A layout of boxes and lines for a language read from the right: what was on
 * the left is on the right. Text is not affected, only where the boxes are.
 */
export function mirrorLayout({ nodes, links, ...rest }, theme) {
  const width = Math.max(...nodes.map((node) => node.x + theme.nodeWidth * (node.scale || 1)));
  const flip = (point) => ({ ...point, x: width - point.x });
  return {
    ...rest,
    nodes: nodes.map((node) => ({ ...node, x: width - node.x - theme.nodeWidth * (node.scale || 1) })),
    links: links.map((link) => (link.d
      ? { ...link, d: mirrorSvgPath(link.d, width) }
      : { ...link, from: flip(link.from), toFather: flip(link.toFather), toMother: flip(link.toMother) })),
  };
}
