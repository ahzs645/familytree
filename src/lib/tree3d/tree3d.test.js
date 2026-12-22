import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTree3D } from './index.js';
import { FAMILIES, bigGraph } from './testing/families.js';
import { guessWidth } from './text.js';

/** A renderer that only counts, standing in for WebGL. */
function stubRenderer() {
  return {
    frames: 0, meshes: 0, shadowMap: { enabled: false }, info: { render: {}, memory: {} },
    setPixelRatio: vi.fn(), setSize: vi.fn(),
    render(scene) {
      this.frames += 1;
      this.meshes = 0;
      scene.traverseVisible((object) => { if (object.isMesh) this.meshes += 1; });
    },
  };
}

let clock;
let frames;
const runFrames = (ms = 2000) => {
  for (const end = clock + ms; clock < end && frames.length;) {
    clock += 16;
    for (const callback of frames.splice(0)) callback(clock);
  }
};

function makeTree(extra = {}) {
  const on = { select: vi.fn(), focus: vi.fn(), menu: vi.fn(), hover: vi.fn(), expand: vi.fn(), camera: vi.fn() };
  const renderer = stubRenderer();
  const tree = createTree3D({
    renderer, on, now: () => clock, requestFrame: (callback) => frames.push(callback), cancelFrame: () => { frames.length = 0; }, ...extra,
  });
  tree.resize(1000, 700, 3);
  return { tree, on, renderer };
}
const press = (tree, x, y, time = clock, more = {}) => {
  tree.pointer({ type: 'down', x, y, time, ...more });
  tree.pointer({ type: 'up', x, y, time: time + 40, ...more });
};

beforeEach(() => { clock = 1000; frames = []; vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

describe('createTree3D without a page', () => {
  it('draws a tree and then rests', () => {
    const { tree, renderer } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings, look: { siblingGenerations: 3 } });
    runFrames();
    expect(renderer.frames).toBeGreaterThan(0);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(2);
    const rested = renderer.frames;
    runFrames();
    expect(renderer.frames).toBe(rested);
  });

  it('selects with a tap, refocuses with a double tap, opens the menu with a long press', () => {
    const { tree, on } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings });
    runFrames();
    const at = tree.locate('dad');
    press(tree, at.x, at.y);
    expect(on.select).toHaveBeenLastCalledWith('dad');
    press(tree, at.x, at.y, clock + 120);
    expect(on.focus).toHaveBeenLastCalledWith('dad');
    press(tree, 4, 4, clock + 2000);
    expect(on.select).toHaveBeenLastCalledWith(null);

    tree.pointer({ type: 'down', x: at.x, y: at.y, touch: true, time: clock });
    vi.advanceTimersByTime(600);
    tree.pointer({ type: 'up', x: at.x, y: at.y, touch: true, time: clock + 600 });
    expect(on.menu).toHaveBeenCalledWith(expect.objectContaining({ id: 'dad' }));
    expect(on.select).toHaveBeenCalledTimes(2);
  });

  it('refocuses on the person first tapped, though the view slid away between the taps', () => {
    const { tree, on } = makeTree();
    on.select.mockImplementation((id) => tree.select(id, { coveredBottom: 500 }));
    tree.update({ graph: FAMILIES.halfSiblings });
    runFrames();
    const at = tree.locate('kid');
    press(tree, at.x, at.y);
    runFrames();
    expect(tree.locate('kid').y).toBeLessThan(at.y - 50);
    press(tree, at.x, at.y, 1200);
    expect(on.focus).toHaveBeenCalledWith('kid');
  });

  it('finds everybody where they are drawn, by figure and by name, in every camera position', () => {
    for (const camera of ['topDown', 'topDownSlight', 'front', 'isoLeft', 'isoRight']) {
      const { tree } = makeTree();
      tree.update({ graph: FAMILIES.severalPartners, look: { camera } });
      for (const person of tree.layout.people) {
        const at = tree.locate(person.id);
        expect(tree.pick(at.x, at.y)).toEqual({ type: 'person', id: person.id });
      }
    }
  });

  it('pans with one finger, zooms and turns with two', () => {
    const { tree, on } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings });
    runFrames();
    const before = tree.camera();
    tree.pointer({ type: 'down', id: 1, x: 400, y: 300, touch: true, time: 0 });
    tree.pointer({ type: 'move', id: 1, x: 300, y: 300, touch: true, time: 20 });
    expect(tree.camera().x).toBeCloseTo(before.x + 1 / before.zoom, 1);
    tree.pointer({ type: 'down', id: 2, x: 500, y: 300, touch: true, time: 30 });
    tree.pointer({ type: 'move', id: 2, x: 600, y: 300, touch: true, time: 40 });
    expect(tree.camera().zoom).toBeCloseTo(before.zoom * 1.5, 1);
    expect(tree.camera().turn).toBe(0);
    for (let step = 1; step <= 10; step += 1) tree.pointer({ type: 'move', id: 2, x: 300 + 300 * Math.cos(step * 0.06), y: 300 + 300 * Math.sin(step * 0.06), touch: true, time: 40 + step });
    expect(Math.abs(tree.camera().turn)).toBeGreaterThan(10);
    tree.pointer({ type: 'up', id: 1, x: 300, y: 300, touch: true, time: 400 });
    tree.pointer({ type: 'up', id: 2, x: 500, y: 500, touch: true, time: 400 });
    expect(on.select).not.toHaveBeenCalled();
  });

  it('keeps the board still under the wheel', () => {
    const { tree } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings });
    runFrames();
    const dad = tree.locate('dad');
    tree.wheel({ x: dad.x, y: dad.y, deltaY: -100 });
    const after = tree.locate('dad');
    expect(Math.hypot(after.x - dad.x, after.y - dad.y)).toBeLessThan(8);
  });

  it('answers to the keyboard', () => {
    const { tree, on } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings });
    expect(tree.key({ key: 'ArrowUp' })).toBe(true);
    expect(['dad', 'mum']).toContain(on.select.mock.calls[0][0]);
    tree.select('dad');
    expect(tree.key({ key: 'Enter' })).toBe(true);
    expect(on.focus).toHaveBeenCalledWith('dad');
    expect(tree.key({ key: 'q' })).toBe(false);
  });

  it('moves people to their new places, or puts them there at once for reduced motion', () => {
    const graph = FAMILIES.halfSiblings;
    const { tree, renderer } = makeTree();
    tree.update({ graph, focusId: 'ben' });
    runFrames();
    const calm = renderer.frames;
    tree.update({ graph: { ...graph }, focusId: 'dad' });
    runFrames();
    expect(renderer.frames - calm).toBeGreaterThan(10);
    const still = makeTree();
    still.tree.setReducedMotion(true);
    still.tree.update({ graph, focusId: 'ben' });
    runFrames();
    const frame = still.renderer.frames;
    still.tree.update({ graph: { ...graph }, focusId: 'dad' });
    runFrames();
    expect(still.renderer.frames - frame).toBeLessThan(3);
  });

  it('hands names to a host that cannot paint, and paints them for one that can', () => {
    const native = makeTree();
    native.tree.update({ graph: FAMILIES.couple, describe: (person) => ({ name: person.person.fullName, details: ['1900'] }), title: () => ({ years: '', name: 'Own generation' }) });
    runFrames();
    const words = native.tree.labels().flatMap((label) => label.rows.map((row) => row.text));
    expect(words).toEqual(expect.arrayContaining(['1900', 'Own generation']));
    const paint = vi.fn(() => ({ width: 1, height: 1 }));
    const web = makeTree({ paint, measureText: (text, size) => text.length * size * 0.5 });
    web.tree.update({ graph: FAMILIES.couple });
    runFrames();
    expect(web.tree.labels()).toEqual([]);
    expect(paint.mock.calls.flatMap(([, , ops]) => ops).some((op) => op.type === 'text')).toBe(true);
  });

  it('guesses widths close to the font, for a host that cannot measure', () => {
    // Measured in a browser, in IBM Plex Sans and IBM Plex Sans Arabic.
    const measured = { 'Omar Al-Ahmad': 0.565, 'William Montgomery': 0.524, 'Living, details hidden': 0.441, 'Nguyễn Văn Minh': 0.527, 'محمد بن عبد الله': 0.42, 'الجيل نفسه': 0.45 };
    for (const [text, each] of Object.entries(measured)) {
      const share = guessWidth(text, 1) / ([...text].length * each);
      expect(share, text).toBeGreaterThan(0.9);
      expect(share, text).toBeLessThan(1.15);
    }
  });

  it('shows a pin for relatives who are not drawn, and opens them', () => {
    const { tree, on } = makeTree();
    const graph = { ...FAMILIES.couple, nodes: FAMILIES.couple.nodes.map((node) => (node.id === 'ben' ? { ...node, more: { parents: 1, families: 0, relatives: 1 } } : node)) };
    tree.update({ graph });
    runFrames();
    const ben = tree.locate('ben');
    let found = null;
    for (let y = ben.y - 140; y < ben.y && !found; y += 4) if (tree.pick(ben.x, y)?.type === 'pin') found = y;
    expect(found).not.toBeNull();
    press(tree, ben.x, found);
    expect(on.expand).toHaveBeenCalledWith('ben', { side: 'older', closes: false });
    // A host without textures writes the sign itself, where it is drawn.
    const sign = tree.labels().find((label) => label.kind === 'pin');
    expect(sign.rows[0].text).toBe('+');
    expect(tree.pick(sign.x, sign.y)).toMatchObject({ type: 'pin', id: 'ben' });
  });

  it('keeps the tree clear of what the host puts over both edges', () => {
    const { tree } = makeTree();
    tree.update({ graph: FAMILIES.couple, insetTop: 200, inset: 100 });
    runFrames();
    tree.fit();
    runFrames();
    const { bounds } = tree.layout;
    const names = tree.labels().filter((label) => label.kind === 'person');
    expect(bounds.maxY).toBeGreaterThan(0);
    for (const name of names) {
      expect(tree.locate(name.key).y).toBeGreaterThan(200);
      expect(name.y).toBeLessThan(600);
    }
    // Free are the 300 pixels in the middle: a person under the top edge is brought there.
    tree.pointer({ type: 'down', x: 500, y: 400, time: clock });
    tree.pointer({ type: 'move', x: 500, y: 150, time: clock + 300 });
    tree.pointer({ type: 'up', x: 500, y: 150, time: clock + 900 });
    runFrames();
    expect(tree.locate('ben').y).toBeLessThan(290);
    tree.select('ben', { coveredBottom: 200 });
    runFrames();
    // `locate` is the top of the band, which is drawn a little higher than the ground.
    expect(tree.locate('ben').y).toBeGreaterThan(310);
    expect(tree.locate('ben').y).toBeLessThan(355);
  });

  it('lets go of people, signs and hover of the tree before when it refocuses', () => {
    const { tree, on } = makeTree({ paint: () => ({}) });
    const graph = { ...FAMILIES.halfSiblings, nodes: FAMILIES.halfSiblings.nodes.map((node) => ({ ...node, more: { parents: 1, families: 1 } })) };
    tree.update({ graph });
    runFrames();
    const at = tree.locate('kid');
    tree.pointer({ type: 'move', x: at.x, y: at.y, time: clock });
    expect(on.hover).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'kid' }));
    tree.update({ graph: FAMILIES.couple, focusId: 'ada' });
    runFrames();
    expect(on.hover).toHaveBeenLastCalledWith(null);
    expect(tree.layout.people).toHaveLength(2);
  });

  it('opens where it was left, and never reads a broken note of that', () => {
    const { tree } = makeTree();
    tree.update({ graph: FAMILIES.halfSiblings, camera: { x: 0.5, y: 0.2, zoom: 2, height: 45, turn: 10 } });
    expect(tree.camera()).toMatchObject({ zoom: 2, height: 45, turn: 10 });
    const other = makeTree();
    other.tree.update({ graph: FAMILIES.halfSiblings, camera: {} });
    expect(other.tree.camera().height).toBe(63);
  });

  it('changes the look without moving anybody, and every look can be built', () => {
    const { tree } = makeTree({ paint: () => ({}) });
    tree.update({ graph: FAMILIES.opened });
    const places = tree.layout;
    tree.update({ look: { dark: true, bandStyle: 'largeStairs', figure: 'gender' } });
    expect(tree.layout).toBe(places);
    for (const look of [
      { figure: 'cartoon', bandStyle: 'none' }, { figure: 'flat', bandStyle: 'raised', bandColors: 'theme', lineColors: 'theme' },
      { bandColors: 'blueOrange', lineColors: 'byBlood', bandStyle: 'smallStairsProminent', ground: 'marble', groundColor: 'dark', lighting: 'sunset' },
      { personColor: 'byPedigree', highlightLiving: true, pictures: 'round', lineColors: 'blackOrWhite' }, { names: false, people: false, personColor: 'byAge' },
    ]) tree.update({ look });
    runFrames();
    tree.dispose();
  });

  it('draws 830 people in few calls', () => {
    const { tree, renderer } = makeTree({ paint: () => ({}) });
    tree.update({ graph: bigGraph(830), look: { siblingGenerations: 6 } });
    runFrames();
    expect(renderer.meshes).toBeLessThan(45);
  });

  it('survives an empty tree and stops when it is put away', () => {
    const { tree, renderer } = makeTree();
    tree.update({ graph: { rootId: 'x', nodes: [], families: [] } });
    runFrames();
    expect(tree.pick(10, 10)).toBeNull();
    tree.dispose();
    const { frames: count } = renderer;
    tree.invalidate();
    runFrames();
    expect(renderer.frames).toBe(count);
  });
});
