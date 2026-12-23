/**
 * Adaptive Graphics Quality Manager
 * -----------------------------------------------------------------------------
 * Auto-detects device tier (laptop GPU vs mobile phone vs low-tier device)
 * while preserving full crisp quality on desktop / RTX 3050 laptops.
 */

export const QUALITY_STORAGE_KEY = 'chess-8d-quality-mode';

export const QUALITY_PRESETS = {
  high: {
    key: 'high',
    label: 'High',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowSoft: true,
    dustCount: 160,
    pocketWidth: 1024,
    pocketHeight: 512,
    maxAniso: 8,
    lowFxUI: false,
  },
  smooth: {
    key: 'smooth',
    label: 'Smooth',
    pixelRatioCap: 1.35,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowSoft: false,
    dustCount: 32,
    pocketWidth: 512,
    pocketHeight: 256,
    maxAniso: 3,
    lowFxUI: true,
  },
  battery: {
    key: 'battery',
    label: 'Battery Saver',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowSoft: false,
    dustCount: 0,
    pocketWidth: 512,
    pocketHeight: 256,
    maxAniso: 1,
    lowFxUI: true,
  },
};

export function loadQualityPreference() {
  try {
    const val = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (val === 'auto' || val === 'high' || val === 'smooth' || val === 'battery') {
      return val;
    }
  } catch {
    // Ignore storage restrictions
  }
  return 'auto';
}

export function saveQualityPreference(pref) {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, pref);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Inspects pointer type, viewport, memory, CPU cores, and WebGL renderer string
 * to choose the best initial graphics tier when quality preference is 'auto'.
 */
export function detectAutoQualityTier(renderer = null) {
  const isCoarse =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(pointer: coarse)')?.matches;
  const minDim =
    typeof window !== 'undefined'
      ? Math.min(window.innerWidth, window.innerHeight)
      : 1080;
  const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory || 8 : 8;
  const cores =
    typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8;

  let gpuString = '';
  if (renderer?.getContext) {
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        gpuString = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch {
      // Ignore extension errors
    }
  }

  const lowGpu = /swiftshader|llvmpipe|software|mali-4|adreno 3|adreno 4|powervr sgx/i.test(
    gpuString
  );
  const strongDesktopGpu = /nvidia|rtx|gtx|radeon rx|apple m\d/i.test(gpuString);

  if (lowGpu || (isCoarse && (mem <= 3 || cores <= 4))) {
    return 'battery';
  }
  if (isCoarse || minDim <= 720) {
    return 'smooth';
  }
  if (strongDesktopGpu || (!isCoarse && minDim >= 720 && mem >= 4)) {
    return 'high';
  }
  return 'smooth';
}

export function resolveQualityPreset(pref, renderer = null) {
  const tierKey =
    pref && pref !== 'auto' && QUALITY_PRESETS[pref]
      ? pref
      : detectAutoQualityTier(renderer);
  return {
    pref: pref || 'auto',
    tierKey,
    ...QUALITY_PRESETS[tierKey],
  };
}
