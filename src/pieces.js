import * as THREE from 'three';

/**
 * OPTIONAL CUSTOM .GLB MODEL HOOK
 * -----------------------------------------------------------------------------
 * If you want to swap in custom sculpted .glb Staunton pieces later, place
 * pawn.glb, rook.glb, knight.glb, bishop.glb, queen.glb, and king.glb inside
 * `./public/models/` and uncomment the GLTFLoader import & helper below:
 *
 * import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
 *
 * export async function loadCustomPieceModels(baseUrl = './models/') {
 *   const loader = new GLTFLoader();
 *   const names = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };
 *   const loaded = {};
 *   for (const [code, file] of Object.entries(names)) {
 *     try {
 *       const gltf = await loader.loadAsync(`${baseUrl}${file}.glb`);
 *       loaded[code] = gltf.scene;
 *     } catch {
 *       // Gracefully fall back to procedural Staunton geometry
 *     }
 *   }
 *   return loaded;
 * }
 */

const LATHE_SEGMENTS = 40;

function smoothLathe(points, segments = LATHE_SEGMENTS) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds classic weighted Staunton turned profiles + sculpted architectural crowns,
 * bishop miter slit, and multi-part carved knight head facing +Z in local space.
 */
function buildGeometryTemplates() {
  const templates = {};

  // ---- PAWN ----
  const pawnParts = [];
  const pawnBody = smoothLathe([
    [0.002, 0.0],
    [0.31, 0.0],
    [0.32, 0.028],
    [0.305, 0.068],
    [0.265, 0.11],
    [0.282, 0.138],
    [0.245, 0.172],
    [0.185, 0.25],
    [0.142, 0.36],
    [0.115, 0.49],
    [0.104, 0.56],
    [0.182, 0.592],
    [0.188, 0.625],
    [0.135, 0.652],
    [0.102, 0.678],
    [0.142, 0.72],
    [0.172, 0.79],
    [0.165, 0.87],
    [0.12, 0.938],
    [0.06, 0.972],
    [0.002, 0.98],
  ]);
  pawnParts.push({ geo: pawnBody, role: 'main' });

  const pawnFinial = new THREE.SphereGeometry(0.042, 18, 14);
  pawnFinial.translate(0, 0.995, 0);
  pawnParts.push({ geo: pawnFinial, role: 'main' });

  templates.p = pawnParts;

  // ---- ROOK ----
  const rookParts = [];
  const rookBody = smoothLathe([
    [0.002, 0.0],
    [0.36, 0.0],
    [0.37, 0.032],
    [0.352, 0.078],
    [0.308, 0.135],
    [0.325, 0.165],
    [0.282, 0.205],
    [0.242, 0.31],
    [0.218, 0.52],
    [0.205, 0.72],
    [0.235, 0.785],
    [0.275, 0.818],
    [0.268, 0.848],
    [0.285, 0.87],
    [0.312, 0.93],
    [0.312, 1.0],
    [0.212, 1.0],
    [0.202, 0.935],
    [0.002, 0.935],
  ]);
  rookParts.push({ geo: rookBody, role: 'main' });

  // 6 sculpted battlements (merlons) around the parapet rim
  const merlonCount = 6;
  const merlonGeo = new THREE.BoxGeometry(0.165, 0.165, 0.105);
  for (let i = 0; i < merlonCount; i++) {
    const angle = (i / merlonCount) * Math.PI * 2;
    const m = merlonGeo.clone();
    m.rotateY(-angle);
    m.translate(Math.sin(angle) * 0.258, 1.072, Math.cos(angle) * 0.258);
    rookParts.push({ geo: m, role: 'main' });
  }
  merlonGeo.dispose();

  // Inner parapet turret floor accent
  const turretCap = new THREE.CylinderGeometry(0.204, 0.204, 0.03, 24);
  turretCap.translate(0, 0.945, 0);
  rookParts.push({ geo: turretCap, role: 'accent' });

  templates.r = rookParts;

  // ---- BISHOP ----
  const bishopParts = [];
  const bishopBody = smoothLathe([
    [0.002, 0.0],
    [0.355, 0.0],
    [0.365, 0.034],
    [0.345, 0.082],
    [0.295, 0.14],
    [0.312, 0.172],
    [0.268, 0.215],
    [0.205, 0.34],
    [0.162, 0.56],
    [0.142, 0.72],
    [0.218, 0.755],
    [0.228, 0.79],
    [0.175, 0.822],
    [0.145, 0.855],
    [0.205, 0.94],
    [0.222, 1.04],
    [0.195, 1.155],
    [0.138, 1.265],
    [0.072, 1.338],
    [0.002, 1.355],
  ]);
  bishopParts.push({ geo: bishopBody, role: 'main' });

  // Diagonal miter collar band & slit recess visual accent
  const miterBand = new THREE.TorusGeometry(0.184, 0.022, 12, 32);
  miterBand.rotateX(Math.PI / 2);
  miterBand.translate(0, 0.805, 0);
  bishopParts.push({ geo: miterBand, role: 'accent' });

  const miterSlit = new THREE.BoxGeometry(0.45, 0.042, 0.14);
  miterSlit.rotateZ(0.62);
  miterSlit.translate(0.095, 1.11, 0.115);
  bishopParts.push({ geo: miterSlit, role: 'slit' });

  const bishopBall = new THREE.SphereGeometry(0.058, 18, 16);
  bishopBall.translate(0, 1.395, 0);
  bishopParts.push({ geo: bishopBall, role: 'accent' });

  templates.b = bishopParts;

  // ---- KNIGHT (Sculpted Multi-Part Staunton Horse Head facing +Z) ----
  const knightParts = [];
  const knightBase = smoothLathe([
    [0.002, 0.0],
    [0.365, 0.0],
    [0.375, 0.034],
    [0.355, 0.085],
    [0.312, 0.145],
    [0.33, 0.178],
    [0.285, 0.222],
    [0.275, 0.27],
    [0.22, 0.3],
    [0.002, 0.305],
  ]);
  knightParts.push({ geo: knightBase, role: 'main' });

  // Profile shape in (X = forward +Z, Y = height), then extruded along thickness and rotated so snout faces +Z
  const horseShape = new THREE.Shape();
  horseShape.moveTo(-0.22, 0.25);
  horseShape.quadraticCurveTo(-0.27, 0.44, -0.25, 0.66); // lower back neck
  horseShape.quadraticCurveTo(-0.24, 0.9, -0.13, 1.07);  // upper arched mane
  horseShape.quadraticCurveTo(-0.08, 1.16, -0.02, 1.21); // crest behind ears
  horseShape.lineTo(0.07, 1.17);                         // poll between ears
  horseShape.quadraticCurveTo(0.18, 1.09, 0.27, 0.97);   // forehead / bridge of nose
  horseShape.lineTo(0.36, 0.85);                         // nose tip slope
  horseShape.quadraticCurveTo(0.39, 0.77, 0.33, 0.73);   // muzzle front
  horseShape.lineTo(0.24, 0.72);                         // upper lip / mouth notch
  horseShape.quadraticCurveTo(0.19, 0.71, 0.20, 0.66);   // lower jaw edge
  horseShape.quadraticCurveTo(0.14, 0.63, 0.09, 0.67);   // chin tuck
  horseShape.quadraticCurveTo(0.12, 0.52, 0.21, 0.38);   // proud chest arch
  horseShape.quadraticCurveTo(0.25, 0.31, 0.21, 0.25);   // chest base
  horseShape.closePath();

  const headGeo = new THREE.ExtrudeGeometry(horseShape, {
    depth: 0.21,
    bevelEnabled: true,
    bevelThickness: 0.068,
    bevelSize: 0.048,
    bevelSegments: 5,
    curveSegments: 22,
  });
  headGeo.translate(0, 0, -0.105);
  // Rotate so shape's +X points toward +Z (front of knight)
  headGeo.rotateY(-Math.PI / 2);
  headGeo.computeVertexNormals();
  knightParts.push({ geo: headGeo, role: 'main' });

  // Sculpted mane crest ridge along back of neck
  const maneShape = new THREE.Shape();
  maneShape.moveTo(-0.24, 0.32);
  maneShape.quadraticCurveTo(-0.32, 0.56, -0.30, 0.78);
  maneShape.quadraticCurveTo(-0.27, 1.0, -0.15, 1.16);
  maneShape.lineTo(-0.07, 1.12);
  maneShape.quadraticCurveTo(-0.18, 0.94, -0.20, 0.72);
  maneShape.quadraticCurveTo(-0.21, 0.52, -0.16, 0.32);
  maneShape.closePath();

  const maneGeo = new THREE.ExtrudeGeometry(maneShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 16,
  });
  maneGeo.translate(0, 0, -0.035);
  maneGeo.rotateY(-Math.PI / 2);
  maneGeo.computeVertexNormals();
  knightParts.push({ geo: maneGeo, role: 'accent' });

  // Pair of sculpted pointed horse ears
  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.052, 0.165, 10);
    ear.scale(0.8, 1.0, 1.25);
    ear.rotateX(0.16);
    ear.rotateZ(side * 0.22);
    ear.translate(side * 0.078, 1.245, -0.02);
    knightParts.push({ geo: ear, role: 'main' });
  }

  // Sculpted cheek / eye facets
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.027, 10, 10);
    eye.translate(side * 0.125, 0.985, 0.135);
    knightParts.push({ geo: eye, role: 'accent' });

    const nostril = new THREE.SphereGeometry(0.024, 10, 10);
    nostril.scale(0.7, 1.1, 1.0);
    nostril.translate(side * 0.075, 0.79, 0.34);
    knightParts.push({ geo: nostril, role: 'slit' });
  }

  // Tapered collar ring under horse chest
  const knightCollar = new THREE.TorusGeometry(0.245, 0.022, 12, 32);
  knightCollar.rotateX(Math.PI / 2);
  knightCollar.translate(0, 0.285, 0);
  knightParts.push({ geo: knightCollar, role: 'accent' });

  templates.n = knightParts;

  // ---- QUEEN ----
  const queenParts = [];
  const queenBody = smoothLathe([
    [0.002, 0.0],
    [0.39, 0.0],
    [0.402, 0.036],
    [0.38, 0.09],
    [0.326, 0.156],
    [0.345, 0.192],
    [0.295, 0.24],
    [0.232, 0.38],
    [0.184, 0.65],
    [0.165, 0.88],
    [0.248, 0.922],
    [0.26, 0.962],
    [0.205, 1.005],
    [0.192, 1.05],
    [0.26, 1.16],
    [0.305, 1.29],
    [0.282, 1.33],
    [0.215, 1.295],
    [0.17, 1.36],
    [0.09, 1.43],
    [0.002, 1.445],
  ]);
  queenParts.push({ geo: queenBody, role: 'main' });

  // Queen neck accent ring
  const qCollar = new THREE.TorusGeometry(0.228, 0.022, 12, 32);
  qCollar.rotateX(Math.PI / 2);
  qCollar.translate(0, 0.945, 0);
  queenParts.push({ geo: qCollar, role: 'accent' });

  // 8 royal coronet points with pearl tips
  const pointsCount = 8;
  for (let i = 0; i < pointsCount; i++) {
    const a = (i / pointsCount) * Math.PI * 2;
    const spike = new THREE.ConeGeometry(0.055, 0.14, 10);
    spike.rotateX(0.32);
    spike.rotateY(a);
    spike.translate(Math.sin(a) * 0.268, 1.355, Math.cos(a) * 0.268);
    queenParts.push({ geo: spike, role: 'main' });

    const pearl = new THREE.SphereGeometry(0.036, 12, 10);
    pearl.translate(Math.sin(a) * 0.295, 1.432, Math.cos(a) * 0.295);
    queenParts.push({ geo: pearl, role: 'accent' });
  }

  // Crown apex finial orb
  const qOrb = new THREE.SphereGeometry(0.068, 18, 16);
  qOrb.translate(0, 1.505, 0);
  queenParts.push({ geo: qOrb, role: 'accent' });

  templates.q = queenParts;

  // ---- KING ----
  const kingParts = [];
  const kingBody = smoothLathe([
    [0.002, 0.0],
    [0.405, 0.0],
    [0.418, 0.038],
    [0.395, 0.095],
    [0.34, 0.165],
    [0.36, 0.205],
    [0.308, 0.255],
    [0.242, 0.42],
    [0.194, 0.72],
    [0.172, 0.96],
    [0.262, 1.005],
    [0.275, 1.048],
    [0.215, 1.092],
    [0.198, 1.145],
    [0.258, 1.265],
    [0.292, 1.395],
    [0.265, 1.46],
    [0.195, 1.515],
    [0.088, 1.565],
    [0.002, 1.58],
  ]);
  kingParts.push({ geo: kingBody, role: 'main' });

  const kCollar = new THREE.TorusGeometry(0.24, 0.025, 12, 32);
  kCollar.rotateX(Math.PI / 2);
  kCollar.translate(0, 1.028, 0);
  kingParts.push({ geo: kCollar, role: 'accent' });

  const kCrownBand = new THREE.TorusGeometry(0.265, 0.024, 12, 36);
  kCrownBand.rotateX(Math.PI / 2);
  kCrownBand.translate(0, 1.395, 0);
  kingParts.push({ geo: kCrownBand, role: 'accent' });

  // Regal apex cross finial
  const crossPedestal = new THREE.CylinderGeometry(0.056, 0.072, 0.055, 16);
  crossPedestal.translate(0, 1.595, 0);
  kingParts.push({ geo: crossPedestal, role: 'accent' });

  const crossVert = new THREE.BoxGeometry(0.068, 0.245, 0.062);
  crossVert.translate(0, 1.725, 0);
  kingParts.push({ geo: crossVert, role: 'accent' });

  const crossHoriz = new THREE.BoxGeometry(0.215, 0.064, 0.06);
  crossHoriz.translate(0, 1.745, 0);
  kingParts.push({ geo: crossHoriz, role: 'accent' });

  templates.k = kingParts;

  return templates;
}

/**
 * Factory managing piece materials (Classic Luxury vs 4D Cyber-Holo) and mesh instantiation.
 */
export class ChessPieceFactory {
  constructor(textures) {
    this.textures = textures;
    this.templates = buildGeometryTemplates();
    this.feltRingGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.012, 28);
    this.shadowPlaneGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.shadowPlaneGeo.rotateX(-Math.PI / 2);

    this.materials = this._createMaterials(textures);
  }

  _createMaterials(textures) {
    return {
      classic: {
        w: {
          main: new THREE.MeshPhysicalMaterial({
            color: 0xf4ead6,
            map: textures.ivoryPiece.map,
            bumpMap: textures.ivoryPiece.bumpMap,
            bumpScale: 0.008,
            roughnessMap: textures.ivoryPiece.roughnessMap,
            roughness: 0.24,
            metalness: 0.04,
            clearcoat: 0.72,
            clearcoatRoughness: 0.14,
            reflectivity: 0.85,
          }),
          accent: new THREE.MeshPhysicalMaterial({
            color: 0xd9b974,
            roughness: 0.24,
            metalness: 0.82,
            clearcoat: 0.35,
          }),
          slit: new THREE.MeshStandardMaterial({
            color: 0x3b2c20,
            roughness: 0.85,
            metalness: 0.05,
          }),
        },
        b: {
          main: new THREE.MeshPhysicalMaterial({
            color: 0x2c2521,
            map: textures.ebonyPiece.map,
            bumpMap: textures.ebonyPiece.bumpMap,
            bumpScale: 0.012,
            roughnessMap: textures.ebonyPiece.roughnessMap,
            roughness: 0.26,
            metalness: 0.08,
            clearcoat: 0.82,
            clearcoatRoughness: 0.15,
            reflectivity: 0.9,
          }),
          accent: new THREE.MeshPhysicalMaterial({
            color: 0xc8a45f,
            roughness: 0.26,
            metalness: 0.84,
            clearcoat: 0.4,
          }),
          slit: new THREE.MeshStandardMaterial({
            color: 0x0b0908,
            roughness: 0.9,
            metalness: 0.05,
          }),
        },
      },
      holo: {
        w: {
          main: new THREE.MeshPhysicalMaterial({
            color: 0x7ef2ff,
            emissive: 0x0c88aa,
            emissiveIntensity: 0.55,
            roughness: 0.09,
            metalness: 0.12,
            transparent: true,
            opacity: 0.84,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
          }),
          accent: new THREE.MeshStandardMaterial({
            color: 0xdafbff,
            emissive: 0x45eaff,
            emissiveIntensity: 1.15,
            roughness: 0.14,
            metalness: 0.5,
          }),
          slit: new THREE.MeshStandardMaterial({
            color: 0x032030,
            roughness: 0.35,
            metalness: 0.4,
          }),
        },
        b: {
          main: new THREE.MeshPhysicalMaterial({
            color: 0xff5dc8,
            emissive: 0x991272,
            emissiveIntensity: 0.62,
            roughness: 0.11,
            metalness: 0.16,
            transparent: true,
            opacity: 0.84,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
          }),
          accent: new THREE.MeshStandardMaterial({
            color: 0xffc6ee,
            emissive: 0xff45bd,
            emissiveIntensity: 1.15,
            roughness: 0.14,
            metalness: 0.5,
          }),
          slit: new THREE.MeshStandardMaterial({
            color: 0x26061f,
            roughness: 0.35,
            metalness: 0.4,
          }),
        },
      },
      feltBase: new THREE.MeshStandardMaterial({
        color: 0x163829,
        map: textures.felt.map,
        bumpMap: textures.felt.bumpMap,
        bumpScale: 0.01,
        roughness: 0.96,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.58,
      }),
    };
  }

  /**
   * Instantiates a complete sculpted chess piece Group ready for board placement.
   */
  createPiece(type, color, mode = 'classic') {
    const group = new THREE.Group();
    group.userData = { type, color };

    const parts = this.templates[type];
    const matSet = this.materials[mode][color];

    // Weighted green baize felt pad underneath
    const baseRadiusScale = type === 'p' ? 0.9 : type === 'k' || type === 'q' ? 1.18 : 1.06;
    const feltPad = new THREE.Mesh(this.feltRingGeo, this.materials.feltBase);
    feltPad.scale.set(baseRadiusScale, 1, baseRadiusScale);
    feltPad.position.y = 0.006;
    feltPad.userData.role = 'felt';
    group.add(feltPad);

    // Ground contact shadow decal
    const cShadow = new THREE.Mesh(this.shadowPlaneGeo, this.materials.contactShadow);
    cShadow.position.y = 0.003;
    cShadow.scale.setScalar(baseRadiusScale);
    cShadow.userData.role = 'shadow';
    group.add(cShadow);

    // Sculpted piece body + details
    for (const part of parts) {
      const mesh = new THREE.Mesh(part.geo, matSet[part.role]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.role = part.role;
      group.add(mesh);
    }

    // Face opponent properly: White faces -Z (rotate PI), Black faces +Z (0)
    group.rotation.y = color === 'w' ? Math.PI : 0;

    return group;
  }

  /**
   * Switches existing piece meshes between Classic Luxury and 4D Cyber-Holo materials cleanly.
   */
  applyModeToPiece(pieceGroup, mode) {
    const { color } = pieceGroup.userData;
    const matSet = this.materials[mode][color];
    pieceGroup.traverse((child) => {
      if (!child.isMesh) return;
      const role = child.userData.role;
      if (role && matSet[role]) {
        child.material = matSet[role];
      }
      if (role === 'shadow') {
        child.visible = mode === 'classic';
      }
    });
  }

  /**
   * Creates a translucent glowing ghost echo mesh for the 4D previous-move trail.
   */
  createGhostPiece(type, color, mode = 'classic') {
    const group = new THREE.Group();
    const parts = this.templates[type];
    const tint = mode === 'holo' ? (color === 'w' ? 0x42e8ff : 0xff5dc8) : 0xe9c472;
    const ghostMat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: mode === 'holo' ? 0.24 : 0.17,
      depthWrite: false,
      wireframe: mode === 'holo',
    });

    for (const part of parts) {
      if (part.role === 'slit') continue;
      const mesh = new THREE.Mesh(part.geo, ghostMat);
      group.add(mesh);
    }
    group.rotation.y = color === 'w' ? Math.PI : 0;
    group.userData.ghostMat = ghostMat;
    return group;
  }
}
