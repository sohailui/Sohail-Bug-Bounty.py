import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCoordinateLabelTexture, createStudioTexturePack } from './textures.js';
import { ChessPieceFactory } from './pieces.js';
import { SeatedPlayersSystem } from './players.js';

export const SQUARE_SIZE = 1.0;
export const BOARD_SURFACE_Y = 0.0;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export function squareToWorld(square) {
  const col = FILES.indexOf(square[0]);
  const rank = parseInt(square[1], 10); // 1..8
  const row = rank - 1; // 0..7
  return new THREE.Vector3(
    (col - 3.5) * SQUARE_SIZE,
    BOARD_SURFACE_Y,
    (3.5 - row) * SQUARE_SIZE
  );
}

export function worldToSquare(x, z) {
  const col = Math.round(x / SQUARE_SIZE + 3.5);
  const row = Math.round(3.5 - z / SQUARE_SIZE);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return `${FILES[col]}${row + 1}`;
}

/**
 * Shared aspect-aware camera framing helper derived from the board's Box3 dimensions
 * and true horizontal FOV (`hFov = 2 * atan(tan(vFov / 2) * aspect)`).
 * Guarantees ALL 64 squares (A-H, 1-8) and the board frame fit cleanly on both
 * narrow portrait phones and wide laptop/desktop displays.
 */
export function computeResponsiveCameraFraming(aspect, opts = {}) {
  const safeAspect = Math.max(0.35, aspect || 1.33);
  const usePlayers = Boolean(opts.usePlayers);
  const boardW = opts.boardWidth ?? 9.95; // outer brass frame + tiny breathing margin
  const boardD = opts.boardDepth ?? 9.95;

  // Slightly widen vertical FOV on narrow portrait aspects so distance stays comfortable
  const portraitFactor = THREE.MathUtils.clamp((1.05 - safeAspect) / 0.6, 0, 1);
  const baseFov = usePlayers ? 40 : 38;
  const fov = THREE.MathUtils.lerp(baseFov, 54, portraitFactor);
  const vFovRad = THREE.MathUtils.degToRad(fov);
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * safeAspect);

  // Desired horizontal footprint including side margin (wider on desktop to show trays)
  const fitWidth = usePlayers
    ? boardW * (safeAspect < 0.85 ? 1.08 : 1.38)
    : boardW * (safeAspect < 0.85 ? 1.05 : 1.24);
  const distForWidth = (fitWidth * 0.5) / Math.max(0.18, Math.tan(hFovRad / 2));

  // Desired vertical/depth footprint factoring in tilt angle and mobile top/bottom bars
  const heightSpan = usePlayers
    ? boardD * (safeAspect < 0.85 ? 1.28 : 1.06)
    : boardD * (safeAspect < 0.85 ? 1.18 : 0.96);
  const distForHeight = (heightSpan * 0.52) / Math.max(0.22, Math.tan(vFovRad / 2));

  const baseDist = usePlayers ? 16.4 : 12.6;
  const distance = Math.max(baseDist, distForWidth, distForHeight);

  // Keep camera comfortably elevated so all 64 squares & back ranks read cleanly
  const elevRatio = safeAspect < 0.85 ? 0.64 : usePlayers ? 0.6 : 0.56;
  const horizRatio = Math.sqrt(Math.max(0.1, 1 - elevRatio * elevRatio));

  return {
    fov,
    distance,
    radiusXZ: distance * horizRatio,
    heightY: distance * elevRatio,
    targetY: safeAspect < 0.85 ? 0.08 : 0.25,
    minDistance: Math.max(5.0, distance * 0.44),
    maxDistance: Math.max(20.0, distance * 1.65),
  };
}

export class ChessScene {
  constructor(container) {
    this.container = container;
    this.mode = 'classic'; // 'classic' | 'holo'

    // Renderer tuned for ~60 FPS on RTX 3050 laptops & smooth adaptive mobile tiers
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.currentQuality = null;
    this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.autoFpsSamples = [];
    this.autoLowFpsDuration = 0;
    this.contextLost = false;

    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Smart shadow updating: only re-render shadow maps when pieces/players/modes change
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss/restore cleanly on mobile backgrounding
    this._onContextLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      this.markShadowsDirty();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this._onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this._onContextRestored, false);

    // Scene & subtle moody studio atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0d12);
    this.scene.fog = new THREE.FogExp2(0x0b0d12, 0.022);

    // Camera & OrbitControls (touch-friendly one-finger rotate + two-finger pinch zoom)
    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 140);
    this.camera.position.set(0, 7.6, 9.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.25, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.4;
    this.controls.maxDistance = 18.5;
    this.controls.minPolarAngle = 0.24;
    this.controls.maxPolarAngle = Math.PI * 0.465; // floor limit
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.update();

    // Camera flip animation state
    this.facingSide = 'w';
    this.cameraTransition = null;
    this.shakeIntensity = 0;

    // Environment reflections (PMREM + RoomEnvironment — 100% offline!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    // Textures & Piece factory
    this.textures = createStudioTexturePack(this.renderer);
    this.pieceFactory = new ChessPieceFactory(this.textures);

    // Object registries
    this.squareMeshes = new Map();
    this.pickables = [];
    this.pieceMeshes = new Map(); // square -> Group
    this.capturedGroups = { w: [], b: [] }; // pieces captured BY w / BY b
    this.animations = [];
    this.legalHighlightMeshes = [];
    this.lastMoveMeshes = [];

    // Raycaster
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    // Shared clock uniforms for GLSL shaders
    this.holoTime = 0;
    this.holoUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    };

    // Build studio scene
    this._buildLighting();
    this._buildStudioBackdrop();
    this._buildPedestalTable();
    this._buildChessboard();
    this._buildSideTrays();
    this._buildDustParticles();
    this._buildIndicators();
    this._buildHoloFX();

    // Optional seated human players (White & Black) facing across the table
    this.playersSystem = new SeatedPlayersSystem(this.scene, {
      defaultTableObjects: this.defaultTableObjects,
      tableMat: this.tableMat,
      frameMat: this.frameClassicMat,
      brassMat: this.brassMat,
      maxAniso: this.textures.maxAniso,
    });

    // Cache board bounding box dimensions for exact aspect-aware camera framing
    this.boardGroup.updateMatrixWorld(true);
    const boardBox = new THREE.Box3().setFromObject(this.boardGroup);
    const boardSize = new THREE.Vector3();
    boardBox.getSize(boardSize);
    this.boardBounds = {
      width: Math.max(9.4, boardSize.x),
      depth: Math.max(9.4, boardSize.z),
    };

    // ResizeObserver + debounced resize & orientationchange listeners
    this._resizeTimer = null;
    this._onResize = () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => this.resize(true), 95);
    };
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(container);
    }

    // Apply initial classic mode & responsive framing
    this.setVisualMode('classic');
    this.resize(true);
  }

  _buildLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xf3ebdd, 0x1b1d26, 0.42);
    this.scene.add(this.hemiLight);

    // Warm studio key spotlight casting crisp soft shadows across the pieces
    this.keyLight = new THREE.SpotLight(0xffe6bf, 130, 42, Math.PI * 0.29, 0.56, 1.35);
    this.keyLight.position.set(7.5, 13.5, 8.2);
    this.keyLight.target.position.set(0, 0.1, 0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.00025;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 2.6;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool subtle rim light defining silhouettes & ebony piece edges
    this.rimLight = new THREE.DirectionalLight(0x8dbdff, 1.15);
    this.rimLight.position.set(-9, 6.5, -10);
    this.scene.add(this.rimLight);

    // Soft warm back-fill to prevent harsh crushed shadows
    this.fillLight = new THREE.PointLight(0xffcf94, 16, 26, 1.6);
    this.fillLight.position.set(-7.5, 5.2, 6.5);
    this.scene.add(this.fillLight);
  }

  _buildStudioBackdrop() {
    // Moody studio radial dome shader
    const domeGeo = new THREE.SphereGeometry(55, 32, 20);
    this.backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x0b0e16) },
        uMid: { value: new THREE.Color(0x161419) },
        uBot: { value: new THREE.Color(0x07080c) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uBot;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = h > 0.0 ? mix(uMid, uTop, pow(h, 0.7)) : mix(uMid, uBot, pow(-h, 0.8));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, this.backdropMat);
    this.scene.add(dome);
  }

  _buildPedestalTable() {
    // Wide dark studio slate/leather tabletop supporting the board & side trays
    const tableGeo = new THREE.CylinderGeometry(10.8, 11.1, 0.55, 64);
    this.tableMat = new THREE.MeshStandardMaterial({
      color: 0x26252a,
      map: this.textures.table.map,
      roughnessMap: this.textures.table.roughnessMap,
      roughness: 0.78,
      metalness: 0.14,
    });
    const table = new THREE.Mesh(tableGeo, this.tableMat);
    table.position.y = -0.68;
    table.receiveShadow = true;
    this.scene.add(table);

    // Subtle inlaid brass table edge ring
    const trimGeo = new THREE.TorusGeometry(10.82, 0.045, 12, 96);
    trimGeo.rotateX(Math.PI / 2);
    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xdab76d,
      roughness: 0.28,
      metalness: 0.88,
    });
    this.tableTrim = new THREE.Mesh(trimGeo, this.brassMat);
    this.tableTrim.position.y = -0.415;
    this.scene.add(this.tableTrim);
    this.holoTrimMat = new THREE.MeshBasicMaterial({ color: 0x2fe2ff });

    // Lower pedestal column
    const colGeo = new THREE.CylinderGeometry(3.2, 4.4, 8.0, 40);
    const col = new THREE.Mesh(colGeo, this.tableMat);
    col.position.y = -4.95;
    this.scene.add(col);

    // Keep references so Players: ON can swap cleanly to the tailored oval chess table
    this.defaultTableObjects = [table, this.tableTrim, col];
  }

  _buildChessboard() {
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);

    // Shared materials so mode switching is instant & zero-GC
    this.classicLightMat = new THREE.MeshPhysicalMaterial({
      color: 0xefe5d1,
      map: this.textures.lightSquare.map,
      bumpMap: this.textures.lightSquare.bumpMap,
      bumpScale: 0.008,
      roughnessMap: this.textures.lightSquare.roughnessMap,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
    });

    this.classicDarkMat = new THREE.MeshPhysicalMaterial({
      color: 0x704a32,
      map: this.textures.darkSquare.map,
      bumpMap: this.textures.darkSquare.bumpMap,
      bumpScale: 0.012,
      roughnessMap: this.textures.darkSquare.roughnessMap,
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.58,
      clearcoatRoughness: 0.2,
    });

    this.holoLightMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3852,
      map: this.textures.obsidian.map,
      roughnessMap: this.textures.obsidian.roughnessMap,
      roughness: 0.14,
      metalness: 0.58,
      emissive: 0x0a2e45,
      emissiveIntensity: 0.55,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });

    this.holoDarkMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a111c,
      map: this.textures.obsidian.map,
      roughnessMap: this.textures.obsidian.roughnessMap,
      roughness: 0.18,
      metalness: 0.48,
      emissive: 0x030c18,
      emissiveIntensity: 0.35,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
    });

    // Individual slightly beveled square tiles for crisp specular edge catch
    const tileShape = new THREE.Shape();
    const half = SQUARE_SIZE * 0.492;
    const r = 0.02;
    tileShape.moveTo(-half + r, -half);
    tileShape.lineTo(half - r, -half);
    tileShape.quadraticCurveTo(half, -half, half, -half + r);
    tileShape.lineTo(half, half - r);
    tileShape.quadraticCurveTo(half, half, half - r, half);
    tileShape.lineTo(-half + r, half);
    tileShape.quadraticCurveTo(-half, half, -half, half - r);
    tileShape.lineTo(-half, -half + r);
    tileShape.quadraticCurveTo(-half, -half, -half + r, -half);

    const tileGeo = new THREE.ExtrudeGeometry(tileShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    tileGeo.rotateX(Math.PI / 2); // align flat in XZ, top slightly above y=0
    tileGeo.translate(0, -0.012, 0); // top surface precisely at y = 0.0

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const isLight = (row + col) % 2 === 1;
        const sqName = `${FILES[col]}${row + 1}`;
        const mat = isLight ? this.classicLightMat : this.classicDarkMat;
        const mesh = new THREE.Mesh(tileGeo, mat);
        mesh.position.set((col - 3.5) * SQUARE_SIZE, 0, (3.5 - row) * SQUARE_SIZE);
        mesh.receiveShadow = true;
        mesh.userData = { square: sqName, isLight, isTile: true };
        this.boardGroup.add(mesh);
        this.squareMeshes.set(sqName, mesh);
        this.pickables.push(mesh);
      }
    }

    // Thin brass inner inlay hairline framing the 8x8 playing field
    const inlayGeo = new THREE.BoxGeometry(8.14, 0.04, 8.14);
    const inlay = new THREE.Mesh(inlayGeo, this.brassMat);
    inlay.position.y = -0.032;
    this.boardGroup.add(inlay);

    // Rich beveled outer walnut frame
    this.frameClassicMat = new THREE.MeshPhysicalMaterial({
      color: 0x5c3720,
      map: this.textures.frameWood.map,
      bumpMap: this.textures.frameWood.bumpMap,
      bumpScale: 0.015,
      roughnessMap: this.textures.frameWood.roughnessMap,
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
    });

    this.frameHoloMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1626,
      map: this.textures.obsidian.map,
      roughness: 0.16,
      metalness: 0.72,
      emissive: 0x062036,
      emissiveIntensity: 0.45,
      clearcoat: 0.9,
    });

    const outerSize = 9.46;
    const frameBaseGeo = new THREE.BoxGeometry(outerSize, 0.32, outerSize);
    this.frameMesh = new THREE.Mesh(frameBaseGeo, this.frameClassicMat);
    this.frameMesh.position.y = -0.205;
    this.frameMesh.castShadow = true;
    this.frameMesh.receiveShadow = true;
    this.boardGroup.add(this.frameMesh);

    // Raised stepped border rails around the squares
    const railH = 0.068;
    const railW = 0.66;
    const railOffset = 4.0 + railW / 2 + 0.04;
    const railNSGeo = new THREE.BoxGeometry(outerSize - 0.04, railH, railW);
    const railEWGeo = new THREE.BoxGeometry(railW, railH, 8.08);
    this.railMeshes = [];
    [
      [railNSGeo, 0, -0.042, railOffset],
      [railNSGeo, 0, -0.042, -railOffset],
      [railEWGeo, railOffset, -0.042, 0],
      [railEWGeo, -railOffset, -0.042, 0],
    ].forEach(([geo, x, y, z]) => {
      const m = new THREE.Mesh(geo, this.frameClassicMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      m.castShadow = true;
      this.boardGroup.add(m);
      this.railMeshes.push(m);
    });

    // Brass corner accent studs
    const cornerGeo = new THREE.BoxGeometry(0.18, 0.075, 0.18);
    const cOff = outerSize / 2 - 0.12;
    this.cornerStuds = [];
    [
      [-cOff, -cOff],
      [cOff, -cOff],
      [-cOff, cOff],
      [cOff, cOff],
    ].forEach(([x, z]) => {
      const stud = new THREE.Mesh(cornerGeo, this.brassMat);
      stud.position.set(x, -0.03, z);
      this.boardGroup.add(stud);
      this.cornerStuds.push(stud);
    });

    // Felt underside resting on pedestal table
    const feltGeo = new THREE.BoxGeometry(outerSize - 0.16, 0.055, outerSize - 0.16);
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x163829,
      map: this.textures.felt.map,
      bumpMap: this.textures.felt.bumpMap,
      bumpScale: 0.015,
      roughness: 0.96,
    });
    const feltBottom = new THREE.Mesh(feltGeo, feltMat);
    feltBottom.position.y = -0.388;
    feltBottom.receiveShadow = true;
    this.boardGroup.add(feltBottom);

    // Brass inlaid coordinate labels (A–H, 1–8) along outer rails
    const labelGeo = new THREE.PlaneGeometry(0.38, 0.38);
    labelGeo.rotateX(-Math.PI / 2);

    this.coordMeshes = [];
    for (let i = 0; i < 8; i++) {
      const fileTex = createCoordinateLabelTexture(FILES[i].toUpperCase(), { maxAniso: this.textures.maxAniso });
      const rankTex = createCoordinateLabelTexture(String(i + 1), { maxAniso: this.textures.maxAniso });
      const fMat = new THREE.MeshBasicMaterial({ map: fileTex, transparent: true, opacity: 0.92 });
      const rMat = new THREE.MeshBasicMaterial({ map: rankTex, transparent: true, opacity: 0.92 });

      // South edge (White side)
      const fS = new THREE.Mesh(labelGeo, fMat);
      fS.position.set((i - 3.5) * SQUARE_SIZE, -0.005, railOffset);
      this.boardGroup.add(fS);

      // North edge (Black side, rotated 180 deg)
      const fN = new THREE.Mesh(labelGeo, fMat);
      fN.position.set((i - 3.5) * SQUARE_SIZE, -0.005, -railOffset);
      fN.rotation.y = Math.PI;
      this.boardGroup.add(fN);

      // West edge (a-file side)
      const rW = new THREE.Mesh(labelGeo, rMat);
      rW.position.set(-railOffset, -0.005, (3.5 - i) * SQUARE_SIZE);
      this.boardGroup.add(rW);

      // East edge (h-file side)
      const rE = new THREE.Mesh(labelGeo, rMat);
      rE.position.set(railOffset, -0.005, (3.5 - i) * SQUARE_SIZE);
      rE.rotation.y = Math.PI;
      this.boardGroup.add(rE);

      this.coordMeshes.push(fS, fN, rW, rE);
    }
  }

  _buildSideTrays() {
    this.trayFeltMat = new THREE.MeshStandardMaterial({
      color: 0x163829,
      map: this.textures.felt.map,
      bumpMap: this.textures.felt.bumpMap,
      bumpScale: 0.012,
      roughness: 0.96,
    });

    this.trayMeshes = [];
    const trayW = 2.05;
    const trayL = 7.4;
    const trayH = 0.22;

    const createTray = (xCenter) => {
      const grp = new THREE.Group();
      grp.position.set(xCenter, -0.3, 0);

      const base = new THREE.Mesh(new THREE.BoxGeometry(trayW, trayH, trayL), this.frameClassicMat);
      base.castShadow = true;
      base.receiveShadow = true;
      grp.add(base);
      this.trayMeshes.push(base);

      // Plush felt inset bed
      const felt = new THREE.Mesh(new THREE.BoxGeometry(trayW - 0.24, 0.04, trayL - 0.24), this.trayFeltMat);
      felt.position.y = trayH / 2 - 0.01;
      felt.receiveShadow = true;
      grp.add(felt);

      // Raised bevel walls
      const wallH = 0.14;
      const wallT = 0.12;
      const lrGeo = new THREE.BoxGeometry(wallT, wallH, trayL);
      const tbGeo = new THREE.BoxGeometry(trayW, wallH, wallT);
      [
        [lrGeo, trayW / 2 - wallT / 2, trayH / 2 + wallH / 2 - 0.02, 0],
        [lrGeo, -trayW / 2 + wallT / 2, trayH / 2 + wallH / 2 - 0.02, 0],
        [tbGeo, 0, trayH / 2 + wallH / 2 - 0.02, trayL / 2 - wallT / 2],
        [tbGeo, 0, trayH / 2 + wallH / 2 - 0.02, -trayL / 2 + wallT / 2],
      ].forEach(([g, x, y, z]) => {
        const wall = new THREE.Mesh(g, this.frameClassicMat);
        wall.position.set(x, y, z);
        wall.castShadow = true;
        wall.receiveShadow = true;
        grp.add(wall);
        this.trayMeshes.push(wall);
      });

      this.scene.add(grp);
      return grp;
    };

    // East tray (+X): pieces captured by White (missing Black pieces)
    this.trayEast = createTray(6.25);
    // West tray (-X): pieces captured by Black (missing White pieces)
    this.trayWest = createTray(-6.25);
  }

  _buildDustParticles() {
    const count = 160;
    const positions = new Float32Array(count * 3);
    this.dustVelocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = 0.6 + Math.random() * 8.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 16;

      this.dustVelocities[i * 3] = (Math.random() - 0.5) * 0.08;
      this.dustVelocities[i * 3 + 1] = 0.02 + Math.random() * 0.05;
      this.dustVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.dustMat = new THREE.PointsMaterial({
      size: 0.14,
      map: this.textures.dustGlow,
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.dustPoints = new THREE.Points(geo, this.dustMat);
    this.scene.add(this.dustPoints);
  }

  _buildIndicators() {
    // Hover highlight frame
    const hoverGeo = new THREE.RingGeometry(0.42, 0.475, 4);
    hoverGeo.rotateX(-Math.PI / 2);
    hoverGeo.rotateY(Math.PI / 4);
    this.hoverMat = new THREE.MeshBasicMaterial({
      color: 0xf4d284,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hoverRing = new THREE.Mesh(hoverGeo, this.hoverMat);
    this.hoverRing.position.y = 0.015;
    this.hoverRing.visible = false;
    this.scene.add(this.hoverRing);

    // Selected square glowing ring
    const selGeo = new THREE.RingGeometry(0.36, 0.46, 36);
    selGeo.rotateX(-Math.PI / 2);
    this.selectMat = new THREE.MeshBasicMaterial({
      color: 0xf6cf74,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selGeo, this.selectMat);
    this.selectRing.position.y = 0.018;
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);

    // Pulsing crimson ring under checked King
    const chkGeo = new THREE.RingGeometry(0.34, 0.49, 40);
    chkGeo.rotateX(-Math.PI / 2);
    this.checkMat = new THREE.MeshBasicMaterial({
      color: 0xff3b47,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.checkRing = new THREE.Mesh(chkGeo, this.checkMat);
    this.checkRing.position.y = 0.022;
    this.checkRing.visible = false;
    this.scene.add(this.checkRing);

    // Container for legal-move rings & last-move indicators
    this.indicatorsGroup = new THREE.Group();
    this.scene.add(this.indicatorsGroup);

    // Reusable geometries for legal-move indicators
    this.normalMoveRingGeo = new THREE.RingGeometry(0.14, 0.24, 32);
    this.normalMoveRingGeo.rotateX(-Math.PI / 2);
    this.normalMoveDotGeo = new THREE.CircleGeometry(0.11, 24);
    this.normalMoveDotGeo.rotateX(-Math.PI / 2);

    this.captureRingGeo = new THREE.RingGeometry(0.37, 0.465, 36);
    this.captureRingGeo.rotateX(-Math.PI / 2);

    this.lastMoveTileGeo = new THREE.PlaneGeometry(0.94, 0.94);
    this.lastMoveTileGeo.rotateX(-Math.PI / 2);

    // Container for 4D glowing arc & ghost echo
    this.fourDGroup = new THREE.Group();
    this.scene.add(this.fourDGroup);
    this.activeGhost = null;
    this.activeArc = null;
  }

  _buildHoloFX() {
    // 4D Cyber-Holo animated GLSL infinite perspective grid floor
    const gridGeo = new THREE.PlaneGeometry(80, 80);
    gridGeo.rotateX(-Math.PI / 2);
    this.holoGridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: this.holoUniforms.uTime,
        uIntensity: this.holoUniforms.uIntensity,
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec3 vWorldPos;
        void main() {
          vec2 p = vWorldPos.xz;
          vec2 grid = abs(fract(p * 0.5 - 0.5) - 0.5) / fwidth(p * 0.5);
          float line = 1.0 - min(min(grid.x, grid.y), 1.0);
          float dist = length(p);
          float wave = 0.5 + 0.5 * sin(dist * 0.85 - uTime * 2.4);
          float fade = smoothstep(32.0, 5.5, dist) * smoothstep(3.5, 6.2, dist);
          vec3 col = mix(vec3(0.12, 0.85, 1.0), vec3(0.95, 0.25, 0.78), wave);
          float alpha = line * fade * (0.28 + 0.35 * wave) * uIntensity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.holoGrid = new THREE.Mesh(gridGeo, this.holoGridMat);
    this.holoGrid.position.y = -0.39;
    this.holoGrid.visible = false;
    this.scene.add(this.holoGrid);

    // Animated GLSL energy border wrapping the board in 4D Cyber-Holo mode
    const borderGeo = new THREE.BoxGeometry(9.64, 0.12, 9.64);
    this.holoBorderMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.holoUniforms.uTime,
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vPos;
        void main() {
          float angle = atan(vPos.z, vPos.x);
          float pulse = 0.5 + 0.5 * sin(angle * 3.0 + uTime * 3.2);
          float edgeX = smoothstep(4.62, 4.82, abs(vPos.x));
          float edgeZ = smoothstep(4.62, 4.82, abs(vPos.z));
          float mask = max(edgeX, edgeZ);
          vec3 col = mix(vec3(0.2, 0.92, 1.0), vec3(1.0, 0.26, 0.78), pulse);
          gl_FragColor = vec4(col, mask * (0.45 + 0.35 * pulse));
        }
      `,
    });
    this.holoBorder = new THREE.Mesh(borderGeo, this.holoBorderMat);
    this.holoBorder.position.y = -0.14;
    this.holoBorder.visible = false;
    this.scene.add(this.holoBorder);
  }

  setVisualMode(mode) {
    this.mode = mode === 'holo' ? 'holo' : 'classic';
    const isHolo = this.mode === 'holo';

    // Update backdrop & fog
    this.backdropMat.uniforms.uTop.value.set(isHolo ? 0x050914 : 0x0b0e16);
    this.backdropMat.uniforms.uMid.value.set(isHolo ? 0x091628 : 0x161419);
    this.backdropMat.uniforms.uBot.value.set(isHolo ? 0x02050c : 0x07080c);
    this.scene.fog.color.set(isHolo ? 0x050a14 : 0x0b0d12);
    this.scene.environmentIntensity = isHolo ? 0.85 : 0.62;

    // Update lighting colors
    this.keyLight.color.set(isHolo ? 0x9ceeff : 0xffe6bf);
    this.keyLight.intensity = isHolo ? 115 : 130;
    this.rimLight.color.set(isHolo ? 0xff4ec7 : 0x8dbdff);
    this.rimLight.intensity = isHolo ? 1.8 : 1.15;
    this.fillLight.color.set(isHolo ? 0x35d6ff : 0xffcf94);

    // Swap board tiles
    for (const tile of this.squareMeshes.values()) {
      const isLight = tile.userData.isLight;
      tile.material = isHolo
        ? isLight
          ? this.holoLightMat
          : this.holoDarkMat
        : isLight
          ? this.classicLightMat
          : this.classicDarkMat;
    }

    // Frame, rails & trays
    const frameMat = isHolo ? this.frameHoloMat : this.frameClassicMat;
    this.frameMesh.material = frameMat;
    this.railMeshes.forEach((m) => (m.material = frameMat));
    this.trayMeshes.forEach((m) => (m.material = frameMat));

    this.tableMat.color.set(isHolo ? 0x0b111c : 0x26252a);
    this.tableTrim.material = isHolo ? this.holoTrimMat : this.brassMat;
    this.trayFeltMat.color.set(isHolo ? 0x0a1c2e : 0x163829);

    // Particles & holo FX
    this.dustMat.color.set(isHolo ? 0x5eeeff : 0xffe4b5);
    this.dustMat.opacity = isHolo ? 0.56 : 0.38;
    this.holoGrid.visible = isHolo;
    this.holoBorder.visible = isHolo;
    this.holoUniforms.uIntensity.value = isHolo ? 1.0 : 0.0;

    // Selection & hover colors
    this.selectMat.color.set(isHolo ? 0x42e8ff : 0xf6cf74);
    this.hoverMat.color.set(isHolo ? 0x9bf6ff : 0xf4d284);

    // Update all board pieces & captured tray pieces
    for (const p of this.pieceMeshes.values()) {
      this.pieceFactory.applyModeToPiece(p, this.mode);
    }
    for (const list of [this.capturedGroups.w, this.capturedGroups.b]) {
      for (const p of list) {
        this.pieceFactory.applyModeToPiece(p, this.mode);
      }
    }

    // Retint existing 4D arc/ghost if present
    if (this.activeArc) {
      this.activeArc.material.color.set(isHolo ? 0x42e8ff : 0xf1c76b);
      this.activeArc.material.opacity = isHolo ? 0.72 : 0.45;
    }
    if (this.activeGhost && this.activeGhost.userData.ghostMat) {
      this.activeGhost.userData.ghostMat.color.set(isHolo ? 0x42e8ff : 0xe9c472);
      this.activeGhost.userData.ghostMat.wireframe = isHolo;
      this.activeGhost.userData.ghostMat.opacity = isHolo ? 0.28 : 0.17;
    }

    if (this.playersSystem) {
      this.playersSystem.setVisualMode(this.mode);
    }
    this.markShadowsDirty();
  }

  markShadowsDirty() {
    if (this.renderer?.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  /**
   * Applies an adaptive graphics quality preset (High / Smooth / Battery Saver)
   * safely at runtime without losing game state.
   */
  applyQualityPreset(preset) {
    this.currentQuality = preset;
    this.autoFpsSamples = [];
    this.autoLowFpsDuration = 0;

    // 1. Pixel ratio cap (huge GPU savings on 2.75x-3x mobile displays)
    const targetPR = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    this.currentPixelRatio = targetPR;
    this.renderer.setPixelRatio(targetPR);
    this.renderer.setSize(this.container.clientWidth, Math.max(1, this.container.clientHeight));

    // 2. Shadow map toggle & resolution (dispose previous RT cleanly when changing)
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.keyLight.castShadow = preset.shadowsEnabled;
    const nextType = preset.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.type = nextType;
    if (
      this.keyLight.shadow.map &&
      this.keyLight.shadow.mapSize.x !== preset.shadowMapSize
    ) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    this.keyLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.markShadowsDirty();

    // 3. Dust particle density
    if (this.dustPoints?.geometry) {
      const userDust = this.dustEnabled !== false;
      this.dustPoints.visible = userDust && preset.dustCount > 0;
      this.dustPoints.geometry.setDrawRange(0, Math.min(160, preset.dustCount));
    }

    // 4. Pocket badge resolution & anisotropy cap
    const maxCap = Math.min(
      preset.maxAniso,
      this.renderer.capabilities.getMaxAnisotropy?.() || 1
    );
    if (this.playersSystem) {
      this.playersSystem.setPocketResolution(
        preset.pocketWidth,
        preset.pocketHeight,
        maxCap
      );
    }

    // 5. Low-FX CSS blur toggle on mobile / battery saver
    document.body.classList.toggle('low-fx', Boolean(preset.lowFxUI));
  }

  setDustEnabled(enabled) {
    this.dustEnabled = Boolean(enabled);
    const qualityAllows = (this.currentQuality?.dustCount ?? 160) > 0;
    if (this.dustPoints) {
      this.dustPoints.visible = this.dustEnabled && qualityAllows;
    }
  }

  setEchoTrailEnabled(enabled) {
    this.echoTrailEnabled = Boolean(enabled);
    if (this.fourDGroup) {
      this.fourDGroup.visible = this.echoTrailEnabled;
    }
    if (this.lastMoveMeshes) {
      this.lastMoveMeshes.forEach((m) => (m.visible = this.echoTrailEnabled));
    }
  }

  setCoordsEnabled(enabled) {
    this.coordsEnabled = Boolean(enabled);
    if (this.coordMeshes) {
      this.coordMeshes.forEach((m) => (m.visible = this.coordsEnabled));
    }
  }

  setPlayersEnabled(enabled) {
    if (!this.playersSystem) return;
    this.playersSystem.setEnabled(enabled);
    this.markShadowsDirty();
    this.orbitCameraToSide(this.facingSide, 0.72);
  }

  /**
   * Immediately snaps any in-flight piece/arm animation to its exact destination
   * so fast consecutive clicks never leave a hand stuck or drop a piece in mid-air.
   */
  flushPendingAnimations() {
    while (this.animations.length > 0) {
      const a = this.animations.shift();
      a.mesh.position.copy(a.end);
      a.mesh.scale.setScalar(a.targetScale);
      a.mesh.rotation.set(0, a.baseRotY + a.spinY, 0);
      a.onComplete?.();
    }
    this.playersSystem?.cancelActiveAction();
  }

  /**
   * Computes exact stacked slot position inside the east (+X) or west (-X) physical side tray.
   */
  _getCapturedTrayPosition(capturedByColor, index) {
    const isEast = capturedByColor === 'w';
    const baseX = isEast ? 6.25 : -6.25;
    const cols = 2;
    const colIdx = index % cols;
    const rowIdx = Math.floor(index / cols); // 0..7
    const xOffset = (colIdx - 0.5) * 0.86;
    const zOffset = (rowIdx - 3.5) * 0.84;
    return new THREE.Vector3(baseX + xOffset, -0.17, isEast ? zOffset : -zOffset);
  }

  /**
   * Rebuilds all live board pieces & side-tray pieces cleanly from a chess.js board matrix + captured lists.
   */
  syncFromSnapshot(snapshot, boardMatrix) {
    // Cancel in-flight animations & park player hands calmly at rest
    this.animations.length = 0;
    this.playersSystem?.cancelActiveAction();
    if (snapshot?.lastMove?.to) {
      this.playersSystem?.setLookTarget(squareToWorld(snapshot.lastMove.to));
    } else {
      this.playersSystem?.setLookTarget(new THREE.Vector3(0, 0.4, 0));
    }

    // Remove existing board pieces
    for (const grp of this.pieceMeshes.values()) {
      this.scene.remove(grp);
    }
    this.pieceMeshes.clear();

    // Remove existing captured pieces
    for (const side of ['w', 'b']) {
      for (const grp of this.capturedGroups[side]) {
        this.scene.remove(grp);
      }
      this.capturedGroups[side] = [];
    }

    // Place live board pieces
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = boardMatrix[r][c];
        if (!piece) continue;
        const pos = squareToWorld(piece.square);
        const mesh = this.pieceFactory.createPiece(piece.type, piece.color, this.mode);
        mesh.position.copy(pos);
        this.scene.add(mesh);
        this.pieceMeshes.set(piece.square, mesh);
      }
    }

    // Populate physical side trays
    if (snapshot?.captured) {
      ['w', 'b'].forEach((capturedBy) => {
        const pieceColor = capturedBy === 'w' ? 'b' : 'w';
        snapshot.captured[capturedBy].forEach((type, idx) => {
          const mesh = this.pieceFactory.createPiece(type, pieceColor, this.mode);
          mesh.scale.setScalar(0.84);
          const slot = this._getCapturedTrayPosition(capturedBy, idx);
          mesh.position.copy(slot);
          this.scene.add(mesh);
          this.capturedGroups[capturedBy].push(mesh);
        });
      });
    }

    // Update Check indicator & 4D trail
    this.setCheckSquare(snapshot?.checkedKingSquare || null);
    this.updateLastMoveAnd4DTrail(snapshot?.lastMove || null);
    this.markShadowsDirty();
  }

  /**
   * Animates a legal chess move with lift, parabolic arc, subtle settle tilt,
   * capture knock/glide into the side tray, and 4D trail update.
   */
  animateMove(moveObj, { onImpact, onDone } = {}) {
    const { from, to, color, piece, captured, flags = '', promotion } = moveObj;
    const movingMesh = this.pieceMeshes.get(from);
    if (!movingMesh) {
      onDone?.();
      return;
    }

    // Flush any previous unfinished animation cleanly on fast consecutive clicks
    if (this.animations.length > 0) {
      this.flushPendingAnimations();
    }

    const fromPos = squareToWorld(from);
    const toPos = squareToWorld(to);
    const isEnPassant = flags.includes('e');
    const isCastleKing = flags.includes('k');
    const isCastleQueen = flags.includes('q');
    const usePlayers = Boolean(this.playersSystem?.enabled);
    const totalPlayerDuration = 1.24;

    // Measure exact piece top grip height via Box3 for accurate hand alignment
    movingMesh.updateMatrixWorld(true);
    const pieceBox = new THREE.Box3().setFromObject(movingMesh);
    const gripHeight = pieceBox.isEmpty() ? 1.05 : Math.max(0.75, pieceBox.max.y - 0.12);

    // Update piece map immediately for clean state consistency
    this.pieceMeshes.delete(from);

    // Handle captured piece glide to side tray
    if (captured) {
      const capSquare = isEnPassant
        ? `${to[0]}${color === 'w' ? parseInt(to[1], 10) - 1 : parseInt(to[1], 10) + 1}`
        : to;
      const capMesh = this.pieceMeshes.get(capSquare);
      if (capMesh) {
        this.pieceMeshes.delete(capSquare);
        const trayIdx = this.capturedGroups[color].length;
        this.capturedGroups[color].push(capMesh);
        const targetPos = this._getCapturedTrayPosition(color, trayIdx);
        this._queueAnimation({
          mesh: capMesh,
          start: capMesh.position.clone(),
          end: targetPos,
          arcHeight: 1.55,
          startDelay: usePlayers ? totalPlayerDuration * 0.24 : 0,
          duration: usePlayers ? totalPlayerDuration * 0.30 : 0.44,
          targetScale: 0.84,
          spinY: (Math.random() > 0.5 ? 1 : -1) * Math.PI * 0.5,
        });
      }
      // Micro-shake on heavy captures
      if (!usePlayers) {
        this.triggerShake(captured === 'q' || captured === 'r' ? 0.14 : 0.085);
      }
    }

    // Handle pawn promotion mesh swap cleanly
    let activeMesh = movingMesh;
    if (promotion) {
      this.scene.remove(movingMesh);
      activeMesh = this.pieceFactory.createPiece(promotion, color, this.mode);
      activeMesh.position.copy(fromPos);
      this.scene.add(activeMesh);
    }
    this.pieceMeshes.set(to, activeMesh);

    const dist = fromPos.distanceTo(toPos);
    const duration = usePlayers
      ? totalPlayerDuration * 0.38
      : Math.max(0.28, Math.min(0.46, 0.24 + dist * 0.032));
    const startDelay = usePlayers ? totalPlayerDuration * 0.36 : 0;
    const arcHeight = usePlayers
      ? Math.max(1.72, dist * 0.2)
      : piece === 'n'
        ? 1.45
        : Math.max(0.48, dist * 0.14);

    if (usePlayers) {
      this.playersSystem.startMoveAction({
        color,
        fromPos,
        toPos,
        gripHeight,
        arcHeight,
        duration: totalPlayerDuration,
      });
    }

    // Queue main moving piece parabolic animation synced to exact hand carry window
    this._queueAnimation({
      mesh: activeMesh,
      start: fromPos.clone(),
      end: toPos.clone(),
      arcHeight,
      startDelay,
      duration,
      settleTilt: !usePlayers,
      onComplete: () => {
        if (usePlayers && captured) {
          this.triggerShake(captured === 'q' || captured === 'r' ? 0.14 : 0.085);
        }
        onImpact?.(toPos);
        onDone?.();
      },
    });

    // Handle castling rook animation simultaneously (or smoothly right after king lifts)
    if (isCastleKing || isCastleQueen) {
      const rank = color === 'w' ? '1' : '8';
      const rookFrom = isCastleKing ? `h${rank}` : `a${rank}`;
      const rookTo = isCastleKing ? `f${rank}` : `d${rank}`;
      const rookMesh = this.pieceMeshes.get(rookFrom);
      if (rookMesh) {
        this.pieceMeshes.delete(rookFrom);
        this.pieceMeshes.set(rookTo, rookMesh);
        this._queueAnimation({
          mesh: rookMesh,
          start: squareToWorld(rookFrom),
          end: squareToWorld(rookTo),
          arcHeight: 0.65,
          startDelay: usePlayers ? totalPlayerDuration * 0.46 : 0,
          duration: usePlayers ? totalPlayerDuration * 0.32 : duration + 0.12,
          settleTilt: true,
        });
      }
    }

    // Show 4D glowing arc & ghost echo
    this.updateLastMoveAnd4DTrail(moveObj);
  }

  _queueAnimation({
    mesh,
    start,
    end,
    arcHeight = 0.6,
    startDelay = 0,
    duration = 0.34,
    targetScale = 1.0,
    settleTilt = false,
    spinY = 0,
    onComplete = null,
  }) {
    const startScale = mesh.scale.x;
    const baseRotY = mesh.rotation.y;
    const dir = new THREE.Vector3().subVectors(end, start);
    const tiltAxis = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const validAxis = tiltAxis.lengthSq() > 0.001;

    this.animations.push({
      mesh,
      start,
      end,
      arcHeight,
      startDelay,
      duration,
      elapsed: 0,
      startScale,
      targetScale,
      baseRotY,
      spinY,
      settleTilt,
      tiltAxis: validAxis ? tiltAxis : new THREE.Vector3(1, 0, 0),
      onComplete,
    });
  }

  triggerShake(amount = 0.12) {
    this.shakeIntensity = Math.max(this.shakeIntensity, amount);
  }

  setHoveredSquare(square) {
    if (!square) {
      this.hoverRing.visible = false;
      this.hoverMat.opacity = 0;
      return;
    }
    const p = squareToWorld(square);
    this.hoverRing.position.set(p.x, 0.015, p.z);
    this.hoverRing.visible = true;
    this.hoverMat.opacity = 0.72;
  }

  setSelectedSquare(square, legalMoves = [], showHints = true) {
    // Clear previous legal rings
    for (const m of this.legalHighlightMeshes) {
      this.indicatorsGroup.remove(m);
      if (m.material) m.material.dispose();
    }
    this.legalHighlightMeshes = [];

    if (!square) {
      this.selectRing.visible = false;
      return;
    }

    const pos = squareToWorld(square);
    this.selectRing.position.set(pos.x, 0.019, pos.z);
    this.selectRing.visible = true;

    // When Move Hints are OFF, keep only the selection ring on the picked piece
    if (!showHints) return;

    const isHolo = this.mode === 'holo';
    for (const move of legalMoves) {
      const target = squareToWorld(move.to);
      const flags = move.flags || '';
      const isEnPassant = flags.includes('e');
      const isCastle = flags.includes('k') || flags.includes('q');
      const isCapture = Boolean(move.captured) || isEnPassant;

      if (isCapture) {
        const mat = new THREE.MeshBasicMaterial({
          color: isEnPassant ? 0xff8a3d : 0xf14b5a,
          transparent: true,
          opacity: isEnPassant ? 0.92 : 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const ring = new THREE.Mesh(this.captureRingGeo, mat);
        ring.position.set(target.x, 0.022, target.z);
        this.indicatorsGroup.add(ring);
        this.legalHighlightMeshes.push(ring);

        // Inner pulse dot for en passant so special capture stands out clearly
        if (isEnPassant) {
          const epDotMat = new THREE.MeshBasicMaterial({
            color: 0xffb36b,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          });
          const epDot = new THREE.Mesh(this.normalMoveDotGeo, epDotMat);
          epDot.position.set(target.x, 0.023, target.z);
          this.indicatorsGroup.add(epDot);
          this.legalHighlightMeshes.push(epDot);
        }
      } else if (isCastle) {
        // Clear gold/cyan double-ring indicator for kingside/queenside castling
        const outerMat = new THREE.MeshBasicMaterial({
          color: isHolo ? 0x6ff0ff : 0xf5c85b,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const outer = new THREE.Mesh(this.captureRingGeo, outerMat);
        outer.position.set(target.x, 0.022, target.z);
        this.indicatorsGroup.add(outer);
        this.legalHighlightMeshes.push(outer);

        const innerMat = new THREE.MeshBasicMaterial({
          color: isHolo ? 0x8efaff : 0xffe49c,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const inner = new THREE.Mesh(this.normalMoveRingGeo, innerMat);
        inner.position.set(target.x, 0.023, target.z);
        this.indicatorsGroup.add(inner);
        this.legalHighlightMeshes.push(inner);
      } else {
        const colorHex = isHolo ? 0x3ef0a8 : 0x52d699;
        const ringMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(this.normalMoveRingGeo, ringMat);
        ring.position.set(target.x, 0.02, target.z);
        this.indicatorsGroup.add(ring);
        this.legalHighlightMeshes.push(ring);

        const dotMat = new THREE.MeshBasicMaterial({
          color: isHolo ? 0x8efaff : 0xf4cf76,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        });
        const dot = new THREE.Mesh(this.normalMoveDotGeo, dotMat);
        dot.position.set(target.x, 0.022, target.z);
        this.indicatorsGroup.add(dot);
        this.legalHighlightMeshes.push(dot);
      }
    }
  }

  setCheckSquare(square) {
    if (!square) {
      this.checkRing.visible = false;
      return;
    }
    const p = squareToWorld(square);
    this.checkRing.position.set(p.x, 0.024, p.z);
    this.checkRing.visible = true;
  }

  /**
   * Renders glowing 4D previous-move arc, faint ghost echo at source square,
   * and subtle last-move floor highlights.
   */
  updateLastMoveAnd4DTrail(moveObj) {
    // Clear previous last-move floor tiles
    for (const m of this.lastMoveMeshes) {
      this.indicatorsGroup.remove(m);
      m.material?.dispose();
    }
    this.lastMoveMeshes = [];

    // Clear previous 4D ghost & arc
    while (this.fourDGroup.children.length > 0) {
      const child = this.fourDGroup.children[0];
      this.fourDGroup.remove(child);
      if (child === this.activeArc) {
        child.geometry?.dispose();
        child.material?.dispose();
      }
    }
    this.activeArc = null;
    this.activeGhost = null;

    if (!moveObj) return;

    const fromPos = squareToWorld(moveObj.from);
    const toPos = squareToWorld(moveObj.to);
    const tint = this.mode === 'holo' ? 0x42e8ff : 0xf0c970;

    // Subtle glowing floor highlight on from/to squares
    [fromPos, toPos].forEach((pos, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: idx === 0 ? 0.14 : 0.22,
        depthWrite: false,
      });
      const tile = new THREE.Mesh(this.lastMoveTileGeo, mat);
      tile.position.set(pos.x, 0.008, pos.z);
      tile.visible = this.echoTrailEnabled !== false;
      this.indicatorsGroup.add(tile);
      this.lastMoveMeshes.push(tile);
    });

    // Faint 4D ghost echo left at source square
    const ghost = this.pieceFactory.createGhostPiece(moveObj.piece, moveObj.color, this.mode);
    ghost.position.copy(fromPos);
    this.fourDGroup.add(ghost);
    this.activeGhost = ghost;

    // Glowing parabolic 4D trajectory tube arc
    const mid = new THREE.Vector3().addVectors(fromPos, toPos).multiplyScalar(0.5);
    const dist = fromPos.distanceTo(toPos);
    mid.y = Math.max(0.85, Math.min(2.15, dist * 0.28 + 0.55));
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(fromPos.x, 0.35, fromPos.z),
      mid,
      new THREE.Vector3(toPos.x, 0.35, toPos.z)
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.026, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: this.mode === 'holo' ? 0.72 : 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arcMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.fourDGroup.add(arcMesh);
    this.activeArc = arcMesh;
    // Respect 4D Move Echo / Trail visibility toggle
    this.fourDGroup.visible = this.echoTrailEnabled !== false;
  }

  /**
   * Smoothly orbits camera 180 degrees around the board to face the requested side ('w' or 'b').
   */
  orbitCameraToSide(side, duration = 0.85) {
    this.facingSide = side;
    const usePlayers = Boolean(this.playersSystem?.enabled);
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const framing = computeResponsiveCameraFraming(aspect, {
      usePlayers,
      boardWidth: this.boardBounds?.width,
      boardDepth: this.boardBounds?.depth,
    });

    this.camera.fov = framing.fov;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = framing.minDistance;
    this.controls.maxDistance = framing.maxDistance;
    this.controls.target.y = framing.targetY;

    const currentOffset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const radiusXZ = framing.radiusXZ;
    const heightY = framing.heightY;

    const startAngle = Math.atan2(currentOffset.x, currentOffset.z);
    // Clean centered human-eye viewpoint with near-player auto-fade so ALL 64 squares,
    // both capture trays, and opponent's full face & heart-side pocket badge stay clear
    const overShoulder = usePlayers ? 0.08 : 0;
    const targetAngle = (side === 'w' ? 0 : Math.PI) + overShoulder;

    let delta = targetAngle - startAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;

    this.cameraTransition = {
      elapsed: 0,
      duration,
      startAngle,
      deltaAngle: delta,
      radiusXZ,
      startY: currentOffset.y,
      targetY: heightY,
    };
  }

  flipCamera() {
    this.orbitCameraToSide(this.facingSide === 'w' ? 'b' : 'w');
  }

  /**
   * Raycasts pointer coordinates (clientX, clientY) against board squares & pieces.
   */
  pickSquare(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    if (hits.length > 0 && hits[0].object.userData.square) {
      return hits[0].object.userData.square;
    }
    return null;
  }

  /**
   * Advances animations, dust drift, 4D shader pulse, check ring, camera orbit & micro-shake.
   */
  update(dt) {
    this.holoTime += dt;
    this.holoUniforms.uTime.value = this.holoTime;

    // Step piece animations (with optional startDelay for exact player hand sync)
    if (this.animations.length > 0) {
      this.markShadowsDirty();
    }
    for (let i = this.animations.length - 1; i >= 0; i--) {
      const a = this.animations[i];
      a.elapsed += dt;
      if (a.elapsed < (a.startDelay || 0)) {
        continue;
      }
      const activeTime = a.elapsed - (a.startDelay || 0);
      const t = Math.min(1, activeTime / a.duration);
      // Smooth cubic ease-in-out
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      a.mesh.position.lerpVectors(a.start, a.end, ease);
      a.mesh.position.y += Math.sin(t * Math.PI) * a.arcHeight;

      const s = THREE.MathUtils.lerp(a.startScale, a.targetScale, ease);
      a.mesh.scale.setScalar(s);

      if (a.spinY !== 0) {
        a.mesh.rotation.y = a.baseRotY + a.spinY * ease;
      }

      if (a.settleTilt) {
        // Subtle physical lean during travel & damped settle
        const lean = t < 0.85 ? Math.sin(t * Math.PI) * 0.14 : Math.sin((t - 0.85) * Math.PI * 10) * 0.04 * (1 - t) * 6;
        a.mesh.setRotationFromAxisAngle(a.tiltAxis, lean);
        a.mesh.rotateY(a.baseRotY);
      }

      if (t >= 1) {
        a.mesh.position.copy(a.end);
        a.mesh.scale.setScalar(a.targetScale);
        a.mesh.rotation.set(0, a.baseRotY + a.spinY, 0);
        this.animations.splice(i, 1);
        a.onComplete?.();
      }
    }

    // Pulsing Check ring
    if (this.checkRing.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(this.holoTime * 6.5);
      this.checkRing.scale.setScalar(0.95 + pulse * 0.12);
      this.checkMat.opacity = 0.45 + pulse * 0.5;
    }

    // Gentle hover & 4D ghost breathing
    if (this.activeGhost && this.activeGhost.userData.ghostMat) {
      const baseOp = this.mode === 'holo' ? 0.24 : 0.14;
      this.activeGhost.userData.ghostMat.opacity = baseOp + Math.sin(this.holoTime * 3.0) * 0.05;
    }

    // Drifting ambient dust particles inside spotlight cone (skip when hidden for battery saver)
    if (this.dustPoints.visible) {
      const posAttr = this.dustPoints.geometry.attributes.position;
      const activeDust = this.dustPoints.geometry.drawRange.count || posAttr.count;
      const limit = Math.min(posAttr.count, activeDust);
      for (let i = 0; i < limit; i++) {
        let x = posAttr.getX(i) + this.dustVelocities[i * 3] * dt;
        let y = posAttr.getY(i) + this.dustVelocities[i * 3 + 1] * dt;
        let z = posAttr.getZ(i) + this.dustVelocities[i * 3 + 2] * dt;
        if (y > 9.2) y = 0.5;
        if (x > 8) x = -8;
        if (x < -8) x = 8;
        if (z > 8) z = -8;
        if (z < -8) z = 8;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    }

    // Smooth 180-degree camera orbit transition
    if (this.cameraTransition) {
      const ct = this.cameraTransition;
      ct.elapsed += dt;
      const t = Math.min(1, ct.elapsed / ct.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const angle = ct.startAngle + ct.deltaAngle * ease;
      const y = THREE.MathUtils.lerp(ct.startY, ct.targetY, ease);
      this.camera.position.set(
        this.controls.target.x + Math.sin(angle) * ct.radiusXZ,
        this.controls.target.y + y,
        this.controls.target.z + Math.cos(angle) * ct.radiusXZ
      );
      if (t >= 1) this.cameraTransition = null;
    }

    this.controls.update();

    // Update seated human players (completely skipped when Players: OFF)
    const playersNeedShadow = this.playersSystem?.update(dt, this.camera);
    if (playersNeedShadow) this.markShadowsDirty();

    // Auto Dynamic Resolution safety (steps DPR down gracefully if sustained FPS < 32)
    if (this.currentQuality?.pref === 'auto' && !document.hidden && dt > 0.001) {
      const fps = 1 / dt;
      this.autoFpsSamples.push(fps);
      if (this.autoFpsSamples.length > 45) this.autoFpsSamples.shift();
      if (this.autoFpsSamples.length >= 25) {
        const avg = this.autoFpsSamples.reduce((a, b) => a + b, 0) / this.autoFpsSamples.length;
        if (avg < 32) {
          this.autoLowFpsDuration += dt;
          if (this.autoLowFpsDuration > 2.5 && this.currentPixelRatio > 0.92) {
            this.currentPixelRatio = Math.max(0.9, this.currentPixelRatio - 0.15);
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.renderer.setSize(
              this.container.clientWidth,
              Math.max(1, this.container.clientHeight)
            );
            this.autoLowFpsDuration = 0;
            this.autoFpsSamples = [];
          }
        } else {
          this.autoLowFpsDuration = Math.max(0, this.autoLowFpsDuration - dt * 0.5);
        }
      }
    }

    // Subtle micro-shake decay on heavy captures / checkmate
    if (this.shakeIntensity > 0.002) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.shakeIntensity *= Math.pow(0.06, dt);
    } else {
      this.shakeIntensity = 0;
    }
  }

  render() {
    if (this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
  }

  resize(refitCamera = false) {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;

    const framing = computeResponsiveCameraFraming(aspect, {
      usePlayers: Boolean(this.playersSystem?.enabled),
      boardWidth: this.boardBounds?.width,
      boardDepth: this.boardBounds?.depth,
    });
    this.camera.fov = framing.fov;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = framing.minDistance;
    this.controls.maxDistance = framing.maxDistance;
    this.controls.target.y = framing.targetY;

    if (refitCamera) {
      const overShoulder = this.playersSystem?.enabled ? 0.08 : 0;
      const angle = (this.facingSide === 'w' ? 0 : Math.PI) + overShoulder;
      this.camera.position.set(
        this.controls.target.x + Math.sin(angle) * framing.radiusXZ,
        this.controls.target.y + framing.heightY,
        this.controls.target.z + Math.cos(angle) * framing.radiusXZ
      );
      this.controls.update();
    }

    this.renderer.setSize(w, h);
    this.markShadowsDirty();
  }

  dispose() {
    clearTimeout(this._resizeTimer);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    this._resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this._onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this._onContextRestored);
    this.controls.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
  }
}
