/**
 * Depth of field: what is nearer or farther than the point looked at gets
 * soft. Needs render targets with a depth pass, so the host decides whether to
 * offer it (`createBlur`); the tree is complete without it.
 */
import * as THREE from 'three';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';

export function createBlur({ renderer, scene, camera }) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bokeh = new BokehPass(scene, camera, { focus: 1, aperture: 0, maxblur: 0 });
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bokeh);
  composer.addPass(output);
  return {
    /** `distance` to the sharp point; `aperture` for a tree seen from 720 away, as saved. */
    render({ width, height, pixelRatio, distance, dof }) {
      composer.setPixelRatio(Math.min(1.5, pixelRatio));
      composer.setSize(width, height);
      const { uniforms } = bokeh;
      uniforms.focus.value = (distance * dof.focus) / 720;
      uniforms.aperture.value = (dof.aperture * 720) / distance;
      uniforms.maxblur.value = dof.maxblur;
      uniforms.nearClip.value = camera.near;
      uniforms.farClip.value = camera.far;
      composer.render();
    },
    dispose() {
      bokeh.dispose();
      output.dispose();
      composer.dispose();
      target.dispose();
    },
  };
}
