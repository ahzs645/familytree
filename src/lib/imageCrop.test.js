import { describe, expect, it } from 'vitest';
import { cropRect } from './imageCrop.js';

describe('cropRect', () => {
  it('reads the same area whichever corner the drag starts from', () => {
    const area = { x: 10, y: 20, w: 30, h: 40 };
    expect(cropRect({ x: 10, y: 20 }, { x: 40, y: 60 }, 100, 100)).toEqual(area);
    expect(cropRect({ x: 40, y: 60 }, { x: 10, y: 20 }, 100, 100)).toEqual(area);
  });

  it('stops at the edges of the picture instead of shifting the area', () => {
    expect(cropRect({ x: 80, y: 80 }, { x: 150, y: -20 }, 100, 100)).toEqual({ x: 80, y: 0, w: 20, h: 80 });
  });

  it('ignores a press that is not a drag', () => {
    expect(cropRect({ x: 5, y: 5 }, { x: 6, y: 60 }, 100, 100)).toBeNull();
  });
});
