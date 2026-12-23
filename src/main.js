import './styles.css';
import { ChessScene, squareToWorld } from './scene.js';
import { SpatialAudioEngine } from './audio.js';
import { ChessGameController } from './game.js';
import { ChessUI } from './ui.js';
import { DEFAULT_PLAYER_STYLES } from './players.js';
import { resolveQualityPreset, saveQualityPreference } from './quality.js';
import {
  OnlineMatchManager,
  buildInviteUrl,
  normalizeRoomCode,
  sanitizeName,
  sanitizeStylePayload,
} from './online.js';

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
let onlineTimeControlKey = 'unlimited';
let currentInviteUrl = '';
const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

function isOnlineMode() {
  return online.isActive() && online.myColor !== null;
}

function updateOnlineHUD() {
  const active = isOnlineMode();
  ui.syncOnlineHUD({
    active,
    status: online.status,
    roomCode: online.roomCode,
    myColor: online.myColor,
    isMyTurn: active && online.myColor === game.getTurn() && !game.result,
  });
}

function sendHostStateSync() {
  if (!isOnlineMode() || online.role !== 'host') return;
  online.send({
    type: 'state_sync',
    ...game.exportSyncState(),
    styles: { w: playerStyles.w, b: playerStyles.b },
  });
}

function applyOpponentStyle(side, rawStyle) {
  const fallback = DEFAULT_PLAYER_STYLES[side];
  const safe = sanitizeStylePayload(rawStyle, fallback);
  playerStyles[side] = safe;
  game.playerNames[side] = safe.name;
  scene.playersSystem?.updatePlayerStyle(side, safe);
  ui.setPlayerStyles(playerStyles);
  ui.syncHUD(game, viewingPly, game.timeline.length - 1);
}

function runAnimatedMoveSequence(moveRes, { isRemote = false } = {}) {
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
      updateOnlineHUD();
      if (result) {
        ui.showResult(game);
      } else if (settings.autoFlip && !isOnlineMode() && !isRemote) {
        scene.orbitCameraToSide(game.getTurn(), 0.85);
      }
    },
  });

  ui.syncHUD(game, viewingPly, game.timeline.length - 1);
  updateOnlineHUD();
}

function startOnlineMatchFresh({ hostColor = 'w' } = {}) {
  viewingPly = null;
  isAnimatingMove = false;
  clearSelection();
  ui.setReplayBannerMessage('4D Timeline Inspection');
  scene.playersSystem?.setMood('w', 'idle', 0);
  scene.playersSystem?.setMood('b', 'idle', 0);

  if (online.role === 'host') {
    online.setMyColor(hostColor);
    game.startNewMatch({
      whiteName: playerStyles.w.name,
      blackName: playerStyles.b.name,
      timeControlKey: onlineTimeControlKey,
    });
  } else {
    game.startNewMatch({
      whiteName: playerStyles.w.name,
      blackName: playerStyles.b.name,
      timeControlKey: onlineTimeControlKey,
    });
  }
  syncBoardToCurrentView();
  scene.orbitCameraToSide(online.myColor || 'w', 0.75);
  ui.hideLobby();
  ui.hideResult();
  updateOnlineHUD();
}

const online = new OnlineMatchManager({
  onRoomReady: (code, url) => {
    currentInviteUrl = url;
    ui.showHostRoom(code, url);
  },

  onStatusChange: (status, detail) => {
    updateOnlineHUD();
    if (online.role === 'guest' && status === 'connecting') {
      ui.setGuestStatus(detail || 'Connecting...', true);
    } else if (status === 'reconnecting') {
      ui.toast('Reconnecting to opponent...');
    }
  },

  onError: (message) => {
    ui.showOnlineError(message);
    ui.toast(message);
  },

  onConnected: ({ role, myColor }) => {
    audio.unlock();
    if (role === 'host') {
      // Host owns match initialization & sends hello + state_sync
      startOnlineMatchFresh({ hostColor: myColor });
      online.send({
        type: 'hello',
        side: myColor,
        style: playerStyles[myColor],
        timeControlKey: onlineTimeControlKey,
      });
      sendHostStateSync();
      ui.toast('Opponent joined! Match started.');
    } else {
      // Guest sends hello & requests authoritative state_sync from host
      ui.setGuestStatus('Connected! Syncing board...', true);
      online.send({
        type: 'hello',
        side: myColor,
        style: playerStyles[myColor],
      });
      online.send({ type: 'sync_request' });
    }
    audio.playUIStep(4);
  },

  onPeerDisconnected: () => {
    updateOnlineHUD();
    ui.toast('Opponent disconnected. Waiting or leave room from Settings.');
  },

  onMessage: (msg) => {
    switch (msg.type) {
      case 'hello': {
        const oppSide = msg.side === 'w' || msg.side === 'b' ? msg.side : online.myColor === 'w' ? 'b' : 'w';
        if (msg.style) applyOpponentStyle(oppSide, msg.style);
        if (msg.timeControlKey && online.role === 'guest') {
          onlineTimeControlKey = msg.timeControlKey;
        }
        break;
      }

      case 'style_update': {
        const oppSide = online.myColor === 'w' ? 'b' : 'w';
        if (msg.side === oppSide && msg.style) {
          applyOpponentStyle(oppSide, msg.style);
        }
        break;
      }

      case 'sync_request': {
        sendHostStateSync();
        break;
      }

      case 'state_sync': {
        const ok = game.loadFromSyncState(msg);
        if (!ok) return;
        if (msg.styles?.w) applyOpponentStyle('w', msg.styles.w);
        if (msg.styles?.b) applyOpponentStyle('b', msg.styles.b);
        viewingPly = null;
        isAnimatingMove = false;
        clearSelection();
        syncBoardToCurrentView();
        scene.orbitCameraToSide(online.myColor || 'w', 0.65);
        ui.hideLobby();
        ui.hideResult();
        updateOnlineHUD();
        break;
      }

      case 'move': {
        // Strictly validate every incoming move through chess.js!
        const moveRes = game.makeMove({
          from: msg.from,
          to: msg.to,
          promotion: msg.promotion || undefined,
        });
        if (!moveRes) {
          // Out-of-order or invalid move -> request authoritative resync
          if (online.role === 'guest') online.send({ type: 'sync_request' });
          else sendHostStateSync();
          return;
        }

        // Sync clocks smoothly with transit elapsed compensation
        if (msg.clocks && typeof msg.clocks === 'object') {
          const transit = msg.sentAt ? Math.max(0, Math.min(2000, Date.now() - msg.sentAt)) : 0;
          if (msg.clocks.w !== null) {
            game.clocks.w = Math.max(0, Number(msg.clocks.w) - (game.getTurn() === 'w' ? transit : 0));
          }
          if (msg.clocks.b !== null) {
            game.clocks.b = Math.max(0, Number(msg.clocks.b) - (game.getTurn() === 'b' ? transit : 0));
          }
        }

        // If local player is scrubbing 4D replay history, keep view steady & show notice
        if (viewingPly !== null) {
          ui.setReplayBannerMessage('New opponent move!');
          ui.syncHUD(game, viewingPly, game.timeline.length - 1);
          updateOnlineHUD();
          ui.toast(`Opponent played ${moveRes.move.san} — tap "Return to Live"`);
          audio.playUIStep(3);
          return;
        }

        runAnimatedMoveSequence(moveRes, { isRemote: true });
        break;
      }

      case 'draw_offer': {
        const oppSide = online.myColor === 'w' ? 'b' : 'w';
        ui.showDrawOffer(game.playerNames[oppSide], game.playerNames[online.myColor]);
        break;
      }

      case 'draw_response': {
        if (msg.accepted) {
          game.agreeDraw();
          clearSelection();
          syncBoardToCurrentView();
          audio.playDraw();
          ui.showResult(game);
          updateOnlineHUD();
        } else {
          ui.toast('Opponent declined the draw offer.');
        }
        break;
      }

      case 'undo_request': {
        const oppSide = online.myColor === 'w' ? 'b' : 'w';
        ui.showUndoRequest(game.playerNames[oppSide]);
        break;
      }

      case 'undo_response': {
        if (msg.accepted) {
          const res = game.undoLastMove();
          if (res) {
            if (msg.clocks) game.clocks = { w: msg.clocks.w, b: msg.clocks.b };
            viewingPly = null;
            isAnimatingMove = false;
            clearSelection();
            syncBoardToCurrentView();
            updateOnlineHUD();
            audio.playUIStep(-3);
            ui.toast(`Undo accepted (${res.undone.san})`);
          }
        } else {
          ui.toast('Opponent declined the undo request.');
        }
        break;
      }

      case 'resign': {
        const loserSide = msg.side === 'w' || msg.side === 'b' ? msg.side : online.myColor === 'w' ? 'b' : 'w';
        game.resign(loserSide);
        clearSelection();
        syncBoardToCurrentView();
        if (game.result?.winner) {
          scene.playersSystem?.setMood(game.result.winner, 'win', 999);
          scene.playersSystem?.setMood(loserSide, 'lose', 999);
        }
        audio.playCheckmate({ x: 0, y: 0.6, z: 0 });
        ui.showResult(game);
        updateOnlineHUD();
        break;
      }

      case 'rematch_request': {
        const oppSide = online.myColor === 'w' ? 'b' : 'w';
        ui.showRematchRequest(game.playerNames[oppSide]);
        break;
      }

      case 'rematch_response': {
        if (!msg.accepted) {
          ui.toast('Opponent declined the rematch.');
          return;
        }
        // Swap colors cleanly on both phones!
        const nextMyColor = online.myColor === 'w' ? 'b' : 'w';
        online.setMyColor(nextMyColor);
        const oldW = { ...playerStyles.w };
        const oldB = { ...playerStyles.b };
        playerStyles.w = oldB;
        playerStyles.b = oldW;
        scene.playersSystem?.setAllStyles(playerStyles);
        ui.setPlayerStyles(playerStyles);
        if (online.role === 'host') {
          startOnlineMatchFresh({ hostColor: nextMyColor });
          sendHostStateSync();
        } else {
          online.send({ type: 'sync_request' });
        }
        ui.toast(`Rematch! You now play as ${nextMyColor === 'w' ? 'White' : 'Black'}.`);
        break;
      }
    }
  },
});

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
    if (online.isActive()) {
      online.destroy();
      ui.resetOnlineLobby();
    }
    viewingPly = null;
    isAnimatingMove = false;
    clearSelection();

    playerStyles.w.name = sanitizeName(whiteName, 'White');
    playerStyles.b.name = sanitizeName(blackName, 'Black');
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
    updateOnlineHUD();
    ui.toast(`Match started: ${game.playerNames.w} vs. ${game.playerNames.b}`);
    audio.playUIStep(2);
  },

  onCreateOnlineRoom: ({ name, timeControlKey }) => {
    audio.unlock();
    onlineTimeControlKey = timeControlKey || 'unlimited';
    playerStyles.w.name = sanitizeName(name, playerStyles.w.name || 'White');
    savePlayerStyles(playerStyles);
    scene.playersSystem?.updatePlayerStyle('w', { name: playerStyles.w.name });
    ui.setPlayerStyles(playerStyles);
    online.createRoom({ hostColor: 'w' });
  },

  onJoinOnlineRoom: ({ name, code }) => {
    audio.unlock();
    playerStyles.b.name = sanitizeName(name, playerStyles.b.name || 'Black');
    savePlayerStyles(playerStyles);
    scene.playersSystem?.updatePlayerStyle('b', { name: playerStyles.b.name });
    ui.setPlayerStyles(playerStyles);
    online.joinRoom(code);
  },

  onLeaveOnlineRoom: () => {
    online.destroy();
    currentInviteUrl = '';
    ui.resetOnlineLobby();
    updateOnlineHUD();
    ui.showLobby(false);
    ui.toast('Left online room — back to Lobby');
  },

  onCopyInviteLink: async () => {
    const url = currentInviteUrl || (online.roomCode ? buildInviteUrl(online.roomCode) : '');
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      ui.toast('Invite link copied!');
    } catch {
      ui.toast(`Room code: ${online.roomCode}`);
    }
  },

  onShareInviteLink: async () => {
    const url = currentInviteUrl || (online.roomCode ? buildInviteUrl(online.roomCode) : '');
    if (!url) return;
    const text = `Join my 3D/4D Chess match on Sohail Bug Bounty.py! Room code: ${online.roomCode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Sohail Bug Bounty.py Chess', text, url });
        return;
      } catch {
        // User cancelled or unsupported — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      ui.toast('Invite message copied for WhatsApp!');
    } catch {
      ui.toast(`Share code: ${online.roomCode}`);
    }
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
    if (isOnlineMode() && side !== online.myColor) return;
    const cleanPatch = { ...patch };
    if (cleanPatch.name !== undefined) {
      cleanPatch.name = sanitizeName(cleanPatch.name, side === 'w' ? 'White' : 'Black');
    }
    playerStyles[side] = sanitizeStylePayload({ ...playerStyles[side], ...cleanPatch }, playerStyles[side]);
    savePlayerStyles(playerStyles);
    scene.playersSystem?.updatePlayerStyle(side, playerStyles[side]);
    if (cleanPatch.name !== undefined) {
      game.playerNames[side] = playerStyles[side].name;
      ui.syncHUD(game, viewingPly, game.timeline.length - 1);
    }
    if (isOnlineMode()) {
      online.send({ type: 'style_update', side, style: playerStyles[side] });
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
    if (game.timeline.length <= 1) return;

    if (isOnlineMode()) {
      online.send({ type: 'undo_request' });
      ui.toast('Undo request sent to opponent...');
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

  onUndoRequestResponse: (accepted) => {
    if (accepted) {
      const res = game.undoLastMove();
      if (res) {
        viewingPly = null;
        isAnimatingMove = false;
        clearSelection();
        syncBoardToCurrentView();
        updateOnlineHUD();
        audio.playUIStep(-3);
      }
    }
    online.send({
      type: 'undo_response',
      accepted,
      clocks: { w: game.clocks.w, b: game.clocks.b },
    });
  },

  onTimelineScrub: (ply) => {
    audio.unlock();
    const livePly = game.timeline.length - 1;
    clearSelection();
    viewingPly = ply === null || ply >= livePly ? null : Math.max(0, ply);
    if (viewingPly === null) ui.setReplayBannerMessage('4D Timeline Inspection');
    syncBoardToCurrentView();
    audio.playUIStep(viewingPly === null ? 3 : (viewingPly % 7) - 3);
  },

  onTimelineStep: (delta) => {
    const livePly = game.timeline.length - 1;
    const current = viewingPly === null ? livePly : viewingPly;
    const next = Math.max(0, Math.min(livePly, current + delta));
    clearSelection();
    viewingPly = next >= livePly ? null : next;
    if (viewingPly === null) ui.setReplayBannerMessage('4D Timeline Inspection');
    syncBoardToCurrentView();
    audio.playUIStep(delta > 0 ? 2 : -2);
  },

  onOfferDraw: () => {
    audio.unlock();
    if (!game.started || game.result) return;
    if (isOnlineMode()) {
      online.send({ type: 'draw_offer' });
      ui.toast('Draw offer sent to opponent...');
      return;
    }
    const active = game.getTurn();
    const opp = active === 'w' ? 'b' : 'w';
    ui.showDrawOffer(game.playerNames[active], game.playerNames[opp]);
  },

  onDrawResponse: (accepted) => {
    if (isOnlineMode()) {
      online.send({ type: 'draw_response', accepted });
    }
    if (!accepted) {
      ui.toast('Draw declined — play continues.');
      return;
    }
    game.agreeDraw();
    clearSelection();
    syncBoardToCurrentView();
    audio.playDraw();
    ui.showResult(game);
    updateOnlineHUD();
  },

  onRequestResign: () => {
    audio.unlock();
    if (!game.started || game.result) return;
    const who = isOnlineMode() ? game.playerNames[online.myColor] : game.getActivePlayerName();
    ui.showResignConfirm(who);
  },

  onConfirmResign: () => {
    const loserSide = isOnlineMode() ? online.myColor : game.getTurn();
    if (isOnlineMode()) {
      online.send({ type: 'resign', side: loserSide });
    }
    game.resign(loserSide);
    clearSelection();
    syncBoardToCurrentView();
    if (game.result?.winner) {
      const loser = game.result.winner === 'w' ? 'b' : 'w';
      scene.playersSystem?.setMood(game.result.winner, 'win', 999);
      scene.playersSystem?.setMood(loser, 'lose', 999);
    }
    audio.playCheckmate({ x: 0, y: 0.6, z: 0 });
    ui.showResult(game);
    updateOnlineHUD();
  },

  onRematch: () => {
    audio.unlock();
    if (isOnlineMode()) {
      online.send({ type: 'rematch_request' });
      ui.toast('Rematch request sent — colors will swap if accepted!');
      return;
    }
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

  onRematchRequestResponse: (accepted) => {
    online.send({ type: 'rematch_response', accepted, swapColors: true });
    if (!accepted) {
      ui.toast('Rematch declined.');
      return;
    }
    const nextMyColor = online.myColor === 'w' ? 'b' : 'w';
    online.setMyColor(nextMyColor);
    const oldW = { ...playerStyles.w };
    const oldB = { ...playerStyles.b };
    playerStyles.w = oldB;
    playerStyles.b = oldW;
    scene.playersSystem?.setAllStyles(playerStyles);
    ui.setPlayerStyles(playerStyles);
    if (online.role === 'host') {
      startOnlineMatchFresh({ hostColor: nextMyColor });
      sendHostStateSync();
    } else {
      online.send({ type: 'sync_request' });
    }
    ui.toast(`Rematch! You now play as ${nextMyColor === 'w' ? 'White' : 'Black'}.`);
  },
});

// Hydrate initial saved settings & player styles behind the Lobby
scene.playersSystem?.setAllStyles(playerStyles);
game.playerNames = { w: playerStyles.w.name, b: playerStyles.b.name };
ui.setPlayerStyles(playerStyles);
applyAllSettingsToSystems();
syncBoardToCurrentView();

// Auto-fill Online Join screen if opened via ?room=CODE invite link
const urlRoomParam = new URLSearchParams(window.location.search).get('room');
if (urlRoomParam) {
  const code = normalizeRoomCode(urlRoomParam);
  if (code.length === 6) {
    ui.el.inputOnlineName.value = playerStyles.b.name || 'Black';
    ui.prefillInviteCode(code);
  }
} else {
  ui.el.inputOnlineName.value = playerStyles.w.name || 'White';
}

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

  // Strict Online side lock: only allow moves on YOUR color and YOUR turn
  if (isOnlineMode() && activeTurn !== online.myColor) {
    clearSelection();
    ui.toast("Opponent's turn — wait for their move.");
    return;
  }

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

    if (isOnlineMode()) {
      online.send({
        type: 'move',
        from,
        to,
        promotion: promotion || null,
        san: moveRes.move.san,
        ply: moveRes.ply,
        clocks: { w: game.clocks.w, b: game.clocks.b },
        sentAt: Date.now(),
      });
    }

    runAnimatedMoveSequence(moveRes, { isRemote: false });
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
  if (!document.hidden) {
    lastTime = performance.now();
    online.handleVisibilityReturn();
  }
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

window.__CHESS_STUDIO__ = { scene, game, audio, online };
