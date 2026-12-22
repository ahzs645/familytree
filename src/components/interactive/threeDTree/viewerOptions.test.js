import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOOK, lookFromOptions } from '../../../lib/tree3d/look.js';
import { CAMERA_ANGLES } from '../../../lib/tree3d/camera.js';
import { CAMERA_MODES, VIEWER_OPTIONS_STORAGE_KEY } from './constants.js';
import { defaultViewerOptions, readInitialViewerOptions } from './viewerOptions.js';

const read = (stored) => {
  vi.stubGlobal('window', { localStorage: { getItem: (key) => (key === VIEWER_OPTIONS_STORAGE_KEY ? JSON.stringify(stored) : null) } });
  return readInitialViewerOptions({ compact: false });
};
afterEach(() => vi.unstubAllGlobals());

describe('saved options of the tree', () => {
  const old = {
    version: 11, cameraMode: 'topDownTilted', bottomPlaneMode: 'grid', connectionColorMode: 'calm', generationBandColorMode: 'calm', personImageStyle: 'round',
    ancestorScaleStartLevel: 4, siblingMinification: 0, desaturatePartnerAncestors: false,
  };

  it('moves what nobody chose to the new look', () => {
    expect(read(old)).toMatchObject({
      cameraMode: 'topDownSlight', bottomPlaneMode: 'smallDots', connectionColorMode: 'byGenerationLight', stageBandColorMode: 'byGeneration',
      generationBandColorMode: 'calm', personImageStyle: 'rectangleRaised', ancestorScaleStartLevel: 3, siblingMinification: 0.4, desaturatePartnerAncestors: true,
    });
  });

  it('keeps what somebody chose, and colours chosen for both views in both', () => {
    expect(read({ ...old, cameraMode: 'isoLeft', bottomPlaneMode: 'wood', generationBandColorMode: 'blueOrange' })).toMatchObject({
      cameraMode: 'isoLeft', bottomPlaneMode: 'wood', generationBandColorMode: 'blueOrange', stageBandColorMode: 'blueOrange',
    });
  });

  it('leaves a record of this version alone', () => {
    expect(read({ ...defaultViewerOptions(), ...old, version: 12 })).toMatchObject({ cameraMode: 'topDownTilted', bottomPlaneMode: 'grid', stageBandColorMode: 'byGeneration' });
  });

  it('opens the stage with its own defaults', () => {
    const look = lookFromOptions(defaultViewerOptions());
    // A row of marks is kept only where somebody has one; the view works that out.
    for (const key of Object.keys(LOOK).filter((name) => name !== 'markRow')) {
      if (typeof LOOK[key] === 'number') expect(look[key], key).toBeCloseTo(LOOK[key], 5);
      else expect(look[key], key).toEqual(LOOK[key]);
    }
    expect(CAMERA_MODES.every(({ id }) => CAMERA_ANGLES[id])).toBe(true);
  });
});
