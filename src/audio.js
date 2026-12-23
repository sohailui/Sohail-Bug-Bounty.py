/**
 * 8D Spatial Audio Engine (Web Audio API — 100% Procedural, Zero External Assets)
 * Uses HRTF PannerNode mapped to every chessboard square's real 3D world position
 * relative to the active camera listener. Headphones strongly recommended!
 */

const PIECE_WEIGHT = {
  p: 0.85,
  n: 1.05,
  b: 1.0,
  r: 1.18,
  q: 1.25,
  k: 1.32,
};

export class SpatialAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.roomGain = null;
    this.roomSource = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.72;
    this.unlocked = false;
  }

  /**
   * Unlocks Web Audio API safely on the very first user gesture.
   */
  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    // Gentle soft compressor so chords and captures stay crisp & distortion-free
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    this.masterGain.connect(compressor);
    compressor.connect(this.ctx.destination);

    // Pre-generate filtered noise buffer for wood knocks & ambient room tone
    this.noiseBuffer = this._createNoiseBuffer(2.0);
    this._startAmbientRoomTone();

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this.unlocked = true;
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly warm pinkish/brown character
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.6;
    }
    return buffer;
  }

  _startAmbientRoomTone() {
    if (!this.ctx || !this.noiseBuffer || this.roomSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    filter.Q.value = 0.7;

    this.roomGain = this.ctx.createGain();
    this.roomGain.gain.value = 0.045;

    src.connect(filter);
    filter.connect(this.roomGain);
    this.roomGain.connect(this.masterGain);
    src.start();
    this.roomSource = src;
  }

  /**
   * Synchronizes the Web Audio listener with the active Three.js camera so
   * left/right/depth spatialization remains physically exact even after flipping or orbiting.
   */
  syncListenerToCamera(camera) {
    if (!this.ctx || !camera) return;
    const l = this.ctx.listener;
    const p = camera.position;

    // Extract camera forward & up vectors in world space
    const fwdX = -camera.matrixWorld.elements[8];
    const fwdY = -camera.matrixWorld.elements[9];
    const fwdZ = -camera.matrixWorld.elements[10];
    const upX = camera.matrixWorld.elements[4];
    const upY = camera.matrixWorld.elements[5];
    const upZ = camera.matrixWorld.elements[6];

    const now = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(p.x, now);
      l.positionY.setValueAtTime(p.y, now);
      l.positionZ.setValueAtTime(p.z, now);
      l.forwardX.setValueAtTime(fwdX, now);
      l.forwardY.setValueAtTime(fwdY, now);
      l.forwardZ.setValueAtTime(fwdZ, now);
      l.upX.setValueAtTime(upX, now);
      l.upY.setValueAtTime(upY, now);
      l.upZ.setValueAtTime(upZ, now);
    } else if (l.setPosition && l.setOrientation) {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(fwdX, fwdY, fwdZ, upX, upY, upZ);
    }
  }

  /**
   * Creates an HRTF PannerNode positioned at the board square's exact world (x, y, z).
   */
  _createPanner(worldPos = { x: 0, y: 0.4, z: 0 }) {
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 5.5;
    panner.maxDistance = 36;
    panner.rolloffFactor = 1.15;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 1;

    const x = worldPos.x ?? 0;
    const y = worldPos.y ?? 0.4;
    const z = worldPos.z ?? 0;
    const now = this.ctx.currentTime;

    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, now);
      panner.positionY.setValueAtTime(y, now);
      panner.positionZ.setValueAtTime(z, now);
    } else if (panner.setPosition) {
      panner.setPosition(x, y, z);
    }

    panner.connect(this.masterGain);
    return panner;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, now, 0.025);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.volume, now, 0.025);
  }

  /**
   * Subtle tactile pickup click when lifting/selecting a piece.
   */
  playPickup(worldPos, pieceType = 'p') {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const panner = this._createPanner(worldPos);
    const weight = PIECE_WEIGHT[pieceType] || 1;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640 / weight, now);
    osc.frequency.exponentialRampToValueAtTime(220 / weight, now + 0.045);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /**
   * Heavy weighted wood/marble placement thud scaled by piece mass & square position.
   */
  playPlace(worldPos, pieceType = 'p', delay = 0, gainScale = 1.0) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const panner = this._createPanner(worldPos);
    const weight = PIECE_WEIGHT[pieceType] || 1;

    // 1. Hollow hardwood board cavity resonance
    const body = this.ctx.createOscillator();
    body.type = 'sine';
    const baseFreq = 165 / Math.pow(weight, 0.55);
    body.frequency.setValueAtTime(baseFreq * 1.48, now);
    body.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + 0.09);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.46 * gainScale, now + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    body.connect(bodyGain);
    bodyGain.connect(panner);
    body.start(now);
    body.stop(now + 0.145);

    // 2. Marble/wood surface transient knock
    const click = this.ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980 / Math.pow(weight, 0.35), now);
    bp.Q.value = 3.2;

    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.001, now);
    cGain.gain.linearRampToValueAtTime(0.32 * gainScale, now + 0.002);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    click.connect(bp);
    bp.connect(cGain);
    cGain.connect(panner);
    click.start(now, Math.random() * 0.8, 0.08);

    // 3. Subtle felt cushion ping
    const ping = this.ctx.createOscillator();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(420 / weight, now);
    ping.frequency.exponentialRampToValueAtTime(160 / weight, now + 0.04);
    const pGain = this.ctx.createGain();
    pGain.gain.setValueAtTime(0.001, now);
    pGain.gain.linearRampToValueAtTime(0.11 * gainScale, now + 0.003);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    ping.connect(pGain);
    pGain.connect(panner);
    ping.start(now);
    ping.stop(now + 0.06);
  }

  /**
   * Crisp two-stage capture clack + heavy board impact.
   */
  playCapture(worldPos, pieceType = 'p', capturedType = 'p') {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const panner = this._createPanner(worldPos);
    const weight = PIECE_WEIGHT[capturedType] || 1;

    // Clack transient of pieces colliding
    const clack = this.ctx.createOscillator();
    clack.type = 'triangle';
    clack.frequency.setValueAtTime(1550 / Math.pow(weight, 0.25), now);
    clack.frequency.exponentialRampToValueAtTime(520, now + 0.032);
    const clackGain = this.ctx.createGain();
    clackGain.gain.setValueAtTime(0.001, now);
    clackGain.gain.linearRampToValueAtTime(0.28, now + 0.002);
    clackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    clack.connect(clackGain);
    clackGain.connect(panner);
    clack.start(now);
    clack.stop(now + 0.055);

    // Sharp wooden crack burst
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1850;
    hp.Q.value = 2.4;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.38, now + 0.0015);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    nSrc.connect(hp);
    hp.connect(nGain);
    nGain.connect(panner);
    nSrc.start(now, Math.random() * 0.6, 0.09);

    // Heavy follow-up placement thud
    this.playPlace(worldPos, pieceType, 0.045, 1.18);
  }

  /**
   * Staggered double wooden thud for castling (King then Rook).
   */
  playCastle(kingPos, rookPos) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    this.playPlace(kingPos, 'k', 0, 1.0);
    this.playPlace(rookPos, 'r', 0.14, 0.92);
  }

  /**
   * Soft luminous harmonic chime localized on the checked King's square.
   */
  playCheck(kingPos) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + 0.06;
    const panner = this._createPanner(kingPos);

    const freqs = [523.25, 622.25, 932.33]; // C5 - Eb5 - Bb5 tense luxury bell
    freqs.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.15 : 0.07, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.85 + i * 0.18);

      osc.connect(g);
      g.connect(panner);
      osc.start(now);
      osc.stop(now + 1.15);
    });
  }

  /**
   * Dramatic spatialized checkmate chord centered on the defeated King.
   */
  playCheckmate(kingPos) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + 0.05;
    const panner = this._createPanner(kingPos);

    // Rich dark D minor / open-fifth brassy resonance
    const chord = [73.42, 110.0, 146.83, 220.0, 293.66, 349.23, 440.0];
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(1600, now + 0.18);
    lp.frequency.exponentialRampToValueAtTime(340, now + 2.6);
    lp.connect(panner);

    chord.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.value = (i - 3) * 3.5;

      const g = this.ctx.createGain();
      const peak = i < 2 ? 0.075 : 0.06;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 2.8);

      osc.connect(g);
      g.connect(lp);
      osc.start(now);
      osc.stop(now + 2.95);
    });
  }

  /**
   * Gentle neutral resolve chord for draws / stalemate.
   */
  playDraw() {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const panner = this._createPanner({ x: 0, y: 1.0, z: 0 });
    [220, 329.63, 440].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.09, now + i * 0.06 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(g);
      g.connect(panner);
      osc.start(now + i * 0.06);
      osc.stop(now + 1.6);
    });
  }

  /**
   * Subtle crystalline shimmer for UI mode switches or timeline scrubbing.
   */
  playUIStep(pitchOffset = 0) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360 + pitchOffset * 18, now);
    osc.frequency.exponentialRampToValueAtTime(240 + pitchOffset * 12, now + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }
}
