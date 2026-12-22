/**
 * MapLibre without a canvas. jsdom has no WebGL, so tests of anything with a map
 * replace the engine by this: it keeps the handlers it is given, and a test
 * fires the events MapLibre would fire.
 *
 *   vi.mock('maplibre-gl', async () => (await import('../../test/fakeMaplibre.js')).maplibre);
 *
 * A place is drawn at ten pixels to the degree, in a window of 1000 by 600.
 */
export const maps = [];
export const markers = [];

const PER_DEGREE = 10;

class Emitter {
  handlers = {};

  on(type, layerOrHandler, handler = layerOrHandler) {
    (this.handlers[type] ??= []).push(handler);
    return this;
  }

  off(type, layerOrHandler, handler = layerOrHandler) {
    this.handlers[type] = (this.handlers[type] || []).filter((item) => item !== handler);
    return this;
  }

  once(type, handler) {
    const wrapped = (event) => { this.off(type, wrapped); handler(event); };
    return this.on(type, wrapped);
  }

  emit(type, event = {}) {
    for (const handler of [...(this.handlers[type] || [])]) handler(event);
  }
}

class FakeMap extends Emitter {
  constructor(options) {
    super();
    this.options = options;
    this.center = options.center || [0, 0];
    this.zoom = options.zoom ?? 1;
    this.style = options.style;
    this.styleLoaded = false;
    this.setStyleCalls = [];
    this.fitBoundsCalls = [];
    this.refreshed = [];
    this.layers = [];
    this.sources = { carto: { type: 'vector' } };
    maps.push(this);
  }

  /** The background arrived and is drawn. */
  load() {
    this.styleLoaded = true;
    this.emit('style.load');
    this.emit('load');
  }

  setStyle(style) {
    this.style = style;
    this.styleLoaded = false;
    this.setStyleCalls.push(style);
  }

  getStyle() { return { sources: this.sources, layers: this.layers }; }
  isStyleLoaded() { return this.styleLoaded; }
  loaded() { return this.styleLoaded; }
  setProjection() {}

  addSource(id, source) { this.sources[id] = { ...source, setData: (data) => { this.sources[id].data = data; } }; }
  getSource(id) { return this.sources[id]; }
  removeSource(id) { delete this.sources[id]; }
  refreshTiles(id) { this.refreshed.push(id); }

  addLayer(layer, before) {
    const at = this.layers.findIndex(({ id }) => id === before);
    this.layers.splice(at < 0 ? this.layers.length : at, 0, layer);
  }

  getLayer(id) { return this.layers.find((layer) => layer.id === id); }
  removeLayer(id) { this.layers = this.layers.filter((layer) => layer.id !== id); }
  moveLayer() {}
  setLayoutProperty(id, name, value) { const layer = this.getLayer(id); layer.layout = { ...layer.layout, [name]: value }; }
  setPaintProperty(id, name, value) { const layer = this.getLayer(id); layer.paint = { ...layer.paint, [name]: value }; }
  setFilter() {}
  setLayerZoomRange() {}

  hasImage() { return false; }
  addImage() {}
  removeImage() {}

  jumpTo({ center = this.center, zoom = this.zoom }) { this.center = center; this.zoom = zoom; }
  easeTo(options) { this.jumpTo(options); }
  fitBounds(bounds, options) { this.fitBoundsCalls.push({ bounds, options }); }
  zoomIn() {}
  zoomOut() {}
  getCenter() { return { lng: this.center[0], lat: this.center[1] }; }
  getZoom() { return this.zoom; }
  getBearing() { return 0; }
  getPitch() { return 0; }
  getPadding() { return { top: 0, right: 0, bottom: 0, left: 0 }; }
  isMoving() { return false; }
  project([lng, lat]) { return { x: 500 + (lng - this.center[0]) * PER_DEGREE, y: 300 - (lat - this.center[1]) * PER_DEGREE }; }
  unproject([x, y]) { return { lng: this.center[0] + (x - 500) / PER_DEGREE, lat: this.center[1] - (y - 300) / PER_DEGREE }; }

  getBounds() {
    const [west, north, east, south] = [this.unproject([0, 0]).lng, 85, this.unproject([1000, 0]).lng, -85];
    return { getWest: () => west, getSouth: () => south, getEast: () => east, getNorth: () => north };
  }

  getCanvas() { return { style: {}, clientWidth: 1000, clientHeight: 600 }; }
  getContainer() { return this.options.container; }
  resize() {}
  redraw() {}
  remove() { this.removed = true; }
}

class FakeMarker extends Emitter {
  constructor({ element = document.createElement('div'), draggable = false } = {}) {
    super();
    this.element = element;
    this.draggable = draggable;
    this.removed = false;
    markers.push(this);
  }

  addTo(map) {
    this.element.classList.add('maplibregl-marker');
    map.getContainer().append(this.element);
    return this;
  }

  remove() { this.removed = true; this.element.remove(); return this; }
  setLngLat(value) { this.lngLat = value; return this; }
  getLngLat() { return { lng: this.lngLat[0], lat: this.lngLat[1] }; }
  getElement() { return this.element; }
  setDraggable(value) { this.draggable = value; return this; }
  isDraggable() { return this.draggable; }
  getOffset() { return { x: 0, y: 0 }; }
  getRotation() { return 0; }
  getRotationAlignment() { return 'auto'; }
  getPitchAlignment() { return 'auto'; }
  setPopup() { return this; }

  /** The button inside, which is what a person sees and presses. */
  get pin() { return this.element.querySelector('[data-map-pin]'); }

  /** As if a person dragged this marker somewhere else. */
  dragTo(lng, lat) {
    this.emit('dragstart');
    this.lngLat = [lng, lat];
    this.emit('dragend');
  }
}

class FakePopup extends Emitter {
  setLngLat(value) { this.lngLat = value; return this; }
  getLngLat() { return { lng: this.lngLat[0], lat: this.lngLat[1] }; }
  setMaxWidth() { return this; }
  setOffset() { return this; }
  setDOMContent(node) { this.node = node; return this; }
  addTo(map) { map.getContainer().append(this.node); this.open = true; return this; }
  isOpen() { return Boolean(this.open); }
  remove() { this.node?.remove(); this.open = false; this.emit('close'); return this; }
}

export const maplibre = {
  Map: FakeMap,
  Marker: FakeMarker,
  Popup: FakePopup,
  setWorkerUrl: () => {},
  getRTLTextPluginStatus: () => 'unavailable',
  setRTLTextPlugin: () => Promise.resolve(),
};

/** The markers on the map now, in the order they were added. */
export function liveMarkers() {
  return markers.filter((marker) => !marker.removed);
}

export function forgetMaps() {
  maps.length = 0;
  markers.length = 0;
}
