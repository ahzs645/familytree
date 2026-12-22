// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ChartCanvas } from './ChartCanvas.jsx';

vi.mock('../../lib/chartExport.js', () => ({
  exportChartAsPdf: vi.fn(),
  exportChartAsPng: vi.fn(),
  exportChartAsSvg: vi.fn(),
  printChart: vi.fn(),
}));
vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({ t: (key, params = {}) => params.defaultValue || key, localization: { locale: 'en', direction: 'ltr' } }),
}));
vi.mock('../../contexts/ModalContext.jsx', () => ({
  useModal: () => ({ alert: vi.fn() }),
}));

const PANE = { width: 1200, height: 800 };
// A one-generation fan: a single proband disc, drawn near the middle of a
// canvas sized for five generations.
const LONE_DISC = { x: 470, y: 470, width: 180, height: 180 };

let contentBox = LONE_DISC;

beforeEach(() => {
  contentBox = LONE_DISC;
  // jsdom has no SVG geometry engine; both measurements are stubbed.
  window.SVGElement.prototype.getBBox = function getBBox() {
    return this.dataset?.chartExportContent ? { ...contentBox } : { x: 0, y: 0, width: 0, height: 0 };
  };
  window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: PANE.width, bottom: PANE.height, ...PANE };
  };
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function contentTransform(container) {
  return container.querySelector('[data-chart-export-content]').getAttribute('transform');
}

function parseTransform(transform) {
  const [, x, y] = transform.match(/translate\(([-\d.]+),([-\d.]+)\)/);
  const [, k] = transform.match(/scale\(([-\d.]+)\)/);
  return { x: Number(x), y: Number(y), k: Number(k) };
}

// The identity view and a 1:1 fit share the same scale, so "has it framed yet"
// has to be read off the translation.
function waitForFraming(container) {
  return waitFor(() => {
    const view = parseTransform(contentTransform(container));
    expect(view.x === 0 && view.y === 0).toBe(false);
  });
}

describe('ChartCanvas automatic framing', () => {
  it('frames sparse content at 1:1 instead of blowing it up to fill the pane', async () => {
    const { container } = render(<ChartCanvas><circle r={90} /></ChartCanvas>);

    await waitForFraming(container);
    const view = parseTransform(contentTransform(container));
    // 1:1, not the 4x that turned a 180px disc into a 700px one.
    expect(view.k).toBe(1);
    // Centred: the disc's left and right edges are equidistant from the pane's.
    const left = view.x + LONE_DISC.x * view.k;
    const right = left + LONE_DISC.width * view.k;
    expect(left).toBeCloseTo(PANE.width - right, 3);
  });

  it('keeps a manual zoom once the content has been framed', async () => {
    const { container, getByLabelText } = render(<ChartCanvas><circle r={90} /></ChartCanvas>);
    await waitForFraming(container);

    fireEvent.click(getByLabelText('interactiveTree.zoomIn'));
    const zoomed = parseTransform(contentTransform(container));
    expect(zoomed.k).toBeCloseTo(1.2, 5);
    // Zoomed about the middle of the pane, so the disc is still centred.
    expect(zoomed.x + (LONE_DISC.x + LONE_DISC.width / 2) * zoomed.k).toBeCloseTo(PANE.width / 2, 3);

    // Several frames later the view is still the user's, not a refit.
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(parseTransform(contentTransform(container)).k).toBeCloseTo(1.2, 5);
  });

  it('keeps a manual zoom when a panel beside the chart changes its width', async () => {
    const { container, getByLabelText, rerender } = render(<ChartCanvas><circle r={90} /></ChartCanvas>);
    await waitForFraming(container);
    fireEvent.click(getByLabelText('interactiveTree.zoomIn'));

    window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 880, bottom: 800, width: 880, height: 800 });
    rerender(<ChartCanvas filename="changed"><circle r={90} /></ChartCanvas>);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(parseTransform(contentTransform(container)).k).toBeCloseTo(1.2, 5);
  });

  it('reframes when the drawn content changes', async () => {
    const { container, rerender } = render(<ChartCanvas><circle r={90} /></ChartCanvas>);
    await waitForFraming(container);

    // A wider chart (e.g. the root person now has ancestors) must shrink to fit.
    contentBox = { x: 0, y: 0, width: 4000, height: 1200 };
    rerender(<ChartCanvas><rect width={4000} height={1200} /></ChartCanvas>);

    await waitFor(() => {
      expect(parseTransform(contentTransform(container)).k).toBeLessThan(1);
    });
    const view = parseTransform(contentTransform(container));
    expect(4000 * view.k).toBeLessThanOrEqual(PANE.width);
  });

  it('does not fit against a pane that has not been laid out yet', async () => {
    window.Element.prototype.getBoundingClientRect = () => ({
      x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0,
    });
    const { container } = render(<ChartCanvas><circle r={90} /></ChartCanvas>);
    await new Promise((resolve) => setTimeout(resolve, 40));
    // Still the untouched identity view — no fit was computed from 0x0.
    expect(parseTransform(contentTransform(container))).toEqual({ x: 0, y: 0, k: 1 });
  });
});
