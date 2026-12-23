import './styles.css';
import { ChessScene, squareToWorld } from './scene.js';
import { SpatialAudioEngine } from './audio.js';
import { ChessGameController } from './game.js';
import { ChessUI } from './ui.js';
import { DEFAULT_PLAYER_STYLES } from './players.js';
import { resolveQualityPreset, saveQualityPreference } from './quality.js';

/**
 * Sohail Bug Bounty.py — Royal 3D/4D Chess Studio
 * Strictly Human vs. Human (NO AI, NO bots, NO engine).
 */

const SETTINGS_STORAGE_KEY = 'chess-8d-settings-v1';
const PLAYER_STYLES_STORAGE_KEY = 'chess-8d-player-styles';

const DEFAULT_SETTINGS = {
  mode: 'classic',
  hints: true,
  players: false,
  autoFlip: true,
  trail: true,
  audio: true,
  volume: 0.72,
  dust: true,
  coords: true,
  quality: 'auto',
};

const PIECE_TIPS = {
  p: 'Pawn: forward 1 square (2 on first move), captures diagonally',
  r: 'Rook: moves in straight lines (horizontal or vertical)',
  n: 'Knight: moves in an L-shape and can jump over pieces',
  b: 'Bishop: moves diagonally across any number of squares',
  q: 'Queen: moves in straight lines or diagonals',
  k: 'King: 1 square in any direction (or castle with an unmoved Rook)',
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage restrictions
  }
}

function loadPlayerStyles() {
  try {
    const raw = localStorage.getItem(PLAYER_STYLES_STORAGE_KEY);
    if (!raw) {
      return {
        w: { ...DEFAULT_PLAYER_STYLES.w },
        b: { ...DEFAULT_PLAYER_STYLES.b },
      };
    }
    const parsed = JSON.parse(raw);
    return {
      w: { ...DEFAULT_PLAYER_STYLES.w, ...(parsed.w || {}) },
      b: { ...DEFAULT_PLAYER_STYLES.b, ...(parsed.b || {}) },
    };
  } catch {
    return {
      w: { ...DEFAULT_PLAYER_STYLES.w },
      b: { ...DEFAULT_PLAYER_STYLES.b },
    };
  }
}

function savePlayerStyles(styles) {
  try {
    localStorage.setItem(PLAYER_STYLES_STORAGE_KEY, JSON.stringify(styles));
  } catch {
    // Ignore storage restrictions
  }
}

const container = document.getElementById('canvas-container');
const scene = new ChessScene(container);
const audio = new SpatialAudioEngine();
const game = new ChessGameController();

let settings = loadSettings();
let playerStyles = loadPlayerStyles();
let selectedSquare = null;
let selectedLegalMoves = [];
let viewingPly = null;
let pointerDownPos = { x: 0, y: 0 };
let isAnimatingMove = false;
const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

function applyAllSettingsToSystems() {
  const preset = resolveQualityPreset(settings.quality, scene.renderer);
  saveQualityPreference(settings.quality);
  scene.applyQualityPreset(preset);
  scene.setVisualMode(settings.mode);
  scene.setPlayersEnabled(settings.players);
  scene.setEchoTrailEnabled(settings.trail);
  scene.setDustEnabled(settings.dust);
  scene.setCoordsEnabled(settings.coords);

  audio.setVolume(settings.volume);
  audio.setMuted(!settings.audio);

  ui.syncAllSettings(settings, preset.label);
  refreshSelectionVisuals();
}

function refreshSelectionVisuals() {
  if (!selectedSquare) {
    scene.setSelectedSquare(null, [], settings.hints);
    ui.setPieceTip(null);
    return;
  }
  scene.setSelectedSquare(selectedSquare, selectedLegalMoves, settings.hints);
  if (settings.hints && settings.coords) {
    const piece = game.getPieceAt(selectedSquare);
    ui.setPieceTip(piece ? PIECE_TIPS[piece.type] : null);
  } else {
    ui.setPieceTip(null);
  }
}

function clearSelection() {
  selectedSquare = null;
  selectedLegalMoves = [];
  scene.setSelectedSquare(null, [], settings.hints);
  ui.setPieceTip(null);
}

function syncBoardToCurrentView() {
  const livePly = game.timeline.length - 1;
  const effectivePly = viewingPly === null ? livePly : viewingPly;
  const snap = game.getSnapshot(effectivePly);
  scene.syncFromSnapshot(snap, game.getBoardMatrix(snap.fen));
  ui.syncHUD(game, viewingPly, livePly);
}

const ui = new ChessUI({
  onStartMatch: ({ whiteName, blackName, timeControlKey }) => {
    audio.unlock();
    viewingPly = null;
    isAnimatingMove = false;
    clearSelection();

    playerStyles.w.name = (whiteName || 'White').trim().slice(0, 20) || 'White';
    playerStyles.b.name = (blackName || 'Black').trim().slice(0, 20) || 'Black';
    savePlayerStyles(playerStyles);
    scene.playersSystem?.setAllStyles(playerStyles);
    scene.playersSystem?.setMood('w', 'idle', 0);
    scene.playersSystem?.setMood('b', 'idle', 0);

    game.startNewMatch({
      whiteName: playerStyles.w.name,
      blackName: playerStyles.b.name,
      timeControlKey,
    });
    syncBoardToCurrentView();
    scene.orbitCameraToSide('w', 0.75);
    ui.hideLobby();
    ui.hideResult();
    ui.toast(`Match started: ${game.playerNames.w} vs. ${game.playerNames.b}`);
    audio.playUIStep(2);
  },

  onModeChange: (mode) => {
    audio.unlock();
    settings.mode = mode === 'holo' ? 'holo' : 'classic';
    saveSettings(settings);
    scene.setVisualMode(settings.mode);
    audio.playUIStep(settings.mode === 'holo' ? 5 : -2);
    ui.toast(settings.mode === 'holo' ? '4D Holo Mode Active' : 'Classic Luxury Active');
  },

  onSettingToggle: (key, value) => {
    audio.unlock();
    settings[key] = Boolean(value);
    saveSettings(settings);

    if (key === 'hints') {
      if (!settings.hints) scene.setHoveredSquare(null);
      refreshSelectionVisuals();
      ui.toast(settings.hints ? 'Move Hints: ON' : 'Move Hints: OFF');
    } else if (key === 'players') {
      scene.setPlayersEnabled(settings.players);
      ui.toast(settings.players ? 'Seated Characters: ON' : 'Seated Characters: OFF');
    } else if (key === 'autoFlip') {
      ui.toast(settings.autoFlip ? 'Auto-Flip Camera: ON' : 'Auto-Flip Camera: OFF');
    } else if (key === 'trail') {
      scene.setEchoTrailEnabled(settings.trail);
      ui.toast(settings.trail ? '4D Move Echo: ON' : '4D Move Echo: OFF');
    } else if (key === 'audio') {
      audio.setMuted(!settings.audio);
      ui.toast(settings.audio ? '8D Spatial Audio: ON' : '8D Spatial Audio: OFF');
    } else if (key === 'dust') {
      scene.setDustEnabled(settings.dust);
      ui.toast(settings.dust ? 'Atmosphere Dust FX: ON' : 'Atmosphere Dust FX: OFF');
    } else if (key === 'coords') {
      scene.setCoordsEnabled(settings.coords);
      refreshSelectionVisuals();
      ui.toast(settings.coords ? 'Coordinates & Tips: ON' : 'Coordinates & Tips: OFF');
    }

    audio.playUIStep(value ? 2 : -2);
  },

  onVolumeChange: (val) => {
    audio.unlock();
    settings.volume = Math.max(0, Math.min(1, val));
    if (settings.volume > 0 && !settings.audio) {
      settings.audio = true;
      audio.setMuted(false);
      ui.el.setAudio.checked = true;
    }
    saveSettings(settings);
    audio.setVolume(settings.volume);
  },

  onQualityChange: (pref) => {
    audio.unlock();
    settings.quality = pref;
    saveSettings(settings);
    saveQualityPreference(pref);
    const preset = resolveQualityPreset(pref, scene.renderer);
    scene.applyQualityPreset(preset);
    ui.syncQualityUI(pref, preset.label);
    audio.playUIStep(1);
    ui.toast(`Graphics: ${pref === 'auto' ? `Auto (${preset.label})` : preset.label}`);
  },

  onPlayerStyleChange: (side, patch) => {
    playerStyles[side] = { ...playerStyles[side], ...patch };
    savePlayerStyles(playerStyles);
    scene.playersSystem?.updatePlayerStyle(side, patch);
    if (patch.name !== undefined) {
      const cleanName = patch.name.trim().slice(0, 20) || (side === 'w' ? 'White' : 'Black');
      game.playerNames[side] = cleanName;
      ui.syncHUD(game, viewingPly, game.timeline.length - 1);
    }
  },

  onResetDefaults: () => {
    audio.unlock();
    settings = { ...DEFAULT_SETTINGS };
    playerStyles = {
      w: { ...DEFAULT_PLAYER_STYLES.w },
      b: { ...DEFAULT_PLAYER_STYLES.b },
    };
    saveSettings(settings);
    savePlayerStyles(playerStyles);
    scene.playersSystem?.setAllStyles(playerStyles);
    game.playerNames = { w: playerStyles.w.name, b: playerStyles.b.name };
    ui.setPlayerStyles(playerStyles);
    applyAllSettingsToSystems();
    ui.syncHUD(game, viewingPly, game.timeline.length - 1);
    audio.playUIStep(0);
    ui.toast('Settings reset to defaults');
  },

  onFlip: () => {
    audio.unlock();
    scene.flipCamera();
    audio.playUIStep(1);
  },

  onUndo: () => {
    audio.unlock();
    if (viewingPly !== null) {
      ui.toast('Return to Live Match before undoing.');
      return;
    }
    const res = game.undoLastMove();
    if (!res) return;
    isAnimatingMove = false;
    clearSelection();
    syncBoardToCurrentView();
    if (settings.autoFlip) {
      scene.orbitCameraToSide(game.getTurn(), 0.65);
    }
    audio.playUIStep(-3);
    ui.toast(`Undid ${res.undone.san}`);
  },

  onTimelineScrub: (ply) => {
    audio.unlock();
    const livePly = game.timeline.length - 1;
    clearSelection();
    viewingPly = ply === null || ply >= livePly ? null : Math.max(0, ply);
    syncBoardToCurrentView();
    audio.playUIStep(viewingPly === null ? 3 : (viewingPly % 7) - 3);
  },

  onTimelineStep: (delta) => {
    const livePly = game.timeline.length - 1;
    const current = viewingPly === null ? livePly : viewingPly;
    const next = Math.max(0, Math.min(livePly, current + delta));
    clearSelection();
    viewingPly = next >= livePly ? null : next;
    syncBoardToCurrentView();
    audio.playUIStep(delta > 0 ? 2 : -2);
  },

  onOfferDraw: () => {
    audio.unlock();
    if (!game.started || game.result) return;
    const active = game.getTurn();
    const opp = active === 'w' ? 'b' : 'w';
    ui.showDrawOffer(game.playerNames[active], game.playerNames[opp]);
  },

  onDrawResponse: (accepted) => {
    if (!accepted) {
      ui.toast('Draw declined — play continues.');
      return;
    }
    game.agreeDraw();
    clearSelection();
    syncBoardToCurrentView();
    audio.playDraw();
    ui.showResult(game);
  },

  onRequestResign: () => {
    audio.unlock();
    if (!game.started || game.result) return;
    ui.showResignConfirm(game.getActivePlayerName());
  },

  onConfirmResign: () => {
    game.resign(game.getTurn());
    clearSelection();
    syncBoardToCurrentView();
    if (game.result?.winner) {
      const loser = game.result.winner === 'w' ? 'b' : 'w';
      scene.playersSystem?.setMood(game.result.winner, 'win', 999);
      scene.playersSystem?.setMood(loser, 'lose', 999);
    }
    audio.playCheckmate({ x: 0, y: 0.6, z: 0 });
    ui.showResult(game);
  },

  onRematch: () => {
    audio.unlock();
    viewingPly = null;
    isAnimatingMove = false;
    clearSelection();
    scene.playersSystem?.setMood('w', 'idle', 0);
    scene.playersSystem?.setMood('b', 'idle', 0);
    game.startNewMatch({
      whiteName: game.playerNames.w,
      blackName: game.playerNames.b,
      timeControlKey: game.timeControlKey,
    });
    syncBoardToCurrentView();
    scene.orbitCameraToSide('w', 0.75);
    audio.playUIStep(4);
    ui.toast('Rematch started — White to move!');
  },
});

// Hydrate initial saved settings & player styles behind the Lobby
scene.playersSystem?.setAllStyles(playerStyles);
game.playerNames = { w: playerStyles.w.name, b: playerStyles.b.name };
ui.setPlayerStyles(playerStyles);
applyAllSettingsToSystems();
syncBoardToCurrentView();

// ---------- POINTER & TOUCH INTERACTION (Tap-vs-Drag + Multi-Touch Guard) ----------
const canvas = scene.renderer.domElement;
const activePointers = new Set();
let trackedPointerId = null;
let hadMultiTouch = false;

window.addEventListener('touchstart', () => audio.unlock(), { passive: true, once: true });

canvas.addEventListener('pointermove', (e) => {
  if (isCoarsePointer || e.pointerType === 'touch') {
    scene.setHoveredSquare(null);
    return;
  }

  if (!game.started || viewingPly !== null || game.result) {
    scene.setHoveredSquare(null);
    ui.setSquareReadout(null, null);
    canvas.style.cursor = 'grab';
    return;
  }

  const sq = scene.pickSquare(e.clientX, e.clientY);
  const piece = sq ? game.getPieceAt(sq) : null;
  ui.setSquareReadout(settings.coords ? sq : null, piece);

  if (settings.hints) {
    scene.setHoveredSquare(sq);
  } else {
    scene.setHoveredSquare(null);
  }

  const isTarget = settings.hints && selectedLegalMoves.some((m) => m.to === sq);
  const isOwnPiece = piece && piece.color === game.getTurn();
  canvas.style.cursor = isTarget || isOwnPiece ? 'pointer' : 'grab';
});

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  activePointers.add(e.pointerId);
  if (activePointers.size > 1) {
    hadMultiTouch = true;
    return;
  }
  hadMultiTouch = false;
  trackedPointerId = e.pointerId;
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointercancel', (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) {
    trackedPointerId = null;
    hadMultiTouch = false;
  }
});

canvas.addEventListener('pointerup', async (e) => {
  activePointers.delete(e.pointerId);
  const wasMulti = hadMultiTouch;
  const isTracked = e.pointerId === trackedPointerId;
  if (activePointers.size === 0) {
    trackedPointerId = null;
    hadMultiTouch = false;
  }

  if (wasMulti || !isTracked) return;
  const dragDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dragDist >= 10) return;

  if (!game.started || game.result) return;
  if (viewingPly !== null) {
    ui.toast('In 4D Replay mode — click "Return to Live" to move.');
    return;
  }

  const clickedSq = scene.pickSquare(e.clientX, e.clientY);
  if (!clickedSq) {
    clearSelection();
    return;
  }

  const activeTurn = game.getTurn();
  const clickedPiece = game.getPieceAt(clickedSq);

  if (selectedSquare && selectedLegalMoves.some((m) => m.to === clickedSq)) {
    const from = selectedSquare;
    const to = clickedSq;
    let promotion;

    if (game.isPromotionMove(from, to)) {
      promotion = await ui.askPromotion(activeTurn);
      if (!promotion) return;
    }

    const moveRes = game.makeMove({ from, to, promotion });
    if (!moveRes) return;

    if (isAnimatingMove) {
      scene.flushPendingAnimations();
      isAnimatingMove = false;
    }

    clearSelection();
    isAnimatingMove = true;
    const { move, inCheck, checkedKingSquare, result } = moveRes;
    const toPos = squareToWorld(move.to);
    const isCastle = move.flags.includes('k') || move.flags.includes('q');
    const isCapture = Boolean(move.captured);

    scene.animateMove(move, {
      onImpact: () => {
        if (isCastle) {
          const rank = move.color === 'w' ? '1' : '8';
          const rookTo = move.flags.includes('k') ? `f${rank}` : `d${rank}`;
          audio.playCastle(toPos, squareToWorld(rookTo));
        } else if (isCapture) {
          audio.playCapture(toPos, move.promotion || move.piece, move.captured);
        } else {
          audio.playPlace(toPos, move.promotion || move.piece);
        }

        if (result?.outcome === 'checkmate') {
          scene.triggerShake(0.24);
          const loser = result.winner === 'w' ? 'b' : 'w';
          scene.playersSystem?.setMood(result.winner, 'win', 999);
          scene.playersSystem?.setMood(loser, 'lose', 999);
          audio.playCheckmate(checkedKingSquare ? squareToWorld(checkedKingSquare) : toPos);
        } else if (inCheck) {
          scene.playersSystem?.setMood(game.getTurn(), 'check', 3.0);
          scene.playersSystem?.setMood(move.color, 'capture', 1.8);
          audio.playCheck(checkedKingSquare ? squareToWorld(checkedKingSquare) : toPos);
        } else if (isCapture) {
          scene.playersSystem?.setMood(move.color, 'capture', 1.8);
          scene.playersSystem?.setMood(game.getTurn(), 'check', 0.9);
        } else if (result?.outcome === 'draw') {
          scene.playersSystem?.setMood('w', 'idle', 0);
          scene.playersSystem?.setMood('b', 'idle', 0);
          audio.playDraw();
        }
      },
      onDone: () => {
        isAnimatingMove = false;
        scene.setCheckSquare(checkedKingSquare);
        ui.syncHUD(game, viewingPly, game.timeline.length - 1);
        if (result) {
          ui.showResult(game);
        } else if (settings.autoFlip) {
          scene.orbitCameraToSide(game.getTurn(), 0.85);
        }
      },
    });

    ui.syncHUD(game, viewingPly, game.timeline.length - 1);
    return;
  }

  if (clickedPiece && clickedPiece.color === activeTurn) {
    if (selectedSquare === clickedSq) {
      clearSelection();
      return;
    }
    selectedSquare = clickedSq;
    selectedLegalMoves = game.getLegalMovesFrom(clickedSq);
    refreshSelectionVisuals();
    audio.playPickup(squareToWorld(clickedSq), clickedPiece.type);
  } else {
    const hadSelection = Boolean(selectedSquare);
    clearSelection();
    if (hadSelection && !settings.hints) {
      audio.playUIStep(-4);
    }
  }
});

// ---------- KEYBOARD SHORTCUTS (Synced Live with Settings Panel) ----------
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();

  if (k === 'escape') {
    if (ui.isSettingsOpen()) {
      ui.setSettingsOpen(false);
    } else if (!ui.el.drawer.classList.contains('hidden')) {
      ui.setHistoryOpen(false);
    } else {
      clearSelection();
    }
  } else if (k === 'f') {
    audio.unlock();
    scene.flipCamera();
    audio.playUIStep(1);
  } else if (k === 'r') {
    audio.unlock();
    scene.orbitCameraToSide(game.getTurn(), 0.72);
    audio.playUIStep(1);
    ui.toast('Camera reset to active player');
  } else if (k === 'h') {
    settings.hints = !settings.hints;
    saveSettings(settings);
    ui.el.setHints.checked = settings.hints;
    if (!settings.hints) scene.setHoveredSquare(null);
    refreshSelectionVisuals();
    audio.unlock();
    audio.playUIStep(settings.hints ? 2 : -2);
    ui.toast(settings.hints ? 'Move Hints: ON' : 'Move Hints: OFF');
  } else if (k === 'p') {
    settings.players = !settings.players;
    saveSettings(settings);
    ui.el.setPlayers.checked = settings.players;
    scene.setPlayersEnabled(settings.players);
    audio.unlock();
    audio.playUIStep(settings.players ? 3 : -3);
    ui.toast(settings.players ? 'Seated Characters: ON' : 'Seated Characters: OFF');
  } else if (k === 'm') {
    settings.audio = !settings.audio;
    saveSettings(settings);
    ui.el.setAudio.checked = settings.audio;
    audio.unlock();
    audio.setMuted(!settings.audio);
    ui.toast(settings.audio ? '8D Spatial Audio: ON' : '8D Spatial Audio: OFF');
  } else if (k === 'v') {
    const next = settings.mode === 'classic' ? 'holo' : 'classic';
    settings.mode = next;
    saveSettings(settings);
    ui._syncModeButtons(next);
    scene.setVisualMode(next);
    audio.unlock();
    audio.playUIStep(next === 'holo' ? 5 : -2);
  } else if (k === 't' && game.started) {
    ui.toggleHistoryDrawer();
  } else if (k === 'z' && game.started && viewingPly === null) {
    ui.handlers.onUndo?.();
  } else if (k === 'arrowleft' && game.started && game.timeline.length > 1) {
    ui.handlers.onTimelineStep?.(-1);
  } else if (k === 'arrowright' && game.started && game.timeline.length > 1) {
    ui.handlers.onTimelineStep?.(1);
  }
});

// ---------- MAIN ADAPTIVE RENDER LOOP ----------
let lastTime = performance.now();
let clockUiAccum = 0;

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) lastTime = performance.now();
});

function animate(now) {
  requestAnimationFrame(animate);
  if (document.hidden) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  if (game.started && game.clockRunning && !game.result) {
    const flaggedWinner = game.tickClock(dt * 1000);
    clockUiAccum += dt;
    if (clockUiAccum >= 0.1) {
      clockUiAccum = 0;
      ui.updateClocks(game);
    }
    if (flaggedWinner) {
      clearSelection();
      syncBoardToCurrentView();
      audio.playCheckmate({ x: 0, y: 0.6, z: 0 });
      ui.showResult(game);
    }
  }

  scene.update(dt);
  audio.syncListenerToCamera(scene.camera);
  scene.render();
}

requestAnimationFrame(animate);

window.__CHESS_STUDIO__ = { scene, game, audio };
