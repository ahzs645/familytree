import * as THREE from 'three';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  PERSON_STYLES,
  REFERENCE_MODEL_BASE,
  REFERENCE_MODEL_GENDERS,
  REFERENCE_MODEL_GROUND_ROTATION_X,
  SKIN,
} from './constants.js';
import { MAC_FAMILY_GRAPH_LAYOUT } from './macTreeStyle.js';
import { colorsForGender, colorsForNode } from './personColors.js';

const referenceModelCache = new Map();
const referenceModelPreloadPromises = new Map();

export function preloadReferenceModels(personStyle = 'simplified') {
  if (referenceModelPreloadPromises.has(personStyle)) return referenceModelPreloadPromises.get(personStyle);
  const loader = new ColladaLoader();
  const requests = referenceModelFileNames(personStyle).map((fileName) => (
    new Promise((resolve) => {
      loader.load(
        `${REFERENCE_MODEL_BASE}${fileName}`,
        (collada) => {
          referenceModelCache.set(fileName, prepareTemplate(collada.scene));
          resolve(true);
        },
        undefined,
        () => resolve(false)
      );
    })
  ));
  const promise = Promise.all(requests).then((results) => results.some(Boolean));
  referenceModelPreloadPromises.set(personStyle, promise);
  return promise;
}

// Smoothing and measuring once per file instead of once per person: with a
// hundred people on stage this was most of the time it took the tree to appear.
function prepareTemplate(scene) {
  scene.traverse((child) => {
    if (!child.isMesh) return;
    child.geometry = smoothReferenceGeometry(child.geometry);
    if (child.geometry) child.geometry.userData.shared = true;
  });
  scene.rotation.x = REFERENCE_MODEL_GROUND_ROTATION_X;
  scene.updateMatrixWorld(true);
  scene.userData.box = new THREE.Box3().setFromObject(scene);
  return scene;
}

function referenceModelFileNames(personStyle = 'simplified') {
  const names = [];
  const style = PERSON_STYLES.find((item) => item.id === personStyle) || PERSON_STYLES[0];
  for (const genderName of Object.values(REFERENCE_MODEL_GENDERS)) {
    names.push(`InteractiveTreePerson${genderName}${style.suffix}.dae`);
    names.push(`InteractiveTreePerson${genderName}FamilySearch.dae`);
  }
  return [...new Set(names)];
}

export function makeReferencePersonModel(node, palette, featured, personStyle = 'simplified', viewerOptions = {}) {
  const person = node?.person || node;
  const genderName = REFERENCE_MODEL_GENDERS[person?.gender] || REFERENCE_MODEL_GENDERS.unknown;
  const style = PERSON_STYLES.find((item) => item.id === personStyle) || PERSON_STYLES[0];
  const suffix = node?.status?.familySearch ? 'FamilySearch' : style.suffix;
  const fileName = `InteractiveTreePerson${genderName}${suffix}.dae`;
  const template = referenceModelCache.get(fileName);
  if (!template) return null;

  const wrapper = new THREE.Group();
  const clone = template.clone(true);
  // Honour the active person-colouring mode (byGender/byGeneration/byPedigree)
  // on the real .dae models too — previously they always reverted to gender.
  const colors = colorsForNode(node, palette, viewerOptions?.personColoringMode || 'byGender', viewerOptions);
  clone.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (child.material) {
      child.material = cloneAndRetintMaterial(child.material, colors, { preserveReferenceMaterial: suffix === 'FamilySearch' });
    }
  });
  wrapper.add(clone);
  const { box } = template.userData;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z) || 1;
  const targetSize = featured
    ? MAC_FAMILY_GRAPH_LAYOUT.featuredModelSize
    : MAC_FAMILY_GRAPH_LAYOUT.regularModelSize;
  const scale = targetSize / largest;
  // The template stands upright at the origin at its own size. Scale it, centre
  // its footprint on the node and sit its feet on the band.
  const upright = clone.scale.x;
  clone.scale.setScalar(upright * scale);
  clone.position.set(
    clone.position.x * scale - center.x * scale,
    clone.position.y * scale - center.y * scale,
    clone.position.z * scale - box.min.z * scale,
  );
  return wrapper;
}

function smoothReferenceGeometry(geometry) {
  if (!geometry) return geometry;
  const source = mergeVertices(geometry.clone(), 0.001);
  source.deleteAttribute?.('normal');
  source.computeVertexNormals?.();
  return source;
}

function softenColor(hex, amount) {
  const color = new THREE.Color(hex);
  color.lerp(new THREE.Color('#ffffff'), Math.max(0, Math.min(1, amount)));
  return color;
}

function cloneAndRetintMaterial(material, colors, options = {}) {
  if (Array.isArray(material)) return material.map((item) => cloneAndRetintMaterial(item, colors, options));
  const clone = material.clone();
  const name = String(clone.name || '').toLowerCase();
  clone.flatShading = false;
  clone.side = THREE.DoubleSide;
  if (options.preserveReferenceMaterial) {
    clone.roughness = 0.62;
    clone.metalness = 0;
    clone.needsUpdate = true;
    return clone;
  }
  // Native materials are matte Blinn (shininess 0, specular 0) but the bodies
  // read GLOSSY because of the strong overhead key light — so keep metalness 0,
  // no emissive, and a MODERATE roughness (~0.5) so the key produces a soft
  // sheen gradient (bright top → dark bottom), not a flat wash. Crucially the
  // native diffuse is the gender colour used DIRECTLY (no whitening) — our old
  // 24% softening washed the bodies out vs the vivid source.
  if (name.includes('skin')) {
    // Native skinMaterial diffuse = cream (1.0, 0.88, 0.80). Lower roughness so
    // the head shows the crisp top highlight the source has.
    clone.color = new THREE.Color(1.0, 0.88, 0.80);
    clone.emissive = new THREE.Color('#000000');
    clone.emissiveIntensity = 0;
    clone.roughness = 0.38;
    clone.metalness = 0;
  } else {
    clone.color = new THREE.Color(softenColor(colors.base, 0.06));
    clone.emissive = new THREE.Color('#000000');
    clone.emissiveIntensity = 0;
    clone.roughness = 0.44;
    clone.metalness = 0;
  }
  clone.needsUpdate = true;
  return clone;
}
