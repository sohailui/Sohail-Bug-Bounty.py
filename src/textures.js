import * as THREE from 'three';

/**
 * Deterministic seeded PRNG so procedural wood grain and marble veins
 * look richly organic and consistent every time the app opens offline.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise2D(seed) {
  const rand = mulberry32(seed);
  const size = 64;
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  const sample = (x, y) => {
    const xi = Math.floor(x) & (size - 1);
    const yi = Math.floor(y) & (size - 1);
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x1 = (xi + 1) & (size - 1);
    const y1 = (yi + 1) & (size - 1);
    const aa = grid[yi * size + xi];
    const ba = grid[yi * size + x1];
    const ab = grid[y1 * size + xi];
    const bb = grid[y1 * size + x1];
    const top = aa + (ba - aa) * u;
    const bot = ab + (bb - ab) * u;
    return top + (bot - top) * v;
  };

  return (x, y, octaves = 4) => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      val += sample(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return val / norm;
  };
}

function configureTexture(canvas, { isColor = false, repeatX = 1, repeatY = 1, maxAniso = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates paired color, bump, and roughness CanvasTextures for rich dark walnut / ebony wood.
 */
export function createWoodTextures({
  seed = 101,
  size = 512,
  baseRGB = [58, 36, 22],
  veinRGB = [24, 13, 8],
  highlightRGB = [96, 62, 36],
  roughnessMin = 0.24,
  roughnessMax = 0.52,
  maxAniso = 4,
} = {}) {
  const n2 = makeNoise2D(seed);
  const cColor = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cColor.width = cBump.width = cRough.width = size;
  cColor.height = cBump.height = cRough.height = size;

  const ctxC = cColor.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const ctxR = cRough.getContext('2d');

  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      const warp = n2(u * 4.5, v * 1.4, 4) * 1.85;
      const fine = n2(u * 26.0, v * 5.0, 3);
      const pore = n2(u * 70.0, v * 14.0, 2);

      const rings = Math.sin((u * 14.0 + warp * 3.1) * Math.PI);
      const grain = Math.pow(0.5 + 0.5 * rings, 1.35);
      const streak = Math.max(0, Math.min(1, grain * 0.72 + fine * 0.28));

      // Mix vein -> base -> highlight
      let r, g, b;
      if (streak < 0.5) {
        const t = streak * 2;
        r = veinRGB[0] + (baseRGB[0] - veinRGB[0]) * t;
        g = veinRGB[1] + (baseRGB[1] - veinRGB[1]) * t;
        b = veinRGB[2] + (baseRGB[2] - veinRGB[2]) * t;
      } else {
        const t = (streak - 0.5) * 2;
        r = baseRGB[0] + (highlightRGB[0] - baseRGB[0]) * t;
        g = baseRGB[1] + (highlightRGB[1] - baseRGB[1]) * t;
        b = baseRGB[2] + (highlightRGB[2] - baseRGB[2]) * t;
      }

      const poreDip = pore < 0.34 ? (0.34 - pore) * 2.2 : 0;
      const idx = (y * size + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r * (1 - poreDip * 0.28)));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g * (1 - poreDip * 0.28)));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b * (1 - poreDip * 0.28)));
      imgC.data[idx + 3] = 255;

      const bumpVal = Math.max(0, Math.min(255, (grain * 0.55 + fine * 0.3 - poreDip * 0.45 + 0.25) * 255));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bumpVal;
      imgB.data[idx + 3] = 255;

      const roughT = Math.max(0, Math.min(1, 1 - grain * 0.55 + poreDip * 0.4));
      const roughVal = Math.round((roughnessMin + (roughnessMax - roughnessMin) * roughT) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = roughVal;
      imgR.data[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: configureTexture(cColor, { isColor: true, maxAniso }),
    bumpMap: configureTexture(cBump, { isColor: false, maxAniso }),
    roughnessMap: configureTexture(cRough, { isColor: false, maxAniso }),
  };
}

/**
 * Generates paired color, bump, and roughness CanvasTextures for warm ivory / cream marble.
 */
export function createMarbleTextures({
  seed = 202,
  size = 512,
  baseRGB = [234, 224, 204],
  veinRGB = [174, 152, 120],
  darkVeinRGB = [118, 98, 76],
  roughnessMin = 0.08,
  roughnessMax = 0.24,
  maxAniso = 4,
} = {}) {
  const n2 = makeNoise2D(seed);
  const cColor = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cColor.width = cBump.width = cRough.width = size;
  cColor.height = cBump.height = cRough.height = size;

  const ctxC = cColor.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const ctxR = cRough.getContext('2d');

  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      const fbm1 = n2(u * 3.8, v * 3.8, 5);
      const fbm2 = n2(u * 9.5 + 4.1, v * 9.5 - 2.3, 4);
      const cloud = n2(u * 2.2 + 9.0, v * 2.2 + 1.0, 3);

      const veinSignal = Math.abs(Math.sin((u * 2.6 + v * 1.9 + fbm1 * 2.8) * Math.PI));
      const majorVein = Math.pow(Math.max(0, 1 - veinSignal), 7.5);
      const fineVeinSignal = Math.abs(Math.sin((u * 5.2 - v * 3.8 + fbm2 * 2.4) * Math.PI));
      const minorVein = Math.pow(Math.max(0, 1 - fineVeinSignal), 10.0) * 0.6;

      let r = baseRGB[0] * (0.94 + cloud * 0.1);
      let g = baseRGB[1] * (0.94 + cloud * 0.1);
      let b = baseRGB[2] * (0.93 + cloud * 0.1);

      const vSoft = Math.min(1, majorVein * 0.72 + minorVein * 0.55);
      r = r + (veinRGB[0] - r) * vSoft;
      g = g + (veinRGB[1] - g) * vSoft;
      b = b + (veinRGB[2] - b) * vSoft;

      const vHard = Math.pow(majorVein, 2.2) * 0.65;
      r = r + (darkVeinRGB[0] - r) * vHard;
      g = g + (darkVeinRGB[1] - g) * vHard;
      b = b + (darkVeinRGB[2] - b) * vHard;

      const idx = (y * size + x) * 4;
      imgC.data[idx] = Math.max(0, Math.min(255, r));
      imgC.data[idx + 1] = Math.max(0, Math.min(255, g));
      imgC.data[idx + 2] = Math.max(0, Math.min(255, b));
      imgC.data[idx + 3] = 255;

      const bumpVal = Math.max(0, Math.min(255, (0.72 - vSoft * 0.35 - vHard * 0.28 + fbm2 * 0.12) * 255));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bumpVal;
      imgB.data[idx + 3] = 255;

      const roughT = Math.max(0, Math.min(1, vSoft * 0.65 + vHard * 0.35 + (1 - cloud) * 0.15));
      const roughVal = Math.round((roughnessMin + (roughnessMax - roughnessMin) * roughT) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = roughVal;
      imgR.data[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: configureTexture(cColor, { isColor: true, maxAniso }),
    bumpMap: configureTexture(cBump, { isColor: false, maxAniso }),
    roughnessMap: configureTexture(cRough, { isColor: false, maxAniso }),
  };
}

/**
 * Generates plush felt / velvet texture for board underside and capture trays.
 */
export function createFeltTextures({ baseRGB = [22, 48, 36], seed = 303, size = 256, maxAniso = 4 } = {}) {
  const rand = mulberry32(seed);
  const cColor = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  cColor.width = cBump.width = size;
  cColor.height = cBump.height = size;

  const ctxC = cColor.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const jitter = (rand() - 0.5) * 26;
    const idx = i * 4;
    imgC.data[idx] = Math.max(0, Math.min(255, baseRGB[0] + jitter));
    imgC.data[idx + 1] = Math.max(0, Math.min(255, baseRGB[1] + jitter));
    imgC.data[idx + 2] = Math.max(0, Math.min(255, baseRGB[2] + jitter));
    imgC.data[idx + 3] = 255;

    const bv = Math.max(0, Math.min(255, 128 + jitter * 3.8));
    imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
    imgB.data[idx + 3] = 255;
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: configureTexture(cColor, { isColor: true, repeatX: 2, repeatY: 2, maxAniso }),
    bumpMap: configureTexture(cBump, { isColor: false, repeatX: 2, repeatY: 2, maxAniso }),
  };
}

/**
 * Generates dark studio table slate/leather surface texture.
 */
export function createTableTextures({ seed = 404, size = 512, maxAniso = 4 } = {}) {
  const n2 = makeNoise2D(seed);
  const cColor = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cColor.width = cRough.width = size;
  cColor.height = cRough.height = size;
  const ctxC = cColor.getContext('2d');
  const ctxR = cRough.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const f = n2(u * 10, v * 10, 4);
      const micro = n2(u * 42, v * 42, 2);
      const idx = (y * size + x) * 4;
      const shade = 20 + f * 15 + micro * 8;
      imgC.data[idx] = shade * 0.96;
      imgC.data[idx + 1] = shade * 0.94;
      imgC.data[idx + 2] = shade * 1.02;
      imgC.data[idx + 3] = 255;

      const rv = Math.round((0.56 + (1 - f) * 0.24 + micro * 0.08) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rv;
      imgR.data[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: configureTexture(cColor, { isColor: true, repeatX: 3, repeatY: 3, maxAniso }),
    roughnessMap: configureTexture(cRough, { isColor: false, repeatX: 3, repeatY: 3, maxAniso }),
  };
}

/**
 * Generates crisp brushed inlaid brass coordinate label texture for board borders.
 */
export function createCoordinateLabelTexture(label, { color = '#e7c67e', maxAniso = 4 } = {}) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Subtle brass halo
  ctx.font = '700 68px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  const grad = ctx.createLinearGradient(0, 28, 0, 100);
  grad.addColorStop(0, '#fff2c4');
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, '#9d7a36');
  ctx.fillStyle = grad;
  ctx.fillText(label, size / 2, size / 2 + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft radial glow sprite for floating dust motes & energy glows.
 */
export function createSoftGlowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 250, 232, 1)');
  g.addColorStop(0.28, 'rgba(255, 236, 194, 0.6)');
  g.addColorStop(0.65, 'rgba(255, 224, 168, 0.14)');
  g.addColorStop(1, 'rgba(255, 224, 168, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle contact shadow disc texture to ground chess pieces on every square.
 */
export function createContactShadowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  g.addColorStop(0.58, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates sleek obsidian micro-etched texture for 4D Cyber-Holo mode.
 */
export function createObsidianTextures({ size = 512, maxAniso = 4 } = {}) {
  const n2 = makeNoise2D(777);
  const cColor = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cColor.width = cRough.width = size;
  cColor.height = cRough.height = size;
  const ctxC = cColor.getContext('2d');
  const ctxR = cRough.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const f = n2(u * 12, v * 12, 3);
      const gridLine =
        Math.abs((u * 8) % 1 - 0.5) > 0.47 || Math.abs((v * 8) % 1 - 0.5) > 0.47 ? 1 : 0;
      const idx = (y * size + x) * 4;
      imgC.data[idx] = 10 + f * 12 + gridLine * 10;
      imgC.data[idx + 1] = 16 + f * 16 + gridLine * 30;
      imgC.data[idx + 2] = 28 + f * 24 + gridLine * 46;
      imgC.data[idx + 3] = 255;

      const rv = Math.round((0.12 + f * 0.14 - gridLine * 0.05) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = Math.max(14, rv);
      imgR.data[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: configureTexture(cColor, { isColor: true, maxAniso }),
    roughnessMap: configureTexture(cRough, { isColor: false, maxAniso }),
  };
}

/**
 * Generates the entire shared texture bundle once, tuned for RTX 3050 memory & 60 FPS.
 */
export function createStudioTexturePack(renderer) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);

  return {
    darkSquare: createWoodTextures({
      seed: 101,
      size: 512,
      baseRGB: [56, 33, 21],
      veinRGB: [22, 12, 7],
      highlightRGB: [88, 55, 32],
      roughnessMin: 0.2,
      roughnessMax: 0.44,
      maxAniso,
    }),
    lightSquare: createMarbleTextures({
      seed: 202,
      size: 512,
      baseRGB: [233, 222, 202],
      veinRGB: [176, 156, 126],
      darkVeinRGB: [122, 102, 79],
      roughnessMin: 0.08,
      roughnessMax: 0.22,
      maxAniso,
    }),
    frameWood: createWoodTextures({
      seed: 155,
      size: 512,
      baseRGB: [38, 22, 14],
      veinRGB: [15, 8, 5],
      highlightRGB: [72, 42, 24],
      roughnessMin: 0.22,
      roughnessMax: 0.4,
      maxAniso,
    }),
    ebonyPiece: createWoodTextures({
      seed: 515,
      size: 512,
      baseRGB: [34, 28, 25],
      veinRGB: [14, 11, 10],
      highlightRGB: [58, 46, 38],
      roughnessMin: 0.14,
      roughnessMax: 0.34,
      maxAniso,
    }),
    ivoryPiece: createMarbleTextures({
      seed: 616,
      size: 512,
      baseRGB: [240, 230, 208],
      veinRGB: [200, 184, 154],
      darkVeinRGB: [160, 140, 112],
      roughnessMin: 0.09,
      roughnessMax: 0.22,
      maxAniso,
    }),
    felt: createFeltTextures({ baseRGB: [18, 46, 34], seed: 303, maxAniso }),
    feltDark: createFeltTextures({ baseRGB: [20, 22, 28], seed: 353, maxAniso }),
    table: createTableTextures({ seed: 404, maxAniso }),
    obsidian: createObsidianTextures({ maxAniso }),
    dustGlow: createSoftGlowTexture(128),
    contactShadow: createContactShadowTexture(128),
    maxAniso,
  };
}
