import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Stylized 3D Animated Seated Players Module (White & Black)
 * -----------------------------------------------------------------------------
 * - Original minimalist stylized vinyl/studio-toon characters (zero copyrighted
 *   mascots/logos) with glossy blinking eyes that track pieces, animated brows,
 *   mood reactions (idle / move / capture / check / win / lose), thin dark
 *   inverted-hull outlines, crisp collared shirts, and heart-side (anatomical
 *   left) chest pockets displaying each player's live Name on a 1024x512 canvas.
 * - Preserves optional custom rigged humanoid .glb loader at:
 *     ./models/player_white.glb & ./models/player_black.glb
 *   gated via ./models/manifest.json (zero 404 console spam by default).
 * - Compact scale seated cleanly behind the board frame so all 64 squares and
 *   both side trays stay completely unobstructed.
 */

export const STUDIO_FLOOR_Y = -4.35;
export const CHAIR_SEAT_TOP_Y = -1.78;
export const PLAYER_SEAT_Z = 7.45; // Seated comfortably back from frame edge (|z| = 4.73)

export const SHIRT_PRESETS = [
  { name: 'Ivory', hex: '#efe8da' },
  { name: 'Navy', hex: '#233b66' },
  { name: 'Crimson', hex: '#9e2a38' },
  { name: 'Forest', hex: '#235c43' },
  { name: 'Charcoal', hex: '#303640' },
  { name: 'Amber', hex: '#c78328' },
];

export const SKIN_PRESETS = [
  { name: 'Fair', hex: '#f1c7a7' },
  { name: 'Warm', hex: '#e0aa83' },
  { name: 'Olive', hex: '#c68d62' },
  { name: 'Tan', hex: '#a46e48' },
  { name: 'Deep', hex: '#71472c' },
];

export const HAIR_PRESETS = [
  { name: 'Espresso', hex: '#231b17' },
  { name: 'Chestnut', hex: '#523424' },
  { name: 'Auburn', hex: '#7d3a24' },
  { name: 'Golden', hex: '#b88b4a' },
  { name: 'Silver', hex: '#b8bdc6' },
  { name: 'Midnight', hex: '#141824' },
];

export const DEFAULT_PLAYER_STYLES = {
  w: {
    name: 'White',
    shirtColor: '#efe8da',
    hairColor: '#2a201b',
    skinTone: '#e8b996',
    accentColor: '#233b66',
  },
  b: {
    name: 'Black',
    shirtColor: '#233b66',
    hairColor: '#181414',
    skinTone: '#c68d62',
    accentColor: '#e0b863',
  },
};

// Scratch math vectors (zero per-frame GC allocations)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vHeadWorld = new THREE.Vector3();
const _vFadeTarget = new THREE.Vector3();
const _qTemp = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * Computes luminance contrast color (#12161e or #f8f6f0) for readable pocket text.
 */
function getContrastTextColor(hex) {
  const c = new THREE.Color(hex || '#333333');
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum > 0.36 ? '#141821' : '#fbf8f2';
}

/**
 * Crisp 1024x512 CanvasTexture for the player's anatomical left (heart-side) chest pocket.
 * Always reads left-to-right, upright, never mirrored, never upside-down.
 */
function drawChestPocketCanvas(canvas, { name, shirtColor, accentColor }) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Subtle woven shirt background matching shirtColor
  ctx.fillStyle = shirtColor || '#efe8da';
  ctx.fillRect(0, 0, w, h);

  // Fine high-DPI Oxford fabric crosshatch texture
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.055)';
  for (let y = 0; y < h; y += 8) ctx.fillRect(0, y, w, 2);

  // Top accent/pocket trim band
  const bandH = 92;
  ctx.fillStyle = accentColor || '#233b66';
  ctx.fillRect(0, 0, w, bandH);

  // Subtle highlight bevel along bottom of trim band
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(0, bandH, w, 6);

  // Crisp stitched pocket border inside perimeter
  const pad = 28;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 7;
  ctx.setLineDash([20, 14]);
  ctx.strokeRect(pad, pad + 6, w - pad * 2, h - pad * 2 - 12);
  ctx.setLineDash([]);

  // Embroidered label line
  const textColor = getContrastTextColor(shirtColor);
  const rawName = (name || 'Player').trim() || 'Player';

  // Auto-scale font size and gracefully truncate only if extremely long
  let display = rawName;
  const maxTextWidth = w - 120;
  let fontSize = 166;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const measureWithSize = (str, size) => {
    ctx.font = `800 ${size}px 'Segoe UI', system-ui, -apple-system, sans-serif`;
    return ctx.measureText(str).width;
  };

  while (fontSize > 74 && measureWithSize(display, fontSize) > maxTextWidth) {
    fontSize -= 6;
  }
  if (measureWithSize(display, fontSize) > maxTextWidth) {
    while (display.length > 2 && measureWithSize(`${display}…`, fontSize) > maxTextWidth) {
      display = display.slice(0, -1);
    }
    display = `${display}…`;
  }

  // Crisp subtle outline + drop shadow for embroidered legibility on ANY shirt color
  const textY = bandH + (h - bandH) * 0.5;
  ctx.font = `800 ${fontSize}px 'Segoe UI', system-ui, -apple-system, sans-serif`;
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = textColor === '#141821' ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.58)';
  ctx.strokeText(display, w / 2, textY);

  ctx.fillStyle = textColor;
  ctx.fillText(display, w / 2, textY);

  // Subtle decorative bottom stitch dot
  ctx.fillStyle = accentColor || '#233b66';
  ctx.beginPath();
  ctx.arc(w / 2, h - 52, 12, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Generates crisp subtle Oxford cotton fabric weave CanvasTexture for shirts.
 */
function createShirtWeaveTexture(maxAniso = 4) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f6f6f6';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const checker = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = checker ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.065)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural fine-grain leather CanvasTexture for armchairs.
 */
function createLeatherTextures(baseRGB = [34, 24, 20], maxAniso = 4) {
  const size = 256;
  const cColor = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  cColor.width = cBump.width = size;
  cColor.height = cBump.height = size;
  const ctxC = cColor.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);

  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = Math.sin(x * 0.28) * Math.cos(y * 0.26) * 0.5 + (rand() - 0.5) * 0.9;
      const tuft =
        Math.pow(Math.abs(Math.sin((x / size) * Math.PI * 4)), 6) *
        Math.pow(Math.abs(Math.sin((y / size) * Math.PI * 4)), 6);
      const shade = 1 + n * 0.14 - tuft * 0.28;
      const idx = (y * size + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, baseRGB[0] * shade));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, baseRGB[1] * shade));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, baseRGB[2] * shade));
      imgC.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 138 + n * 48 - tuft * 68));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const map = new THREE.CanvasTexture(cColor);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAniso;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

/**
 * Pure analytical 2-Bone Arm IK solver calibrated for compact stylized players.
 * Exported for automated 64-square reach verification.
 */
export function solveTwoBoneIK(
  shoulderWorld,
  targetWorld,
  poleHintWorld,
  upperLen,
  foreLen,
  opts = {}
) {
  const minFloorY = opts.minElbowY ?? 0.48;
  const maxReachRatio = opts.maxReachRatio ?? 0.988;
  const minReach = Math.max(0.25, Math.abs(upperLen - foreLen) + 0.14);
  const maxReach = (upperLen + foreLen) * maxReachRatio;

  const toTarget = new THREE.Vector3().subVectors(targetWorld, shoulderWorld);
  const rawDist = toTarget.length();
  const dir = rawDist > 1e-5 ? toTarget.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);
  const d = Math.max(minReach, Math.min(maxReach, rawDist));

  const x = (upperLen * upperLen - foreLen * foreLen + d * d) / (2 * d);
  const ySq = Math.max(0, upperLen * upperLen - x * x);
  const y = Math.sqrt(ySq);

  const poleVec = new THREE.Vector3().subVectors(poleHintWorld, shoulderWorld);
  const bend = poleVec.clone().addScaledVector(dir, -poleVec.dot(dir));
  if (bend.lengthSq() < 1e-5) {
    bend.set(0, -1, 0).addScaledVector(dir, dir.y);
    if (bend.lengthSq() < 1e-5) bend.set(1, 0, 0);
  }
  bend.normalize();

  const elbowWorld = shoulderWorld
    .clone()
    .addScaledVector(dir, x)
    .addScaledVector(bend, y);

  if (elbowWorld.y < minFloorY) {
    elbowWorld.y = minFloorY;
    const toE = elbowWorld.clone().sub(shoulderWorld);
    if (toE.lengthSq() > 1e-5) {
      toE.setLength(upperLen);
      elbowWorld.copy(shoulderWorld).add(toE);
      if (elbowWorld.y < minFloorY) elbowWorld.y = minFloorY;
    }
  }

  const handWorld = shoulderWorld.clone().addScaledVector(dir, d);

  return {
    elbowWorld,
    handWorld,
    rawDist,
    reachableDist: d,
    clamped: rawDist > maxReach,
    upperDist: shoulderWorld.distanceTo(elbowWorld),
    foreDist: elbowWorld.distanceTo(handWorld),
  };
}

/**
 * Dynamic leaning shoulder pose calibrated for compact character scale (`~0.80x` previous).
 * Seated at z = ±7.45 so shoulders never overhang the A–H / 1–8 outer squares at rest.
 */
export function computeLeaningShoulderPose(side, worldTarget, leanAmount = 0) {
  const sSign = side === 'w' ? 1 : -1;
  const baseZ = sSign * 6.65;
  const baseX = sSign * 1.72;
  const baseY = 2.38;

  const depthProgress = THREE.MathUtils.clamp(
    (sSign > 0 ? 3.8 - worldTarget.z : worldTarget.z + 3.8) / 7.6,
    0,
    1
  );
  const lateralOffset = (worldTarget.x - baseX) * 0.36;

  // Natural forward lean toward target square keeps arms un-snapped across ranks 1–8
  const forwardLean = (1.1 + depthProgress * 3.15) * leanAmount;
  const dropY = (0.14 + depthProgress * 0.45) * leanAmount;
  const shiftX = THREE.MathUtils.clamp(lateralOffset, -1.75, 1.75) * leanAmount;

  return {
    shoulderWorld: new THREE.Vector3(baseX + shiftX, baseY - dropY, baseZ - sSign * forwardLean),
    torsoPitch: (0.04 + depthProgress * 0.42) * leanAmount,
    torsoYaw: THREE.MathUtils.clamp(-sSign * (worldTarget.x - baseX) * 0.055, -0.34, 0.34) * leanAmount,
  };
}

function alignSegmentBetween(mesh, start, end, length) {
  _vA.copy(start).add(end).multiplyScalar(0.5);
  mesh.position.copy(_vA);
  _vB.subVectors(end, start);
  const dist = _vB.length();
  if (dist > 1e-4) {
    _vB.divideScalar(dist);
    _qTemp.setFromUnitVectors(_upAxis, _vB);
    mesh.quaternion.copy(_qTemp);
    mesh.scale.set(1, dist / length, 1);
  }
}

/**
 * Adds a crisp subtle thin dark inverted-hull outline around a stylized mesh.
 */
function addOutlineMesh(parent, geometry, outlineMat, thickness = 1.032) {
  const hull = new THREE.Mesh(geometry, outlineMat);
  hull.scale.multiplyScalar(thickness);
  hull.renderOrder = -1;
  parent.add(hull);
  return hull;
}

const BONE_ALIASES = {
  hips: ['hips', 'pelvis', 'hip'],
  spine: ['spine1', 'spine', 'torso', 'abdomen'],
  chest: ['spine2', 'chest', 'upperchest'],
  neck: ['neck'],
  head: ['head'],
  rightShoulder: ['rightshoulder', 'r_shoulder', 'clavicle_r', 'shoulderr'],
  rightUpperArm: ['rightarm', 'rightupperarm', 'upperarm_r', 'r_upperarm', 'armr'],
  rightForearm: ['rightforearm', 'rightlowerarm', 'lowerarm_r', 'forearm_r', 'r_forearm'],
  rightHand: ['righthand', 'hand_r', 'r_hand'],
  leftUpperArm: ['leftarm', 'leftupperarm', 'upperarm_l', 'l_upperarm', 'arml'],
  leftForearm: ['leftforearm', 'leftlowerarm', 'lowerarm_l', 'forearm_l', 'l_forearm'],
  leftHand: ['lefthand', 'hand_l', 'l_hand'],
};

function detectHumanoidBones(root) {
  const found = {};
  const bones = [];
  root.traverse((obj) => {
    if (obj.isBone) bones.push(obj);
  });
  const normalize = (s) => s.toLowerCase().replace(/mixamorig:?/g, '').replace(/[^a-z0-9_]/g, '');
  for (const [slot, aliases] of Object.entries(BONE_ALIASES)) {
    for (const alias of aliases) {
      const match = bones.find((b) => {
        const n = normalize(b.name);
        return n === alias || n.endsWith(alias);
      });
      if (match) {
        found[slot] = { bone: match, restQuat: match.quaternion.clone() };
        break;
      }
    }
  }
  return found;
}

function snapObjectBottomToY(obj, targetY) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.y += targetY - box.min.y;
    obj.updateMatrixWorld(true);
  }
}

export class SeatedPlayersSystem {
  constructor(scene, sharedMaterials = {}) {
    this.scene = scene;
    this.enabled = false;
    this.mode = 'classic';
    this.time = 0;

    this.maxAniso = sharedMaterials.maxAniso || 4;
    this.styles = {
      w: { ...DEFAULT_PLAYER_STYLES.w },
      b: { ...DEFAULT_PLAYER_STYLES.b },
    };

    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.defaultTableObjects = sharedMaterials.defaultTableObjects || [];
    this.tableMat = sharedMaterials.tableMat || new THREE.MeshStandardMaterial({ color: 0x26252a, roughness: 0.78 });
    this.brassMat = sharedMaterials.brassMat || new THREE.MeshStandardMaterial({ color: 0xdab76d, roughness: 0.28, metalness: 0.88 });

    // Shared crisp procedural fabrics
    this.shirtWeaveTex = createShirtWeaveTexture(this.maxAniso);
    this.leatherTex = createLeatherTextures([36, 26, 22], this.maxAniso);
    this.leatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x2d201a,
      map: this.leatherTex.map,
      bumpMap: this.leatherTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.06,
      clearcoat: 0.28,
      clearcoatRoughness: 0.38,
    });
    this.chairWoodMat = new THREE.MeshPhysicalMaterial({
      color: 0x352014,
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.52,
      clearcoatRoughness: 0.2,
    });

    // Gaze, active action, and mood state initialized BEFORE building players
    this.activeAction = null;
    this.lookTarget = new THREE.Vector3(0, 0.4, 0);
    this._gazeTimer = 0;
    this.moods = {
      w: { type: 'idle', timer: 0 },
      b: { type: 'idle', timer: 0 },
    };

    this._buildRoomAndTable();
    this._buildArmchairs();

    this.players = {
      w: this._createStylizedPlayer('w'),
      b: this._createStylizedPlayer('b'),
    };
    this.root.add(this.players.w.group);
    this.root.add(this.players.b.group);

    this._loadOptionalGLBPlayers();
  }

  _buildRoomAndTable() {
    const floorGeo = new THREE.CircleGeometry(38, 64);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0x101218,
      roughness: 0.74,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, this.floorMat);
    floor.position.y = STUDIO_FLOOR_Y;
    floor.receiveShadow = true;
    this.root.add(floor);

    const rugRingGeo = new THREE.RingGeometry(11.4, 11.55, 72);
    rugRingGeo.rotateX(-Math.PI / 2);
    const rugRing = new THREE.Mesh(rugRingGeo, this.brassMat);
    rugRing.position.y = STUDIO_FLOOR_Y + 0.008;
    this.root.add(rugRing);

    // Tailored oval/rounded luxury chess table supporting board + both side trays
    const w = 16.5;
    const d = 10.9;
    const r = 1.65;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -d / 2);
    shape.lineTo(w / 2 - r, -d / 2);
    shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    shape.lineTo(w / 2, d / 2 - r);
    shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
    shape.lineTo(-w / 2 + r, d / 2);
    shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
    shape.lineTo(-w / 2, -d / 2 + r);
    shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);

    const topGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.5,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 24,
    });
    topGeo.rotateX(Math.PI / 2);

    this.ovalTableMesh = new THREE.Mesh(topGeo, this.tableMat);
    this.ovalTableMesh.position.y = -0.445;
    this.ovalTableMesh.receiveShadow = true;
    this.ovalTableMesh.castShadow = true;
    this.root.add(this.ovalTableMesh);

    const edgePts = shape.getPoints(72).map((p) => new THREE.Vector3(p.x, -0.435, -p.y));
    const edgeCurve = new THREE.CatmullRomCurve3(edgePts, true);
    this.ovalTrimMesh = new THREE.Mesh(new THREE.TubeGeometry(edgeCurve, 96, 0.04, 8, true), this.brassMat);
    this.root.add(this.ovalTrimMesh);

    const pedGeo = new THREE.CylinderGeometry(1.1, 1.65, 3.45, 28);
    [-4.3, 4.3].forEach((px) => {
      const ped = new THREE.Mesh(pedGeo, this.chairWoodMat);
      ped.position.set(px, -2.62, 0);
      ped.castShadow = true;
      ped.receiveShadow = true;
      this.root.add(ped);
      snapObjectBottomToY(ped, STUDIO_FLOOR_Y);

      const footRing = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.16, 28), this.brassMat);
      footRing.position.set(px, STUDIO_FLOOR_Y + 0.08, 0);
      this.root.add(footRing);
    });
  }

  _buildArmchairs() {
    this.chairs = {
      w: this._createLuxuryArmchair('w'),
      b: this._createLuxuryArmchair('b'),
    };
    this.root.add(this.chairs.w);
    this.root.add(this.chairs.b);
  }

  _createLuxuryArmchair(side) {
    const chair = new THREE.Group();
    const sSign = side === 'w' ? 1 : -1;

    const legGeo = new THREE.CylinderGeometry(0.15, 0.095, 2.25, 12);
    [
      [-1.7, -1.4],
      [1.7, -1.4],
      [-1.7, 1.45],
      [1.7, 1.45],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, this.chairWoodMat);
      leg.position.set(lx, -3.15, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      chair.add(leg);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.2, 12), this.brassMat);
      cap.position.set(lx, -4.18, lz);
      chair.add(cap);
    });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.34, 3.55), this.chairWoodMat);
    frame.position.set(0, -2.22, 0);
    frame.castShadow = true;
    frame.receiveShadow = true;
    chair.add(frame);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.38, 3.32), this.leatherMat);
    cushion.position.set(0, -1.96, -0.05);
    cushion.receiveShadow = true;
    cushion.castShadow = true;
    chair.add(cushion);

    const back = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.85, 0.5), this.leatherMat);
    back.position.set(0, 0.06, 1.48);
    back.rotation.x = 0.07;
    back.castShadow = true;
    back.receiveShadow = true;
    chair.add(back);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 0.6), this.chairWoodMat);
    crest.position.set(0, 2.0, 1.62);
    crest.castShadow = true;
    chair.add(crest);

    const studGeo = new THREE.SphereGeometry(0.05, 8, 8);
    for (const sx of [-1.92, 1.92]) {
      for (let i = 0; i < 5; i++) {
        const st = new THREE.Mesh(studGeo, this.brassMat);
        st.position.set(sx, -1.2 + i * 0.68, 1.26 + i * 0.05);
        chair.add(st);
      }
    }

    for (const sideX of [-1.95, 1.95]) {
      const postF = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.65, 10), this.chairWoodMat);
      postF.position.set(sideX, -1.24, -1.12);
      postF.castShadow = true;
      chair.add(postF);

      const armBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 2.75), this.chairWoodMat);
      armBar.position.set(sideX, -0.4, 0.16);
      armBar.castShadow = true;
      chair.add(armBar);

      const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 2.05), this.leatherMat);
      armPad.position.set(sideX, -0.24, 0.04);
      armPad.receiveShadow = true;
      chair.add(armPad);
    }

    chair.position.set(0, 0, sSign * (PLAYER_SEAT_Z + 0.34));
    chair.rotation.y = side === 'w' ? 0 : Math.PI;
    snapObjectBottomToY(chair, STUDIO_FLOOR_Y);
    return chair;
  }

  /**
   * Builds an original, compact, ultra-crisp stylized 3D animated cartoon character
   * in local space facing +Z (character's anatomical left / heart side is +X).
   * Black sits with rotation.y = 0 (faces +Z); White sits with rotation.y = PI (faces -Z).
   */
  _createStylizedPlayer(side) {
    const isWhite = side === 'w';
    const sSign = isWhite ? 1 : -1;
    const style = this.styles[side];

    // Local wrapper oriented so +Z is ALWAYS the character's front face & chest!
    const root = new THREE.Group();
    root.position.set(0, 0, sSign * PLAYER_SEAT_Z);
    root.rotation.y = isWhite ? Math.PI : 0;

    // Materials (cloned per player so proximity fade & live color editing stay independent)
    const shirtMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(style.shirtColor),
      map: this.shirtWeaveTex,
      roughness: 0.62,
      metalness: 0.02,
      clearcoat: 0.08,
      transparent: true,
      opacity: 1.0,
    });
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(style.skinTone),
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.18,
      clearcoatRoughness: 0.52,
      transparent: true,
      opacity: 1.0,
    });
    const hairMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(style.hairColor),
      roughness: 0.42,
      metalness: 0.08,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
      transparent: true,
      opacity: 1.0,
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(style.accentColor),
      roughness: 0.36,
      metalness: 0.18,
      clearcoat: 0.26,
      transparent: true,
      opacity: 1.0,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x20252e,
      roughness: 0.72,
      transparent: true,
      opacity: 1.0,
    });
    const shoeMat = new THREE.MeshPhysicalMaterial({
      color: 0x16181f,
      roughness: 0.34,
      clearcoat: 0.45,
      transparent: true,
      opacity: 1.0,
    });
    const scleraMat = new THREE.MeshStandardMaterial({
      color: 0xfbfbff,
      roughness: 0.14,
      transparent: true,
      opacity: 1.0,
    });
    const pupilMat = new THREE.MeshBasicMaterial({
      color: 0x151821,
      transparent: true,
      opacity: 1.0,
    });
    const shineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
    });
    const mouthMat = new THREE.MeshBasicMaterial({
      color: 0x3b2220,
      transparent: true,
      opacity: 0.92,
    });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x14151b,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.82,
    });

    // High-DPI 1024x512 heart-side (anatomical left) chest pocket CanvasTexture
    const pocketCanvas = document.createElement('canvas');
    pocketCanvas.width = 1024;
    pocketCanvas.height = 512;
    drawChestPocketCanvas(pocketCanvas, style);
    const pocketTex = new THREE.CanvasTexture(pocketCanvas);
    pocketTex.colorSpace = THREE.SRGBColorSpace;
    pocketTex.anisotropy = this.maxAniso;
    pocketTex.needsUpdate = true;

    const pocketFrontMat = new THREE.MeshStandardMaterial({
      map: pocketTex,
      roughness: 0.52,
      metalness: 0.04,
      transparent: true,
      opacity: 1.0,
    });

    const fadeMaterials = [
      shirtMat,
      skinMat,
      hairMat,
      accentMat,
      pantsMat,
      shoeMat,
      scleraMat,
      pupilMat,
      shineMat,
      mouthMat,
      outlineMat,
      pocketFrontMat,
    ];

    // ---- Lower Body (Seated comfortably on chair cushion, shoes flush on floor) ----
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.78, 1.58), pantsMat);
    pelvis.position.set(0, CHAIR_SEAT_TOP_Y + 0.38, -0.05);
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;
    root.add(pelvis);

    const thighGeo = new THREE.CapsuleGeometry(0.54, 1.75, 8, 16);
    thighGeo.rotateX(Math.PI / 2);
    const calfGeo = new THREE.CapsuleGeometry(0.42, 1.95, 8, 14);
    const shoeGeo = new THREE.BoxGeometry(0.72, 0.38, 1.38);

    for (const sx of [-0.74, 0.74]) {
      const thigh = new THREE.Mesh(thighGeo, pantsMat);
      thigh.position.set(sx, CHAIR_SEAT_TOP_Y + 0.32, 1.25);
      thigh.castShadow = true;
      root.add(thigh);

      const calf = new THREE.Mesh(calfGeo, pantsMat);
      calf.position.set(sx, CHAIR_SEAT_TOP_Y - 1.2, 2.22);
      calf.castShadow = true;
      root.add(calf);

      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(sx, STUDIO_FLOOR_Y + 0.19, 2.55);
      shoe.castShadow = true;
      root.add(shoe);
    }

    // ---- Upper Torso Pivot (Leans forward subtly during moves/curiosity) ----
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, CHAIR_SEAT_TOP_Y + 0.65, -0.02);
    root.add(torsoPivot);

    // Compact rounded matte-vinyl collared shirt torso
    const torsoGeo = new THREE.CylinderGeometry(1.48, 1.26, 2.95, 28);
    torsoGeo.scale(1.16, 1, 0.74);
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.position.set(0, 1.48, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    torsoPivot.add(torso);
    addOutlineMesh(torso, torsoGeo, outlineMat, 1.036);

    // Rounded shoulders cap
    const shBridgeGeo = new THREE.CapsuleGeometry(0.56, 2.48, 10, 20);
    shBridgeGeo.rotateZ(Math.PI / 2);
    const shBridge = new THREE.Mesh(shBridgeGeo, shirtMat);
    shBridge.position.set(0, 2.86, 0.0);
    shBridge.castShadow = true;
    torsoPivot.add(shBridge);

    // Button-down shirt placket & crisp glossy buttons along chest front (+Z)
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.55, 0.08), accentMat);
    placket.position.set(0, 1.62, 1.04);
    torsoPivot.add(placket);

    const btnGeo = new THREE.SphereGeometry(0.062, 10, 10);
    [0.85, 1.42, 1.98, 2.5].forEach((by) => {
      const btn = new THREE.Mesh(btnGeo, scleraMat);
      btn.position.set(0, by, 1.095);
      torsoPivot.add(btn);
    });

    // Neat folded collared shirt flaps around neckline
    const collarGeo = new THREE.BoxGeometry(0.66, 0.34, 0.14);
    for (const cx of [-0.46, 0.46]) {
      const flap = new THREE.Mesh(collarGeo, shirtMat);
      flap.position.set(cx, 2.86, 0.88);
      flap.rotation.z = cx > 0 ? 0.36 : -0.36;
      flap.rotation.y = cx > 0 ? -0.32 : 0.32;
      flap.rotation.x = 0.25;
      torsoPivot.add(flap);
    }

    const neckBand = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.095, 10, 28), accentMat);
    neckBand.rotation.x = Math.PI / 2;
    neckBand.position.set(0, 2.98, 0.06);
    torsoPivot.add(neckBand);

    // ---- HEART-SIDE LEFT CHEST POCKET (+X on +Z front = Anatomical Left!) ----
    const pocketW = 1.06;
    const pocketH = 0.56;
    const pocketGroup = new THREE.Group();
    // Proud of shirt front curved surface with zero Z-fighting!
    pocketGroup.position.set(0.76, 2.18, 1.05);
    pocketGroup.rotation.y = 0.26; // gently hugs curved right/left chest wall
    torsoPivot.add(pocketGroup);

    // Subtle thin fabric pocket backing lip
    const pocketBacking = new THREE.Mesh(
      new THREE.BoxGeometry(pocketW + 0.03, pocketH + 0.03, 0.075),
      accentMat
    );
    pocketBacking.castShadow = true;
    pocketGroup.add(pocketBacking);

    // Crisp un-mirrored, upright front badge face oriented toward +Z (UVs standard left->right)
    const badgePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(pocketW, pocketH),
      pocketFrontMat
    );
    badgePlane.position.z = 0.042;
    pocketGroup.add(badgePlane);

    // ---- Stylized Expressive Head Pivot ----
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 3.22, 0.04);
    torsoPivot.add(headPivot);

    // Smooth short neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.55, 18), skinMat);
    neck.position.set(0, 0.16, 0);
    headPivot.add(neck);

    // Oversized smooth appealing vinyl head
    const headGeo = new THREE.SphereGeometry(1.18, 36, 28);
    headGeo.scale(1.02, 0.96, 0.98);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.set(0, 1.24, 0.02);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headPivot.add(headMesh);
    addOutlineMesh(headMesh, headGeo, outlineMat, 1.04);

    // Cute rounded ears
    const earGeo = new THREE.SphereGeometry(0.24, 14, 12);
    for (const ex of [-1.14, 1.14]) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.scale.set(0.55, 1.05, 0.85);
      ear.position.set(ex, 1.18, -0.02);
      headPivot.add(ear);
    }

    // Small sculpted stylized nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), skinMat);
    nose.scale.set(0.95, 0.78, 1.08);
    nose.position.set(0, 1.1, 1.15);
    headPivot.add(nose);

    // ---- Expressive Oversized Rounded Eyes + Glossy Catchlights + Blinking Eyelids ----
    const eyes = [];
    const eyelids = [];
    const eyeScleraGeo = new THREE.SphereGeometry(0.285, 22, 18);
    const pupilGeo = new THREE.SphereGeometry(0.16, 16, 14);
    const shineGeo = new THREE.SphereGeometry(0.056, 10, 10);
    const shineSmGeo = new THREE.SphereGeometry(0.028, 8, 8);
    const lidGeo = new THREE.SphereGeometry(0.305, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);

    for (const ex of [-0.42, 0.42]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(ex, 1.32, 0.99);
      headPivot.add(eyeGroup);

      const sclera = new THREE.Mesh(eyeScleraGeo, scleraMat);
      sclera.scale.set(0.95, 1.12, 0.56);
      eyeGroup.add(sclera);

      const pupilGroup = new THREE.Group();
      eyeGroup.add(pupilGroup);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.scale.set(0.92, 1.04, 0.5);
      pupil.position.set(0, 0, 0.135);
      pupilGroup.add(pupil);

      const shine = new THREE.Mesh(shineGeo, shineMat);
      shine.position.set(0.06, 0.08, 0.215);
      pupilGroup.add(shine);

      const shineSm = new THREE.Mesh(shineSmGeo, shineMat);
      shineSm.position.set(-0.05, -0.05, 0.21);
      pupilGroup.add(shineSm);

      eyes.push(pupilGroup);

      // Animated upper eyelid (closes smoothly during blinks & moods)
      const lid = new THREE.Mesh(lidGeo, skinMat);
      lid.scale.set(0.99, 1.15, 0.65);
      lid.rotation.x = -Math.PI * 0.52; // tucked up when open
      eyeGroup.add(lid);
      eyelids.push(lid);
    }

    // ---- Animated Eyebrows ----
    const brows = [];
    const browGeo = new THREE.CapsuleGeometry(0.062, 0.34, 6, 12);
    browGeo.rotateZ(Math.PI / 2);
    for (const bx of [-0.42, 0.42]) {
      const brow = new THREE.Mesh(browGeo, hairMat);
      brow.position.set(bx, 1.72, 1.04);
      brow.rotation.z = bx > 0 ? -0.1 : 0.1;
      headPivot.add(brow);
      brows.push(brow);
    }

    // ---- Expressive Stylized Mouth ----
    const mouthGeo = new THREE.TorusGeometry(0.2, 0.04, 10, 24, Math.PI);
    const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
    mouthMesh.position.set(0, 0.88, 1.07);
    mouthMesh.rotation.z = Math.PI; // friendly gentle smile curve by default
    headPivot.add(mouthMesh);

    // ---- Clean Original Stylized Hair Sculpt (Distinct Modern Silhouette per Player) ----
    const hairGroup = new THREE.Group();
    headPivot.add(hairGroup);

    const hairCapGeo = new THREE.SphereGeometry(1.23, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
    hairCap.scale.set(1.03, 0.99, 1.01);
    hairCap.position.set(0, 1.32, -0.05);
    hairCap.rotation.x = -0.16;
    hairCap.castShadow = true;
    hairGroup.add(hairCap);
    addOutlineMesh(hairCap, hairCapGeo, outlineMat, 1.032);

    if (isWhite) {
      // Neat swept modern side-part tuft
      const tuft1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.95, 8, 16), hairMat);
      tuft1.rotation.z = Math.PI / 2.25;
      tuft1.rotation.y = 0.24;
      tuft1.position.set(0.18, 2.24, 0.56);
      tuft1.castShadow = true;
      hairGroup.add(tuft1);

      const tuft2 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), hairMat);
      tuft2.scale.set(1.18, 0.62, 0.95);
      tuft2.position.set(-0.36, 2.16, 0.42);
      hairGroup.add(tuft2);
    } else {
      // Soft modern textured wavy crown
      [
        [-0.45, 2.24, 0.35, 0.42],
        [0.05, 2.34, 0.42, 0.48],
        [0.5, 2.18, 0.32, 0.4],
        [0.0, 2.12, -0.25, 0.56],
      ].forEach(([hx, hy, hz, rad]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(rad, 16, 14), hairMat);
        puff.scale.set(1.08, 0.72, 1.0);
        puff.position.set(hx, hy, hz);
        puff.castShadow = true;
        hairGroup.add(puff);
      });
    }

    // ---- Resting Left Arm (Anatomical Left = +X in local space!) ----
    const lUpperLen = 2.45;
    const lForeLen = 2.35;
    const lShoulder = new THREE.Vector3(1.62, 2.75, 0.04);
    const lElbow = new THREE.Vector3(2.05, 1.15, 0.68);
    const lHandPos = new THREE.Vector3(1.75, 0.72, 1.85);

    const lUpperGeo = new THREE.CapsuleGeometry(0.36, lUpperLen - 0.5, 8, 14);
    const lUpper = new THREE.Mesh(lUpperGeo, shirtMat);
    lUpper.castShadow = true;
    alignSegmentBetween(lUpper, lShoulder, lElbow, lUpperLen);
    torsoPivot.add(lUpper);

    const lForeGeo = new THREE.CapsuleGeometry(0.28, lForeLen - 0.45, 8, 14);
    const lFore = new THREE.Mesh(lForeGeo, skinMat);
    lFore.castShadow = true;
    alignSegmentBetween(lFore, lElbow, lHandPos, lForeLen);
    torsoPivot.add(lFore);

    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), skinMat);
    lHand.scale.set(1.05, 0.72, 1.25);
    lHand.position.copy(lHandPos);
    lHand.castShadow = true;
    torsoPivot.add(lHand);

    // ---- Articulated Right Arm (World-Space 2-Bone Analytical IK Chain!) ----
    // Calibrated cleanly to compact proportions while reaching across ranks 1–8 via torso lean
    const upperLen = 3.55;
    const foreLen = 3.35;

    const armGroup = new THREE.Group();
    this.root.add(armGroup);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 14), shirtMat);
    shoulderCap.castShadow = true;
    armGroup.add(shoulderCap);

    const upperArmGeo = new THREE.CylinderGeometry(0.34, 0.42, upperLen, 18);
    const upperArm = new THREE.Mesh(upperArmGeo, shirtMat);
    upperArm.castShadow = true;
    armGroup.add(upperArm);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12), shirtMat);
    elbowJoint.castShadow = true;
    armGroup.add(elbowJoint);

    const forearmGeo = new THREE.CylinderGeometry(0.26, 0.32, foreLen, 18);
    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.castShadow = true;
    armGroup.add(forearm);

    // Rolled shirt cuff at mid-upper-forearm transition
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.34, 18), shirtMat);
    armGroup.add(cuff);

    const cuffTrimGeo = new THREE.TorusGeometry(0.33, 0.036, 8, 22);
    cuffTrimGeo.rotateX(Math.PI / 2);
    const cuffTrim = new THREE.Mesh(cuffTrimGeo, accentMat);
    armGroup.add(cuffTrim);

    // Articulated Stylized Rounded Hand (thumb + 4 curling fingers)
    const handGroup = new THREE.Group();
    armGroup.add(handGroup);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), skinMat);
    palm.scale.set(1.06, 0.62, 1.05);
    palm.position.set(0, -0.05, 0.08);
    palm.castShadow = true;
    handGroup.add(palm);

    const fingers = [];
    [-0.17, -0.06, 0.06, 0.17].forEach((fx, idx) => {
      const fPivot = new THREE.Group();
      fPivot.position.set(fx, -0.08, 0.28);
      const len = idx === 1 || idx === 2 ? 0.34 : 0.29;
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, len - 0.09, 6, 8), skinMat);
      seg.rotation.x = Math.PI / 2;
      seg.position.set(0, 0, len * 0.5);
      seg.castShadow = true;
      fPivot.add(seg);
      handGroup.add(fPivot);
      fingers.push(fPivot);
    });

    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-sSign * 0.25, -0.1, 0.08);
    const thumbSeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.2, 6, 8), skinMat);
    thumbSeg.rotation.x = Math.PI / 2.2;
    thumbSeg.position.set(0, -0.04, 0.14);
    thumbPivot.add(thumbSeg);
    handGroup.add(thumbPivot);

    // Natural resting pose tucked safely behind outer board rail (|z| > 5.2)
    const restHandPos = new THREE.Vector3(sSign * 2.55, 0.24, sSign * 5.28);

    const playerObj = {
      side,
      isGLB: false,
      group: root,
      armGroup,
      torsoPivot,
      headPivot,
      eyes,
      eyelids,
      brows,
      mouthMesh,
      shoulderCap,
      upperArm,
      elbowJoint,
      forearm,
      cuff,
      cuffTrim,
      handGroup,
      fingers,
      thumbPivot,
      upperLen,
      foreLen,
      restHandPos,
      currentHandPos: restHandPos.clone(),
      currentGrip: 0,
      currentLean: 0,
      blinkTimer: 1.8 + Math.random() * 2.8,
      blinkPhase: 0,
      pocketCanvas,
      pocketTex,
      materials: {
        shirtMat,
        skinMat,
        hairMat,
        accentMat,
        pantsMat,
        shoeMat,
        scleraMat,
        pupilMat,
        shineMat,
        mouthMat,
        outlineMat,
        pocketFrontMat,
      },
      fadeMaterials,
      fadeOpacity: 1.0,
      glbBones: null,
    };

    this._applyPlayerPose(playerObj, restHandPos, 0, 0, this.lookTarget);
    return playerObj;
  }

  /**
   * Live update of player name, shirt color, hair color, skin tone, and pocket trim color.
   * Immediately updates both 3D materials and the 1024x512 heart-side pocket badge texture!
   */
  updatePlayerStyle(side, partialStyle = {}) {
    if (side !== 'w' && side !== 'b') return;
    this.styles[side] = { ...this.styles[side], ...partialStyle };
    const s = this.styles[side];
    const p = this.players[side];
    if (!p || p.isGLB) return;

    p.materials.shirtMat.color.set(s.shirtColor);
    p.materials.hairMat.color.set(s.hairColor);
    p.materials.skinMat.color.set(s.skinTone);
    p.materials.accentMat.color.set(s.accentColor);

    drawChestPocketCanvas(p.pocketCanvas, s);
    p.pocketTex.needsUpdate = true;
  }

  setPocketResolution(width = 1024, height = 512, maxAniso = null) {
    if (maxAniso !== null) this.maxAniso = maxAniso;
    ['w', 'b'].forEach((side) => {
      const p = this.players[side];
      if (!p || p.isGLB || !p.pocketCanvas) return;
      if (p.pocketCanvas.width === width && p.pocketCanvas.height === height) return;
      p.pocketCanvas.width = width;
      p.pocketCanvas.height = height;
      drawChestPocketCanvas(p.pocketCanvas, this.styles[side]);
      p.pocketTex.anisotropy = this.maxAniso;
      p.pocketTex.needsUpdate = true;
    });
  }

  setAllStyles(stylesObj) {
    if (stylesObj?.w) this.updatePlayerStyle('w', stylesObj.w);
    if (stylesObj?.b) this.updatePlayerStyle('b', stylesObj.b);
  }

  /**
   * Triggers expressive animated face/head reactions:
   * 'idle' | 'move' | 'capture' | 'check' | 'win' | 'lose'
   */
  setMood(side, moodType, durationSec = 2.2) {
    if (!this.moods[side]) return;
    this.moods[side] = { type: moodType, timer: durationSec };
  }

  async _loadOptionalGLBPlayers() {
    try {
      const res = await fetch('./models/manifest.json', { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = await res.json();
      const loader = new GLTFLoader();

      for (const side of ['w', 'b']) {
        const key = side === 'w' ? 'player_white' : 'player_black';
        if (!manifest[key]) continue;
        const url = `./models/${key}.glb`;
        try {
          const gltf = await loader.loadAsync(url);
          this._installGLBPlayer(side, gltf.scene);
        } catch (err) {
          console.warn(`Optional model ${url} failed to load, keeping stylized fallback:`, err);
        }
      }
    } catch {
      // Silently keep stylized fallback
    }
  }

  _installGLBPlayer(side, gltfScene) {
    const prev = this.players[side];
    const sSign = side === 'w' ? 1 : -1;

    gltfScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltfScene);
    const size = new THREE.Vector3();
    box.getSize(size);
    gltfScene.scale.setScalar(5.6 / Math.max(0.1, size.y));

    const fadeMaterials = [];
    gltfScene.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          m.transparent = true;
          fadeMaterials.push(m);
        });
      }
    });

    const wrapper = new THREE.Group();
    wrapper.position.set(0, 0, sSign * PLAYER_SEAT_Z);
    wrapper.rotation.y = side === 'w' ? Math.PI : 0;
    wrapper.add(gltfScene);
    snapObjectBottomToY(wrapper, CHAIR_SEAT_TOP_Y);

    const glbBones = detectHumanoidBones(gltfScene);

    this.root.remove(prev.group);
    this.root.remove(prev.armGroup);
    this.root.add(wrapper);

    this.players[side] = {
      ...prev,
      isGLB: true,
      group: wrapper,
      armGroup: new THREE.Group(),
      glbBones,
      fadeMaterials,
      fadeOpacity: 1.0,
    };
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.root.visible = this.enabled;
    this.defaultTableObjects.forEach((obj) => {
      if (obj) obj.visible = !this.enabled;
    });
    if (!this.enabled) {
      this.cancelActiveAction();
    }
  }

  setVisualMode(mode) {
    this.mode = mode === 'holo' ? 'holo' : 'classic';
    const isHolo = this.mode === 'holo';
    this.floorMat.color.set(isHolo ? 0x050914 : 0x101218);
    this.leatherMat.color.set(isHolo ? 0x0b1728 : 0x2d201a);

    // Keep characters' custom chosen colors intact in BOTH modes, just subtle rim tint in holo
    ['w', 'b'].forEach((side) => {
      const p = this.players[side];
      if (!p || p.isGLB) return;
      p.materials.outlineMat.color.set(isHolo ? (side === 'w' ? 0x2bd6ff : 0xff4ec7) : 0x14151b);
    });
  }

  startMoveAction({ color, fromPos, toPos, gripHeight = 1.05, arcHeight = 1.72, duration = 1.24 }) {
    this.cancelActiveAction();
    this.lookTarget.copy(toPos);
    this.setMood(color, 'move', 1.4);

    if (!this.enabled) return;

    this.activeAction = {
      color,
      fromPos: fromPos.clone(),
      toPos: toPos.clone(),
      gripHeight,
      arcHeight,
      duration,
      elapsed: 0,
    };
  }

  cancelActiveAction() {
    this.activeAction = null;
    ['w', 'b'].forEach((side) => {
      const p = this.players[side];
      if (!p) return;
      p.currentLean = 0;
      p.currentHandPos.copy(p.restHandPos);
      p.currentGrip = 0;
      this._applyPlayerPose(p, p.restHandPos, 0, 0, this.lookTarget);
    });
  }

  setLookTarget(worldPos) {
    if (worldPos) {
      this.lookTarget.copy(worldPos);
      this._gazeTimer = 1.8;
    }
  }

  _evaluateMovePhase(player, action, u) {
    const rest = player.restHandPos;
    const fromGrip = _vC.set(action.fromPos.x, action.gripHeight, action.fromPos.z);
    const fromHover = new THREE.Vector3(action.fromPos.x, action.gripHeight + 0.85, action.fromPos.z);
    const toGrip = new THREE.Vector3(action.toPos.x, action.gripHeight, action.toPos.z);
    const toHover = new THREE.Vector3(action.toPos.x, action.gripHeight + 0.85, action.toPos.z);

    const smooth = (t) => t * t * (3 - 2 * t);
    let handTarget = rest.clone();
    let grip = 0;
    let lean = 0;

    if (u < 0.24) {
      const t = smooth(u / 0.24);
      handTarget.lerpVectors(rest, fromHover, t);
      handTarget.y += Math.sin(t * Math.PI) * 0.9;
      grip = 0.08 * t;
      lean = t * 0.88;
    } else if (u < 0.36) {
      const t = smooth((u - 0.24) / 0.12);
      handTarget.lerpVectors(fromHover, fromGrip, t);
      grip = THREE.MathUtils.lerp(0.08, 1.0, t);
      lean = THREE.MathUtils.lerp(0.88, 1.0, t);
    } else if (u < 0.64) {
      const t = smooth((u - 0.36) / 0.28);
      handTarget.lerpVectors(fromGrip, toGrip, t);
      handTarget.y += Math.sin(t * Math.PI) * action.arcHeight;
      grip = 1.0;
      lean = 1.0;
    } else if (u < 0.78) {
      const t = (u - 0.64) / 0.14;
      if (t < 0.62) {
        handTarget.copy(toGrip);
        grip = THREE.MathUtils.lerp(1.0, 0.25, t / 0.62);
      } else {
        const upT = smooth((t - 0.62) / 0.38);
        handTarget.lerpVectors(toGrip, toHover, upT);
        grip = THREE.MathUtils.lerp(0.25, 0.0, upT);
      }
      lean = 1.0;
    } else {
      const t = smooth(Math.min(1, (u - 0.78) / 0.22));
      handTarget.lerpVectors(toHover, rest, t);
      handTarget.y += Math.sin(t * Math.PI) * 0.6;
      grip = 0;
      lean = 1.0 - t;
    }

    return { handTarget, grip, lean };
  }

  _applyPlayerPose(player, handTarget, grip, lean, lookAtWorld) {
    const gaze = lookAtWorld || this.lookTarget || new THREE.Vector3(0, 0.4, 0);
    if (player.isGLB) {
      const b = player.glbBones;
      if (b?.spine?.bone) {
        b.spine.bone.quaternion.copy(b.spine.restQuat);
        _qTemp.setFromAxisAngle(new THREE.Vector3(1, 0, 0), lean * 0.22);
        b.spine.bone.quaternion.multiply(_qTemp);
      }
      if (b?.head?.bone) {
        b.head.bone.quaternion.copy(b.head.restQuat);
        const yaw = THREE.MathUtils.clamp(gaze.x * 0.06, -0.35, 0.35);
        _qTemp.setFromAxisAngle(_upAxis, player.side === 'w' ? -yaw : yaw);
        b.head.bone.quaternion.multiply(_qTemp);
      }
      return;
    }

    const sSign = player.side === 'w' ? 1 : -1;
    const mood = this.moods[player.side]?.type || 'idle';
    const breath = Math.sin(this.time * 1.65 + (player.side === 'w' ? 0 : 1.7)) * 0.032;

    // 1. Dynamic torso lean & mood posture (Note: local +Z is front, so +X rotation leans FORWARD!)
    const pose = computeLeaningShoulderPose(player.side, handTarget, lean);
    let moodPitch = 0;
    if (mood === 'win') moodPitch = -0.06 + Math.sin(this.time * 5.2) * 0.06;
    if (mood === 'lose') moodPitch = 0.24;
    if (mood === 'check') moodPitch = -0.05;

    player.torsoPivot.rotation.x = THREE.MathUtils.lerp(
      player.torsoPivot.rotation.x,
      pose.torsoPitch + moodPitch + breath * 0.5,
      0.22
    );
    player.torsoPivot.rotation.y = THREE.MathUtils.lerp(
      player.torsoPivot.rotation.y,
      pose.torsoYaw,
      0.22
    );
    player.torsoPivot.position.y = CHAIR_SEAT_TOP_Y + 0.65 + breath;

    // 2. Head & eye gaze tracking toward active/last piece
    player.headPivot.getWorldPosition(_vHeadWorld);
    const dx = gaze.x - _vHeadWorld.x;
    const dz = gaze.z - _vHeadWorld.z;
    // In local space (+Z forward): White rotated PI, Black rotated 0
    const worldYaw = Math.atan2(dx, dz);
    const localBaseYaw = sSign > 0 ? Math.PI : 0;
    let relYaw = worldYaw - localBaseYaw;
    while (relYaw > Math.PI) relYaw -= Math.PI * 2;
    while (relYaw < -Math.PI) relYaw += Math.PI * 2;
    const clampedYaw = THREE.MathUtils.clamp(relYaw, -0.56, 0.56);

    let headNod = 0.16 + lean * 0.12;
    if (mood === 'win') headNod = 0.05 + Math.sin(this.time * 6.4) * 0.16;
    if (mood === 'lose') headNod = 0.36;
    if (mood === 'capture') headNod = 0.08;

    player.headPivot.rotation.y = THREE.MathUtils.lerp(player.headPivot.rotation.y, clampedYaw, 0.09);
    player.headPivot.rotation.x = THREE.MathUtils.lerp(player.headPivot.rotation.x, headNod, 0.1);

    // Subtle pupil shift toward target
    const pxShift = THREE.MathUtils.clamp(relYaw * 0.09, -0.07, 0.07);
    const pyShift = mood === 'lose' ? -0.05 : -0.02;
    player.eyes.forEach((pupilGrp) => {
      pupilGrp.position.x = THREE.MathUtils.lerp(pupilGrp.position.x, pxShift, 0.14);
      pupilGrp.position.y = THREE.MathUtils.lerp(pupilGrp.position.y, pyShift, 0.14);
    });

    // Expressive eyebrow & mouth poses per mood
    const [bL, bR] = player.brows;
    let browY = 1.72;
    let browTilt = 0.08;
    let mouthRotZ = Math.PI; // friendly smile
    let mouthScaleY = 1.0;

    if (mood === 'capture') {
      browY = 1.84;
      browTilt = 0.22;
      mouthScaleY = 1.35;
    } else if (mood === 'check') {
      browY = 1.88;
      browTilt = -0.34; // shocked/tense inner raise
      mouthRotZ = 0; // tense downturned curve
      mouthScaleY = 0.9;
    } else if (mood === 'win') {
      browY = 1.86;
      browTilt = 0.16;
      mouthScaleY = 1.48;
    } else if (mood === 'lose') {
      browY = 1.66;
      browTilt = -0.26;
      mouthRotZ = 0;
      mouthScaleY = 1.0;
    } else if (mood === 'move') {
      browY = 1.75;
      browTilt = 0.12;
      mouthScaleY = 1.1;
    }

    bL.position.y = THREE.MathUtils.lerp(bL.position.y, browY, 0.14);
    bR.position.y = THREE.MathUtils.lerp(bR.position.y, browY, 0.14);
    bL.rotation.z = THREE.MathUtils.lerp(bL.rotation.z, browTilt, 0.14);
    bR.rotation.z = THREE.MathUtils.lerp(bR.rotation.z, -browTilt, 0.14);
    player.mouthMesh.rotation.z = mouthRotZ;
    player.mouthMesh.scale.y = THREE.MathUtils.lerp(player.mouthMesh.scale.y, mouthScaleY, 0.15);

    // 3. Analytical 2-Bone Right Arm IK (shoulder -> elbow -> wrist)
    const poleHint = new THREE.Vector3(
      pose.shoulderWorld.x + sSign * 2.15,
      Math.max(1.25, pose.shoulderWorld.y - 1.05),
      pose.shoulderWorld.z + sSign * 1.25
    );

    const ik = solveTwoBoneIK(
      pose.shoulderWorld,
      handTarget,
      poleHint,
      player.upperLen,
      player.foreLen,
      { minElbowY: 0.48 }
    );

    player.shoulderCap.position.copy(pose.shoulderWorld);
    player.elbowJoint.position.copy(ik.elbowWorld);
    alignSegmentBetween(player.upperArm, pose.shoulderWorld, ik.elbowWorld, player.upperLen);
    alignSegmentBetween(player.forearm, ik.elbowWorld, ik.handWorld, player.foreLen);

    // Rolled shirt cuff & trim right past the elbow joint
    _vDir.subVectors(ik.handWorld, ik.elbowWorld).normalize();
    player.cuff.position.copy(ik.elbowWorld).addScaledVector(_vDir, 0.58);
    _qTemp.setFromUnitVectors(_upAxis, _vDir);
    player.cuff.quaternion.copy(_qTemp);
    player.cuffTrim.position.copy(player.cuff.position).addScaledVector(_vDir, 0.15);
    player.cuffTrim.quaternion.copy(_qTemp);

    player.handGroup.position.copy(ik.handWorld);
    player.handGroup.rotation.set(0.16, sSign > 0 ? Math.PI : 0, 0);

    const fingerCurl = THREE.MathUtils.lerp(0.16, 0.94, grip);
    player.fingers.forEach((fPivot, i) => {
      fPivot.rotation.x = fingerCurl + (i === 0 ? 0.06 : i === 3 ? -0.04 : 0);
    });
    player.thumbPivot.rotation.x = THREE.MathUtils.lerp(0.12, 0.72, grip);
    player.thumbPivot.rotation.z = sSign * THREE.MathUtils.lerp(0.15, -0.25, grip);

    player.currentHandPos.copy(ik.handWorld);
    player.currentGrip = grip;
    player.currentLean = lean;
  }

  update(dt, camera) {
    if (!this.enabled) return;
    this.time += dt;

    // Mark shadows dirty only when players are actively moving/animating
    const needsShadowRefresh = Boolean(this.activeAction);

    // Decay temporary moods & gaze settle timer
    if (this._gazeTimer > 0) this._gazeTimer -= dt;
    ['w', 'b'].forEach((side) => {
      const m = this.moods[side];
      if (m.type !== 'idle' && m.type !== 'win' && m.type !== 'lose') {
        m.timer -= dt;
        if (m.timer <= 0) m.type = 'idle';
      }

      // Natural blinking loop for stylized eyes
      const p = this.players[side];
      if (p && !p.isGLB) {
        if (p.blinkPhase > 0) {
          p.blinkPhase += dt * 7.5;
          const closed = p.blinkPhase < Math.PI ? Math.sin(p.blinkPhase) : 0;
          p.eyelids.forEach((lid) => {
            lid.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.52, 0.42, closed);
          });
          if (p.blinkPhase >= Math.PI) {
            p.blinkPhase = 0;
            p.blinkTimer = 2.6 + Math.random() * 3.4;
          }
        } else {
          p.blinkTimer -= dt;
          if (p.blinkTimer <= 0) p.blinkPhase = 0.01;
        }
      }
    });

    let actionSide = null;
    if (this.activeAction) {
      this.activeAction.elapsed += dt;
      const u = Math.min(1, this.activeAction.elapsed / this.activeAction.duration);
      actionSide = this.activeAction.color;
      const activeP = this.players[actionSide];
      const { handTarget, grip, lean } = this._evaluateMovePhase(activeP, this.activeAction, u);
      this._applyPlayerPose(activeP, handTarget, grip, lean, this.activeAction.toPos);
      if (u >= 1) this.activeAction = null;
    }

    ['w', 'b'].forEach((side) => {
      const p = this.players[side];
      if (side !== actionSide) {
        // Lightweight idle breathing + gaze tracking without redundant IK recomputes when parked at rest
        const restDirty =
          p.currentLean > 0.005 ||
          p.currentHandPos.distanceToSquared(p.restHandPos) > 0.0004 ||
          this.moods[side].type !== 'idle' ||
          this._gazeTimer > 0;
        if (restDirty) {
          this._applyPlayerPose(p, p.restHandPos, 0, 0, this.lookTarget);
        } else if (!p.isGLB) {
          const breath = Math.sin(this.time * 1.65 + (side === 'w' ? 0 : 1.7)) * 0.032;
          p.torsoPivot.position.y = CHAIR_SEAT_TOP_Y + 0.65 + breath;
        }
      }

      // Smoothly fade ONLY the near (camera-side) player when viewing over/behind them
      // so ALL 64 squares stay 100% unobstructed while the opponent across the table
      // remains crisp (opacity 1.0) showing their face, shirt, and heart-side chest pocket!
      if (camera && p.fadeMaterials?.length) {
        const sSign = side === 'w' ? 1 : -1;
        const isNearSide = Math.sign(camera.position.z) === sSign && Math.abs(camera.position.z) > 3.8;
        const isActiveHand = actionSide === side;
        let targetOpacity = 1.0;
        if (isNearSide) {
          targetOpacity = isActiveHand ? 0.34 : 0.11;
        } else {
          _vFadeTarget.set(0, 3.2, sSign * PLAYER_SEAT_Z);
          const dist = camera.position.distanceTo(_vFadeTarget);
          targetOpacity = THREE.MathUtils.clamp((dist - 4.2) / 3.2, 0.16, 1.0);
        }
        p.fadeOpacity = THREE.MathUtils.lerp(p.fadeOpacity, targetOpacity, Math.min(1, dt * 8));
        const hideDepthWrite = p.fadeOpacity < 0.92;
        for (const mat of p.fadeMaterials) {
          mat.opacity = p.fadeOpacity;
          mat.depthWrite = !hideDepthWrite;
        }
      }
    });

    return needsShadowRefresh;
  }
}
