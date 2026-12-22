# The 3D trees, for any app

Two trees that draw themselves with three.js and know nothing about React or a
web page. They run under Node in the tests, with a stand-in for the renderer.

- `createTree3D(host)` from `index.js`: the interactive tree, a board of
  generations seen from above.
- `createVirtualTree(host)` from `virtual/index.js`: the family in space.

The web hosts are `components/interactive/ThreeDTreeView.jsx` and
`components/charts/VirtualTree3D.jsx`; what they need from a browser is in
`components/interactive/threeDTree/webHost.js`. What the trees should look like,
and why, is in `docs/3d-tree.md`.

## What the host gives

| Field | Needed | What it is |
| --- | --- | --- |
| `renderer` | yes | A `THREE.WebGLRenderer`, or anything with `render(scene, camera)`. The host sets its shadow type. |
| `on` | no | What the tree reports, see below. |
| `requestFrame`, `cancelFrame`, `now` | no | Default: those of the platform. Without frames every movement ends at once; call `render()` yourself. |
| `measureText(text, size, weight)` | no | Width in pixels. Without it widths are estimated, which leaves a little more room. |
| `paint(width, height, ops)` | no | Paints names and marks and returns something three.js accepts as the image of a texture. Without it the tree draws no text and reports where the names belong. |
| `loadImage(reference)` | no | Promise of a picture for a texture. The reference is the `photo` the host gave. |
| `setCursor(name)` | no | For a mouse. |
| `shadowSize` | no | Width of the shadow map in pixels, 2048. Use 1024 on phones. |
| `createBlur` | no | Virtual tree only: pass `createBlur` from `virtual/index.js` to offer depth of field. |

`paint` gets a list of
`{ type: 'text', text, x, y, size, weight, color, opacity, align, halo? }` (y is
the middle of the line, `align` is `start`, `center` or `end`, `halo` an outline
colour),
`{ type: 'icon', path, x, y, size, color, opacity, ground?, fill?, bold? }` (an
SVG path on a 24 × 24 grid around x, y; `ground` is the colour of a disc behind
it) and `{ type: 'image', … }` for photos.

## What the host calls

Both trees:

- `update({ … })` with only what changed, see below.
- `resize(width, height, pixelRatio)` in density-independent pixels. Nothing is
  shown before the first call. The ratio is capped at 2.
- `pointer({ type: 'down' | 'move' | 'up' | 'cancel', id, x, y, touch, button, ctrl, shift, time })`,
  `wheel({ x, y, deltaX, deltaY, ctrl, shift })`, `leave()`, `key({ key, shift })`. x and y from the
  top left of the view, time in milliseconds. One finger moves, two zoom and
  turn; taps, double taps and long presses are recognised inside.
- `select(id)`, `zoomBy(factor)`, `fit()`, `pick(x, y)`, `camera()`, `labels()`.
- `setReducedMotion(value)`, `pause(value)` while hidden or while the graphics
  context is lost, `invalidate()`, `render()` to draw this instant, `dispose()`.

The interactive tree takes `update({ graph, focusId, look, describe, title,
expandedIds, selectedId, camera, inset, insetTop, legibleZoom })`:

- `graph`: `{ rootId, nodes: [{ id, person, … }], families: [{ id, parents, children }] }`
  from `lib/tree`.
- `look`: any of the settings in `look.js`. `lookFromOptions(saved, { dark, rtl, compact })`
  makes them from the viewer options the web app saves.
- `describe(person)`: `{ name, details: [], marks: [], photo, living, ordinance }`.
- `title({ generation, years, count })`: `{ years, name }` for a band.
- `inset`, `insetTop`: pixels along the lower and upper edge that the host's own buttons cover.

It reports `select(id | null)`, `focus(id)` for a double tap, `menu({ id, x, y })`
for a long press or the second button, `expand(id, { side, closes })` for a plus
or minus sign (`side` is `older` or `younger`),
`hover({ id, x, y } | null)`, `camera({ …, zoomPercent })`, `labels(list)` and
`render(info)` after each picture.

The virtual tree takes `update({ nodes, connections, options })`, the lists of
`lib/chartData/virtualTreeBuilder.js` and the options named in
`virtual/virtualTree.js`. It adds `lookFrom('iso' | 'front' | 'top' | 'left' | 'right')`
and `turnBy(degrees)`, and reports `select`, `hover`, `camera`, `labels` and `render`.

## Example: React Native with expo-gl

This has not been run yet; it shows the pieces a phone host needs. `makeRenderer`
wraps the GL context in a `THREE.WebGLRenderer` with a stand-in canvas, and must
call `gl.endFrameEXP()` after drawing.

```jsx
function TreeStage({ graph, focusId, look, describe, title, onSelect, onFocus }) {
  const tree = useRef(null);
  const size = useRef(null);
  const [labels, setLabels] = useState([]);

  const start = (gl) => {
    tree.current = createTree3D({
      renderer: makeRenderer(gl),
      shadowSize: 1024,
      loadImage: loadTexture,
      on: { select: onSelect, focus: onFocus, labels: setLabels, render: () => gl.endFrameEXP() },
    });
    tree.current.resize(size.current.width, size.current.height, PixelRatio.get());
    tree.current.update({ graph, focusId, look, describe, title });
  };
  useEffect(() => () => tree.current?.dispose(), []);

  const touch = (type) => ({ nativeEvent }) => nativeEvent.changedTouches.forEach((finger) => tree.current?.pointer({
    type, id: finger.identifier, x: finger.locationX, y: finger.locationY, touch: true, time: finger.timestamp,
  }));
  return (
    <View
      onLayout={({ nativeEvent }) => { size.current = nativeEvent.layout; }}
      onTouchStart={touch('down')} onTouchMove={touch('move')} onTouchEnd={touch('up')} onTouchCancel={touch('cancel')}
    >
      <GLView style={{ flex: 1 }} onContextCreate={start} />
      {labels.map((label) => <NameLabel key={label.key} {...label} />)}
    </View>
  );
}
```

`labels` are `{ key, kind: 'person' | 'title', x, y, width, turn, opacity, scale, rows }`:
x is the middle and y the upper edge in pixels, `rows` hold `{ text, y, size, weight, color }`.
A host with a canvas of its own, such as Skia, can give `paint` instead; the
names then lie on the board and turn with it, as on the web.

## Files

`layout.js` places the people, `routes.js` the lines, `text.js` the names;
`palette.js` holds the colours; `mesh.js`, `floor.js`, `labels.js`, `atlas.js` and
`stage.js` make the objects; `camera.js`, `input.js` and `loop.js` move them.
`testing/families.js` has invented families for the tests.
