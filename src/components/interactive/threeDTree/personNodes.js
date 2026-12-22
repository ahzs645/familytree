import * as THREE from 'three';
import { Gender } from '../../../models/index.js';
import { ROOT_CARD, SKIN } from './constants.js';
import { personLabel } from './canvasLabels.js';
import { MAC_FAMILY_GRAPH_LAYOUT, PERSON_LABEL, personLabelScale } from './macTreeStyle.js';
import { makeReferencePersonModel } from './referenceModels.js';
import { colorsForGender, colorsForNode, isLivingPerson } from './personColors.js';
import { CANVAS_FONT, makeCanvasTexture, makePlaneFromTexture, makeSprite } from './threeUtils.js';

function hasNotes(person) {
  if (!person) return false;
  if (typeof person.hasNotes === 'boolean') return person.hasNotes;
  if (typeof person.notes === 'string') return person.notes.trim().length > 0;
  if (Array.isArray(person.notes)) return person.notes.length > 0;
  return false;
}

function hasMedia(person) {
  if (!person) return false;
  if (typeof person.hasMedia === 'boolean') return person.hasMedia;
  if (person.thumbnail) return true;
  if (Array.isArray(person.media)) return person.media.length > 0;
  return false;
}

function shouldDrawAvatar(viewerOptions) {
  return (viewerOptions?.personImageStyle || 'round') !== 'none';
}

function personWidthScale(viewerOptions) {
  return Number.isFinite(viewerOptions?.personWidth) ? viewerOptions.personWidth : 1;
}

function fontScaleFor(viewerOptions) {
  return Number.isFinite(viewerOptions?.fontSize) ? viewerOptions.fontSize : 1;
}

// Box Alignment (BuilderGenerationsAlignmentHint): our boxes are uniform height,
// so the visible difference is a modest vertical seat of the figure within its
// band — leading edge sits higher, baseline a touch lower than centered.
function boxAlignmentOffset(viewerOptions) {
  switch (viewerOptions?.boxAlignment) {
    case 'leading':
    case 'leadingUniform':
      return 22;
    case 'baseline':
      return -8;
    default:
      return 0;
  }
}

// Soft-shadow offset derived from the configurable shadow angle + distance.
// Defaults (distance 18, angle 315°) reproduce the prior hand-tuned down-right
// offset; `scale` lets the featured node throw a slightly longer shadow.
function shadowOffsetFor(viewerOptions, scale = 1) {
  const distance = Number.isFinite(viewerOptions?.shadowDistance) ? viewerOptions.shadowDistance : 18;
  const angleDeg = Number.isFinite(viewerOptions?.shadowAngle) ? viewerOptions.shadowAngle : 315;
  const rad = (angleDeg * Math.PI) / 180;
  return { x: Math.cos(rad) * distance * scale, y: Math.sin(rad) * distance * scale };
}

// Gold ring for the "Ordinances: By Color" display mode.
function makeOrdinanceRing(featured) {
  const radius = featured ? ROOT_CARD.w * 0.44 : 70;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, featured ? 4 : 3, 10, 96),
    new THREE.MeshBasicMaterial({ color: '#d6ad44', transparent: true, opacity: 0.85, depthWrite: false })
  );
  ring.position.set(0, featured ? 0 : 2, featured ? 34 : 24);
  ring.renderOrder = 15;
  return ring;
}

function makeLivingHalo(palette, featured) {
  const radius = featured ? ROOT_CARD.w * 0.5 : 76;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(radius, featured ? 3.4 : 2.6, 10, 96),
    new THREE.MeshBasicMaterial({
      color: '#39d97a',
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    })
  );
  halo.position.set(0, featured ? 0 : 2, featured ? 36 : 26);
  halo.renderOrder = 17;
  return halo;
}

export function makePersonNode(node, palette, personStyle, hovered = false, viewerOptions = {}, selected = false) {
  const group = new THREE.Group();
  const liftZ = hovered && viewerOptions?.liftPersonsOnMouseOver !== false ? 38 : 0;
  group.position.set(node.x, node.y, node.z + liftZ);
  group.userData.person = node.person;
  group.userData.node = node;
  // Minification of distant generations (Scale Ancestors/Descendants control).
  const minScale = Number.isFinite(node.scale) ? node.scale : 1;

  // Native FakeRoundShadowNode: centered under the figure (no directional
  // offset), sized 1.8×/1.65× the fitted footprint, and scaled with the whole
  // person object (minification shrinks the shadow too). Footprint ≈
  // regularModelSize wide × ~0.75 deep for the busts.
  const shadow = makeSoftShadow(
    palette,
    MAC_FAMILY_GRAPH_LAYOUT.regularModelSize * 1.8 * minScale,
    MAC_FAMILY_GRAPH_LAYOUT.regularModelSize * 0.75 * 1.65 * minScale,
    0.22
  );
  shadow.position.set(0, 12 + boxAlignmentOffset(viewerOptions), -20);
  shadow.renderOrder = 2;
  group.add(shadow);

  if (shouldDrawAvatar(viewerOptions)) {
    const model = makeMacPersonModel(node, palette, false, personStyle, viewerOptions);
    model.position.set(0, 12 + boxAlignmentOffset(viewerOptions), 6);
    model.scale.multiplyScalar(minScale);
    model.scale.x *= personWidthScale(viewerOptions);
    group.add(model);
  }

  if (viewerOptions?.displayFurtherPersonsIndicators !== false && hasMoreRelatives(node)) {
    group.add(makeFurtherRelativesMarker(node, palette, false));
  }
  if (hasStatusBadges(node, viewerOptions)) group.add(makeStatusBadges(node, false, viewerOptions, palette));
  if (viewerOptions?.highlightLivingPersons && isLivingPerson(node?.person)) {
    group.add(makeLivingHalo(palette, false));
  }
  if (node?.ordinance && viewerOptions?.ordinancesMode === 'color') group.add(makeOrdinanceRing(false));
  if (selected && !hovered) group.add(makeSelectionMark(false, palette, 'selection'));
  if (hovered) group.add(makeSelectionMark(false, palette, 'hover'));

  // Invisible low-poly proxy so pointer raycasts never touch the high-poly
  // reference model (full-model raycasts made every pointer-move ~370ms).
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(58 * minScale, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitProxy.position.set(0, -6 * minScale, 14);
  hitProxy.userData.hitProxy = true;
  group.add(hitProxy);

  if (viewerOptions?.displayLabels !== false) {
    group.add(makePersonLabel(node, palette, viewerOptions, {
      scale: personLabelScale(minScale),
      y: -PERSON_LABEL.top * minScale,
      hovered,
    }));
  }

  return group;
}

export function makeFeaturedNode(node, palette, personStyle, hovered = false, viewerOptions = {}, selected = false) {
  const group = new THREE.Group();
  const liftZ = hovered && viewerOptions?.liftPersonsOnMouseOver !== false ? 28 : 0;
  group.position.set(node.x, node.y, node.z + liftZ);
  group.userData.person = node.person;
  group.userData.node = node;

  const shadow = makeSoftShadow(
    palette,
    ROOT_CARD.w * MAC_FAMILY_GRAPH_LAYOUT.featuredShadowScale,
    ROOT_CARD.h * 0.96,
    0.21
  );
  const shadowOffset = shadowOffsetFor(viewerOptions, 1.45);
  shadow.position.set(shadowOffset.x, shadowOffset.y, -20);
  shadow.renderOrder = 2;
  group.add(shadow);

  const card = makePlaneFromTexture(makeFeaturedTexture(palette), ROOT_CARD.w, ROOT_CARD.h);
  card.position.set(0, 0, 0);
  card.renderOrder = 3;
  group.add(card);

  if (viewerOptions?.highlightLivingPersons && isLivingPerson(node?.person)) {
    group.add(makeLivingHalo(palette, true));
  }
  if (node?.ordinance && viewerOptions?.ordinancesMode === 'color') group.add(makeOrdinanceRing(true));
  if (hovered || selected) group.add(makeSelectionMark(true, palette, hovered ? 'hover' : 'selection'));

  if (shouldDrawAvatar(viewerOptions)) {
    // The bust stands at the medallion's top edge, like the native root.
    const model = makeMacPersonModel(node, palette, true, personStyle, viewerOptions);
    model.position.set(0, ROOT_CARD.h * 0.34 + boxAlignmentOffset(viewerOptions), 28);
    model.scale.x *= personWidthScale(viewerOptions);
    group.add(model);
  }
  if (viewerOptions?.displayLabels !== false) {
    group.add(makePersonLabel(node, palette, viewerOptions, { scale: 1.12, y: 34, z: 30, hovered }));
  }

  if (viewerOptions?.displayFurtherPersonsIndicators !== false && hasMoreRelatives(node)) {
    group.add(makeFurtherRelativesMarker(node, palette, true));
  }
  if (hasStatusBadges(node, viewerOptions)) group.add(makeStatusBadges(node, true, viewerOptions, palette));

  // Cheap raycast proxy covering the medallion (see makePersonNode).
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(ROOT_CARD.w * 0.42, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitProxy.position.set(0, 0, 16);
  hitProxy.userData.hitProxy = true;
  group.add(hitProxy);

  return group;
}

function makeMacPersonModel(node, palette, featured, personStyle, viewerOptions = {}) {
  const person = node?.person || node;
  const referenceModel = makeReferencePersonModel(node, palette, featured, personStyle, viewerOptions);
  if (referenceModel) return referenceModel;

  const group = new THREE.Group();
  const colors = colorsForNode(node, palette, viewerOptions?.personColoringMode || 'byGender', viewerOptions);
  const scale = featured ? 1.02 : 0.78;
  group.scale.setScalar(scale);

  const bottomMaterial = new THREE.MeshStandardMaterial({
    color: colors.deep,
    roughness: 0.46,
    metalness: 0.02,
    transparent: true,
    opacity: 0.72,
  });
  const topMaterial = new THREE.MeshStandardMaterial({
    color: colors.base,
    roughness: 0.28,
    metalness: 0.03,
    emissive: colors.base,
    emissiveIntensity: 0.08,
  });
  const skinMaterial = new THREE.MeshStandardMaterial({
    color: SKIN,
    roughness: 0.36,
    metalness: 0,
    emissive: '#ffe0b6',
    emissiveIntensity: 0.06,
  });

  const bodyShadow = makeSoftShadow(palette, 220, 76, 0.2);
  bodyShadow.position.set(14, 4, -18);
  bodyShadow.renderOrder = 3;
  group.add(bodyShadow);

  const bottomBody = new THREE.Mesh(new THREE.SphereGeometry(54, 48, 18), bottomMaterial);
  bottomBody.scale.set(1.42, 0.42, 0.36);
  bottomBody.position.set(0, 8, -2);
  bottomBody.castShadow = true;
  bottomBody.receiveShadow = true;
  group.add(bottomBody);

  const bodyNode = new THREE.Mesh(new THREE.SphereGeometry(53, 48, 18), topMaterial);
  bodyNode.scale.set(1.28, 0.34, 0.32);
  bodyNode.position.set(-8, 18, 10);
  bodyNode.castShadow = true;
  bodyNode.receiveShadow = true;
  group.add(bodyNode);

  const sideNode = new THREE.Mesh(new THREE.SphereGeometry(27, 32, 14), topMaterial);
  sideNode.scale.set(1.05, 0.74, 0.42);
  sideNode.position.set(-56, 18, 11);
  sideNode.castShadow = true;
  group.add(sideNode);

  const frontNode = new THREE.Mesh(new THREE.SphereGeometry(31, 32, 14), topMaterial);
  frontNode.scale.set(1.05, 0.68, 0.38);
  frontNode.position.set(44, 18, 13);
  frontNode.castShadow = true;
  group.add(frontNode);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(10, 15, 22, 24), skinMaterial);
  neck.position.set(0, 45, 20);
  neck.castShadow = true;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(featured ? 29 : 25, 36, 22), skinMaterial);
  head.scale.set(0.95, 1.02, 0.9);
  head.position.set(0, 67, 28);
  head.castShadow = true;
  group.add(head);

  const highlight = new THREE.Mesh(
    new THREE.SphereGeometry(featured ? 8 : 7, 18, 10),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false })
  );
  highlight.scale.set(1.25, 0.72, 0.3);
  highlight.position.set(-10, 78, 49);
  highlight.renderOrder = 10;
  group.add(highlight);

  return group;
}

function hasMoreRelatives(node) {
  const more = node?.more;
  if (!more) return false;
  return (more.parents || 0) > 0 || (more.families || 0) > 0 || (more.relatives || 0) > 0;
}

// One small teardrop "pin" pointing `dir` (+1 up toward hidden ancestors, -1
// down toward hidden descendants/secondary families) — a rounded head tapering
// to a point in the pointed direction, tinted by the person's resolved colour.
// Mirrors the native viewer's FurtherPersonsMark: the taper aims at where the
// hidden relatives live (down = this person's own families/children).
// Native FurtherPersonsMark (decompiled updateFurtherPersonMarkWithNodeRef:):
// a short capsule 0.39 native units long (×58 web), radius 0.025u, with a ball
// of radius 0.05u at the far end, tinted 0.75 × the person's resolved colour.
// Directions: parents (0,+1 toward parents), children (0,-1), male-partner
// slot (-1,0), female-partner slot (+1,0).
function makeFurtherPersonsPin(node, palette, featured, dirX, dirY, baseX, baseY, scale = 1) {
  const group = new THREE.Group();
  const base = new THREE.Color(colorsForGender(node?.person?.gender, palette).base);
  const color = base.multiplyScalar(0.75);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0 });
  const u = 58 * scale * (featured ? 1.2 : 1);
  const length = 0.39 * u;
  const radius = Math.max(1.1, 0.025 * u);
  const ballR = Math.max(2.1, 0.05 * u);
  const capsule = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, Math.max(2, length - radius * 2), 3, 10),
    material
  );
  // CapsuleGeometry's long axis is Y; rotate onto X for horizontal stubs.
  if (dirX !== 0) capsule.rotation.z = Math.PI / 2;
  capsule.position.set(dirX * length / 2, dirY * length / 2, 0);
  group.add(capsule);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(ballR, 16, 12), material);
  ball.position.set(dirX * length, dirY * length, 0);
  group.add(ball);
  group.position.set(baseX, baseY, 10);
  group.renderOrder = 19;
  return group;
}

// Directional "further relatives available" indicator — a pin above the person
// when ancestors are hidden, and below when descendants are hidden — mirroring
// the native viewer's FurtherPersonsMark (up=parents, down=children).
function makeFurtherRelativesMarker(node, palette, featured) {
  const group = new THREE.Group();
  const more = node?.more || {};
  const scale = Number.isFinite(node?.scale) ? node.scale : 1;
  const topY = featured ? ROOT_CARD.h * 0.5 + 8 : 58 * scale;
  const bottomY = featured ? -ROOT_CARD.h * 0.5 - 84 : -96 * scale;
  const male = node?.person?.gender === Gender.Male;
  let drew = false;
  if ((more.parents || 0) > 0) {
    group.add(makeFurtherPersonsPin(node, palette, featured, 0, 1, 0, topY, scale));
    drew = true;
  }
  if ((more.families || 0) > 0) {
    // A hidden spouse-family = a partner stub toward the missing partner's
    // slot (native: female-partner direction +X, male-partner -X) plus a
    // children pin hanging below — both visible in the reference close-ups.
    const dir = male ? 1 : -1;
    group.add(makeFurtherPersonsPin(node, palette, featured, dir, 0, dir * 20 * scale, 10 * scale, scale));
    group.add(makeFurtherPersonsPin(node, palette, featured, 0, -1, 0, bottomY, scale));
    drew = true;
  }
  // Fallback for a generic "more relatives" count with no direction.
  if (!drew && (more.relatives || 0) > 0) {
    group.add(makeFurtherPersonsPin(node, palette, featured, 0, -1, 0, bottomY, scale));
  }
  // Tag the marker so a click on any pin toggles expand-in-place for this person,
  // and add a generous transparent hit-pad so the small pin is easy to click.
  group.userData.expandFor = node?.id || node?.person?.recordName || null;
  const pad = new THREE.Mesh(
    new THREE.SphereGeometry(featured ? 22 : 18, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  pad.position.set(0, (more.parents || 0) > 0 && (more.families || 0) === 0 ? topY : bottomY, 12);
  pad.userData.expandFor = group.userData.expandFor;
  group.add(pad);
  return group;
}

function hasStatusBadges(node, viewerOptions = {}) {
  const fs = node?.status?.familySearch && viewerOptions.displayFamilySearchIcons !== false;
  const influential = node?.status?.influential && viewerOptions.displayInfluentialIcon;
  const ordinance = node?.ordinance && viewerOptions.ordinancesMode === 'icon';
  const duplicate = ['High', 'Medium'].includes(node?.status?.duplicateRisk);
  return Boolean(fs || influential || ordinance || duplicate);
}

function makeStatusBadges(node, featured, viewerOptions, palette) {
  const badges = [];
  if (node.status?.familySearch && viewerOptions.displayFamilySearchIcons !== false) {
    badges.push({ label: 'FS', fill: palette.male, stroke: palette.maleDeep });
  }
  if (node.status?.influential && viewerOptions.displayInfluentialIcon) {
    badges.push({ label: 'I', fill: '#7c3aed', stroke: '#5b239e' });
  }
  if (node.ordinance && viewerOptions.ordinancesMode === 'icon') {
    badges.push({ label: 'T', fill: '#c79a3a', stroke: '#8a6a1f' });
  }
  if (node.status?.duplicateRisk === 'High') badges.push({ label: 'D', fill: '#b42318', stroke: '#7a1710' });
  if (node.status?.duplicateRisk === 'Medium') badges.push({ label: 'D', fill: '#b7791f', stroke: '#7c4d12' });
  const group = new THREE.Group();
  const size = featured ? 36 : 28;
  const gap = featured ? 8 : 6;
  badges.forEach((badge, index) => {
    const texture = makeCanvasTexture(96, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 36, 0, Math.PI * 2);
      ctx.fillStyle = palette.card;
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = badge.stroke;
      ctx.stroke();
      ctx.fillStyle = badge.fill;
      ctx.font = `600 ${badge.label.length > 1 ? 30 : 38}px ${CANVAS_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.label, w / 2, h / 2 + 1);
    });
    const plane = makePlaneFromTexture(texture, size, size);
    plane.position.set(index * (size + gap), 0, 0);
    plane.material.depthTest = false;
    plane.renderOrder = 21;
    group.add(plane);
  });
  group.position.set(
    featured ? -ROOT_CARD.w * 0.38 : -58,
    featured ? -ROOT_CARD.h * 0.35 : -20,
    featured ? 48 : 38
  );
  return group;
}


function makeSoftShadow(palette, width, height, opacity) {
  const texture = makeCanvasTexture(360, 180, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const color = colorToRgb(palette.shadow);
    const gradient = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.06, w * 0.5, h * 0.5, w * 0.48);
    gradient.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${opacity})`);
    gradient.addColorStop(0.38, `rgba(${color.r}, ${color.g}, ${color.b}, ${opacity * 0.52})`);
    gradient.addColorStop(0.78, `rgba(${color.r}, ${color.g}, ${color.b}, ${opacity * 0.12})`);
    gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
  const shadow = makePlaneFromTexture(texture, width, height);
  shadow.material.depthWrite = false;
  return shadow;
}

function colorToRgb(color) {
  const parsed = new THREE.Color(color);
  return {
    r: Math.round(parsed.r * 255),
    g: Math.round(parsed.g * 255),
    b: Math.round(parsed.b * 255),
  };
}

function makeSelectionMark(featured, palette, mode = 'selection') {
  const radius = featured ? ROOT_CARD.w * 0.46 : 68;
  const material = new THREE.MeshBasicMaterial({
    color: palette.accent,
    transparent: true,
    opacity: mode === 'hover' ? 0.5 : 0.95,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, featured ? 5 : 3.6, 8, 88), material);
  ring.position.set(0, featured ? 0 : 2, featured ? 38 : 28);
  ring.renderOrder = 16;
  return ring;
}

// lucide "sticky-note" and "image", on a 24 unit grid.
const DETAIL_ICONS = {
  notes: 'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8ZM15 3v4a2 2 0 0 0 2 2h4',
  media: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM21 15l-3-3a2 2 0 0 0-3 0l-9 9M11 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
};

const TEXTURE_SCALE = 5;
let measuringContext = null;

function measuring() {
  measuringContext ||= document.createElement('canvas').getContext('2d');
  return measuringContext;
}

/**
 * Name and details under a figure. A sprite, so the text always faces the
 * reader at its real size instead of lying foreshortened on the floor.
 */
function makePersonLabel(node, palette, viewerOptions, { scale, y, z = 8, hovered }) {
  const label = personLabel(node, viewerOptions);
  const icons = [
    viewerOptions.displayNotesIcon && hasNotes(node.person) ? 'notes' : null,
    viewerOptions.displayMediaIcon && hasMedia(node.person) ? 'media' : null,
  ].filter(Boolean);
  const { width, nameSize, nameLine, maxNameLines, detailSize, detailLine } = PERSON_LABEL;
  const nameFont = `600 ${nameSize}px ${CANVAS_FONT}`;
  const ruler = measuring();
  ruler.font = nameFont;
  const lines = wrapMeasuredText(ruler, label.name, width - 4, maxNameLines);
  const height = lines.length * nameLine + (label.details.length + (icons.length ? 1 : 0)) * detailLine + 4;

  const texture = makeCanvasTexture(width, height, (ctx) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // A thin edge in the page colour keeps the name readable over a line.
    ctx.strokeStyle = palette.background;
    ctx.lineWidth = 2.5;
    let cursor = nameLine / 2 + 1;
    const write = (text, font, color) => {
      ctx.direction = isRtlText(text) ? 'rtl' : 'ltr';
      ctx.font = font;
      const fitted = fitText(ctx, text, width - 4);
      ctx.globalAlpha = 0.55;
      ctx.strokeText(fitted, width / 2, cursor);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.fillText(fitted, width / 2, cursor);
    };
    for (const line of lines) {
      write(line, nameFont, palette.text);
      cursor += nameLine;
    }
    cursor += (detailLine - nameLine) / 2;
    for (const detail of label.details) {
      write(detail, `400 ${detailSize}px ${CANVAS_FONT}`, palette.muted);
      cursor += detailLine;
    }
    icons.forEach((icon, index) => {
      ctx.save();
      ctx.translate(width / 2 + (index - icons.length / 2) * 15, cursor - 6);
      ctx.scale(0.5, 0.5);
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.muted;
      ctx.stroke(new Path2D(DETAIL_ICONS[icon]));
      ctx.restore();
    });
  }, { scale: TEXTURE_SCALE });

  const enlarge = hovered && viewerOptions?.enlargeNameBadgesOnMouseOver !== false ? 1.15 : 1;
  const size = scale * fontScaleFor(viewerOptions) * enlarge;
  const sprite = makeSprite(texture, width * size, height * size);
  sprite.center.set(0.5, 1);
  sprite.position.set(0, y, z);
  sprite.renderOrder = hovered ? 24 : 14;
  // Pressing the name is pressing the person.
  sprite.userData.hitProxy = true;
  return sprite;
}

function makeFeaturedTexture(palette) {
  return makeCanvasTexture(460, 460, (ctx, w, h) => {
    const radius = w * 0.38;
    ctx.shadowColor = palette.shadow;
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 5;
    ctx.strokeStyle = palette.cardRing;
    ctx.stroke();
  });
}

function isRtlText(value) {
  return /[\u0590-\u08ff]/.test(String(value || ''));
}

function wrapMeasuredText(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  const limited = lines.slice(0, maxLines);
  if (words.join(' ') !== limited.join(' ')) {
    limited[limited.length - 1] = fitText(ctx, `${limited[limited.length - 1]}…`, maxWidth);
  } else {
    limited[limited.length - 1] = fitText(ctx, limited[limited.length - 1], maxWidth);
  }
  return limited;
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let fitted = String(text || '');
  while (fitted.length > 1 && ctx.measureText(`${fitted}…`).width > maxWidth) {
    fitted = fitted.slice(0, -1);
  }
  return `${fitted.trimEnd().replace(/…$/, '')}…`;
}
