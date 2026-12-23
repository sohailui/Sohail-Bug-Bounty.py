import { TIME_CONTROLS } from './game.js';
import {
  DEFAULT_PLAYER_STYLES,
  HAIR_PRESETS,
  SHIRT_PRESETS,
  SKIN_PRESETS,
} from './players.js';

function formatClock(ms) {
  if (ms === null || ms === undefined) return '∞';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const PROMO_GLYPHS = {
  w: { q: '♕', r: '♖', b: '♗', n: '♘' },
  b: { q: '♛', r: '♜', b: '♝', n: '♞' },
};

export class ChessUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.selectedTimeControl = 'unlimited';
    this.selectedMode = 'classic';
    this.promoResolve = null;
    this.currentStyles = {
      w: { ...DEFAULT_PLAYER_STYLES.w },
      b: { ...DEFAULT_PLAYER_STYLES.b },
    };

    this.el = {
      lobby: document.getElementById('lobby-overlay'),
      inputWhite: document.getElementById('input-white-name'),
      inputBlack: document.getElementById('input-black-name'),
      clockSelector: document.getElementById('clock-selector'),
      btnStart: document.getElementById('btn-start-game'),
      btnLobbySettings: document.getElementById('btn-lobby-settings'),
      btnOnlineSettings: document.getElementById('btn-online-settings'),
      btnResume: document.getElementById('btn-resume-game'),

      // Online Lobby Elements
      lobbyPlayModeSelector: document.getElementById('lobby-playmode-selector'),
      lobbyLocalPanel: document.getElementById('lobby-local-panel'),
      lobbyOnlinePanel: document.getElementById('lobby-online-panel'),
      inputOnlineName: document.getElementById('input-online-name'),
      onlineClockSelector: document.getElementById('online-clock-selector'),
      onlineSubModeSelector: document.getElementById('online-submode-selector'),
      onlineCreateView: document.getElementById('online-create-view'),
      onlineJoinView: document.getElementById('online-join-view'),
      btnCreateRoom: document.getElementById('btn-create-room'),
      onlineHostBox: document.getElementById('online-host-box'),
      hostRoomCode: document.getElementById('host-room-code'),
      hostInviteUrl: document.getElementById('host-invite-url'),
      btnCopyLink: document.getElementById('btn-copy-link'),
      btnShareLink: document.getElementById('btn-share-link'),
      hostStatusText: document.getElementById('host-status-text'),
      btnCancelRoom: document.getElementById('btn-cancel-room'),
      inputRoomCode: document.getElementById('input-room-code'),
      btnJoinRoom: document.getElementById('btn-join-room'),
      guestStatusBox: document.getElementById('guest-status-box'),
      guestSpinner: document.getElementById('guest-spinner'),
      guestStatusText: document.getElementById('guest-status-text'),
      onlineErrorBox: document.getElementById('online-error-box'),

      // Online HUD & Settings Elements
      onlineStatusPill: document.getElementById('online-status-pill'),
      connDot: document.getElementById('conn-dot'),
      connText: document.getElementById('conn-text'),
      onlineRoleText: document.getElementById('online-role-text'),
      replayBannerText: document.getElementById('replay-banner-text'),
      settingsOnlineSection: document.getElementById('settings-online-section'),
      setOnlineStatus: document.getElementById('set-online-status'),
      setOnlineCode: document.getElementById('set-online-code'),
      setOnlineRole: document.getElementById('set-online-role'),
      btnSetCopyInvite: document.getElementById('btn-set-copy-invite'),
      btnSetLeaveRoom: document.getElementById('btn-set-leave-room'),
      styleLockW: document.getElementById('style-lock-w'),
      styleLockB: document.getElementById('style-lock-b'),

      // Mutual Confirm Modals (Undo & Rematch)
      undoReqOverlay: document.getElementById('undo-req-overlay'),
      undoReqText: document.getElementById('undo-req-text'),
      btnUndoAccept: document.getElementById('btn-undo-accept'),
      btnUndoDecline: document.getElementById('btn-undo-decline'),
      rematchReqOverlay: document.getElementById('rematch-req-overlay'),
      rematchReqText: document.getElementById('rematch-req-text'),
      btnRematchAccept: document.getElementById('btn-rematch-accept'),
      btnRematchDecline: document.getElementById('btn-rematch-decline'),

      hudTop: document.getElementById('hud-top'),
      hudBottom: document.getElementById('hud-bottom'),
      hudBrandBadge: document.getElementById('hud-brand-badge'),
      btnSettings: document.getElementById('btn-settings'),
      settingsBackdrop: document.getElementById('settings-backdrop'),
      settingsDrawer: document.getElementById('settings-drawer'),
      btnCloseSettings: document.getElementById('btn-close-settings'),

      settingsModeSelector: document.getElementById('settings-mode-selector'),
      setHints: document.getElementById('set-hints'),
      setPlayers: document.getElementById('set-players'),
      setAutoFlip: document.getElementById('set-autoflip'),
      btnSetFlipNow: document.getElementById('btn-set-flip-now'),
      setTrail: document.getElementById('set-trail'),
      setAudio: document.getElementById('set-audio'),
      setVolume: document.getElementById('set-volume'),
      setVolumePct: document.getElementById('set-volume-pct'),
      setDust: document.getElementById('set-dust'),
      setCoords: document.getElementById('set-coords'),
      settingsQualitySelector: document.getElementById('settings-quality-selector'),
      qualityActiveTag: document.getElementById('quality-active-tag'),

      btnSetUndo: document.getElementById('btn-set-undo'),
      btnSetTimeline: document.getElementById('btn-set-timeline'),
      btnSetDraw: document.getElementById('btn-set-draw'),
      btnSetResign: document.getElementById('btn-set-resign'),
      btnSetLobby: document.getElementById('btn-set-lobby'),
      btnResetDefaults: document.getElementById('btn-reset-defaults'),

      styleBodyW: document.getElementById('style-body-w'),
      styleBodyB: document.getElementById('style-body-b'),

      cardWhite: document.getElementById('card-white'),
      cardBlack: document.getElementById('card-black'),
      nameWhite: document.getElementById('name-white'),
      nameBlack: document.getElementById('name-black'),
      clockWhite: document.getElementById('clock-white'),
      clockBlack: document.getElementById('clock-black'),
      matWhite: document.getElementById('mat-white'),
      matBlack: document.getElementById('mat-black'),
      turnWhite: document.getElementById('turn-white'),
      turnBlack: document.getElementById('turn-black'),
      statusPill: document.getElementById('status-pill'),
      replayBanner: document.getElementById('replay-banner'),
      btnReturnLive: document.getElementById('btn-return-live'),
      checkEdge: document.getElementById('check-edge-pulse'),
      squareReadout: document.getElementById('square-readout'),
      pieceTip: document.getElementById('piece-tip'),

      drawer: document.getElementById('history-drawer'),
      btnCloseHistory: document.getElementById('btn-close-history'),
      timelineSlider: document.getElementById('timeline-slider'),
      timelineLabel: document.getElementById('timeline-label'),
      timelineTotal: document.getElementById('timeline-total'),
      btnTlStart: document.getElementById('btn-tl-start'),
      btnTlPrev: document.getElementById('btn-tl-prev'),
      btnTlNext: document.getElementById('btn-tl-next'),
      btnTlLive: document.getElementById('btn-tl-live'),
      moveList: document.getElementById('move-list'),

      promoOverlay: document.getElementById('promo-overlay'),
      promoChoices: document.getElementById('promo-choices'),
      btnPromoCancel: document.getElementById('btn-promo-cancel'),

      drawOverlay: document.getElementById('draw-overlay'),
      drawOfferText: document.getElementById('draw-offer-text'),
      btnDrawAccept: document.getElementById('btn-draw-accept'),
      btnDrawDecline: document.getElementById('btn-draw-decline'),

      resignOverlay: document.getElementById('resign-overlay'),
      resignText: document.getElementById('resign-text'),
      btnResignConfirm: document.getElementById('btn-resign-confirm'),
      btnResignCancel: document.getElementById('btn-resign-cancel'),

      resetOverlay: document.getElementById('reset-overlay'),
      btnResetConfirm: document.getElementById('btn-reset-confirm'),
      btnResetCancel: document.getElementById('btn-reset-cancel'),

      resultOverlay: document.getElementById('result-overlay'),
      resultCrown: document.getElementById('result-crown'),
      resultKicker: document.getElementById('result-kicker'),
      resultTitle: document.getElementById('result-title'),
      resultReason: document.getElementById('result-reason'),
      statMoves: document.getElementById('stat-moves'),
      statCaptures: document.getElementById('stat-captures'),
      statTime: document.getElementById('stat-time'),
      btnRematch: document.getElementById('btn-rematch'),
      btnResultLobby: document.getElementById('btn-result-lobby'),
      btnResultInspect: document.getElementById('btn-result-inspect'),

      toasts: document.getElementById('toast-container'),
    };

    this._bindEvents();
  }

  _bindEvents() {
    // Lobby clock selector
    this.el.clockSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (!btn) return;
      this.selectedTimeControl = btn.dataset.time;
      this.el.clockSelector.querySelectorAll('.select-chip').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });

    // Lobby actions
    this.el.btnStart.addEventListener('click', () => {
      this.handlers.onStartMatch?.({
        whiteName: this.el.inputWhite.value,
        blackName: this.el.inputBlack.value,
        timeControlKey: this.selectedTimeControl,
      });
    });
    this.el.btnLobbySettings.addEventListener('click', () => this.setSettingsOpen(true));
    this.el.btnOnlineSettings.addEventListener('click', () => this.setSettingsOpen(true));
    this.el.btnResume.addEventListener('click', () => this.hideLobby());

    // Lobby Play Mode Switch (Same Device vs Online 2 Phones)
    this.el.lobbyPlayModeSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-playmode]');
      if (!btn) return;
      this.setLobbyPlayMode(btn.dataset.playmode);
    });

    this.el.onlineSubModeSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sub]');
      if (!btn) return;
      this.setOnlineSubMode(btn.dataset.sub);
    });

    this.el.onlineClockSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (!btn) return;
      this.selectedTimeControl = btn.dataset.time;
      [this.el.clockSelector, this.el.onlineClockSelector].forEach((grp) => {
        grp.querySelectorAll('.select-chip').forEach((b) => {
          b.classList.toggle('active', b.dataset.time === this.selectedTimeControl);
        });
      });
    });

    this.el.btnCreateRoom.addEventListener('click', () => {
      this.handlers.onCreateOnlineRoom?.({
        name: this.el.inputOnlineName.value,
        timeControlKey: this.selectedTimeControl,
      });
    });
    this.el.btnCancelRoom.addEventListener('click', () => {
      this.handlers.onLeaveOnlineRoom?.();
    });
    this.el.btnCopyLink.addEventListener('click', () => this.handlers.onCopyInviteLink?.());
    this.el.btnShareLink.addEventListener('click', () => this.handlers.onShareInviteLink?.());
    this.el.btnSetCopyInvite.addEventListener('click', () => this.handlers.onCopyInviteLink?.());
    this.el.btnSetLeaveRoom.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.handlers.onLeaveOnlineRoom?.();
    });

    this.el.inputRoomCode.addEventListener('input', () => {
      this.el.inputRoomCode.value = this.el.inputRoomCode.value
        .toUpperCase()
        .replace(/[^A-HJ-NP-Z2-9]/g, '')
        .slice(0, 6);
    });
    this.el.btnJoinRoom.addEventListener('click', () => {
      this.handlers.onJoinOnlineRoom?.({
        name: this.el.inputOnlineName.value,
        code: this.el.inputRoomCode.value,
      });
    });

    // Online Undo & Rematch Request Modals
    this.el.btnUndoAccept.addEventListener('click', () => {
      this.el.undoReqOverlay.classList.add('hidden');
      this.handlers.onUndoRequestResponse?.(true);
    });
    this.el.btnUndoDecline.addEventListener('click', () => {
      this.el.undoReqOverlay.classList.add('hidden');
      this.handlers.onUndoRequestResponse?.(false);
    });
    this.el.btnRematchAccept.addEventListener('click', () => {
      this.el.rematchReqOverlay.classList.add('hidden');
      this.handlers.onRematchRequestResponse?.(true);
    });
    this.el.btnRematchDecline.addEventListener('click', () => {
      this.el.rematchReqOverlay.classList.add('hidden');
      this.handlers.onRematchRequestResponse?.(false);
    });

    // Lobby player name inputs synced live
    this.el.inputWhite.addEventListener('input', () => {
      this._emitStyleUpdate('w', { name: this.el.inputWhite.value });
    });
    this.el.inputBlack.addEventListener('input', () => {
      this._emitStyleUpdate('b', { name: this.el.inputBlack.value });
    });

    // Unified Settings Open / Close
    this.el.btnSettings.addEventListener('click', () => {
      const open = this.el.settingsDrawer.classList.contains('hidden');
      this.setSettingsOpen(open);
    });
    this.el.btnCloseSettings.addEventListener('click', () => this.setSettingsOpen(false));
    this.el.settingsBackdrop.addEventListener('click', () => this.setSettingsOpen(false));

    // Visual Mode inside Settings
    this.el.settingsModeSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      this.selectedMode = btn.dataset.mode;
      this._syncModeButtons(this.selectedMode);
      this.handlers.onModeChange?.(this.selectedMode);
    });

    // All iOS Toggle Switches
    this.el.setHints.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('hints', this.el.setHints.checked);
    });
    this.el.setPlayers.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('players', this.el.setPlayers.checked);
    });
    this.el.setAutoFlip.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('autoFlip', this.el.setAutoFlip.checked);
    });
    this.el.btnSetFlipNow.addEventListener('click', () => {
      this.handlers.onFlip?.();
    });
    this.el.setTrail.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('trail', this.el.setTrail.checked);
    });
    this.el.setAudio.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('audio', this.el.setAudio.checked);
    });
    this.el.setVolume.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el.setVolumePct.textContent = `${Math.round(v * 100)}%`;
      this.handlers.onVolumeChange?.(v);
    });
    this.el.setDust.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('dust', this.el.setDust.checked);
    });
    this.el.setCoords.addEventListener('change', () => {
      this.handlers.onSettingToggle?.('coords', this.el.setCoords.checked);
    });

    // Graphics Quality Selector
    this.el.settingsQualitySelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quality]');
      if (!btn) return;
      this.handlers.onQualityChange?.(btn.dataset.quality);
    });

    // Quick Match Tools inside Settings
    this.el.btnSetUndo.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.handlers.onUndo?.();
    });
    this.el.btnSetTimeline.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.setHistoryOpen(true);
    });
    this.el.btnSetDraw.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.handlers.onOfferDraw?.();
    });
    this.el.btnSetResign.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.handlers.onRequestResign?.();
    });
    this.el.btnSetLobby.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.showLobby(true);
    });

    // Reset Settings confirmation
    this.el.btnResetDefaults.addEventListener('click', () => {
      this.el.resetOverlay.classList.remove('hidden');
    });
    this.el.btnResetConfirm.addEventListener('click', () => {
      this.el.resetOverlay.classList.add('hidden');
      this.handlers.onResetDefaults?.();
    });
    this.el.btnResetCancel.addEventListener('click', () => {
      this.el.resetOverlay.classList.add('hidden');
    });

    // Timeline Drawer controls
    this.el.btnCloseHistory.addEventListener('click', () => this.setHistoryOpen(false));
    this.el.btnReturnLive.addEventListener('click', () => this.handlers.onTimelineScrub?.(null));
    this.el.timelineSlider.addEventListener('input', (e) => {
      this.handlers.onTimelineScrub?.(parseInt(e.target.value, 10));
    });
    this.el.btnTlStart.addEventListener('click', () => this.handlers.onTimelineScrub?.(0));
    this.el.btnTlPrev.addEventListener('click', () => this.handlers.onTimelineStep?.(-1));
    this.el.btnTlNext.addEventListener('click', () => this.handlers.onTimelineStep?.(1));
    this.el.btnTlLive.addEventListener('click', () => this.handlers.onTimelineScrub?.(null));

    // Promotion modal
    this.el.promoChoices.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-piece]');
      if (!btn || !this.promoResolve) return;
      const piece = btn.dataset.piece;
      const resolve = this.promoResolve;
      this.promoResolve = null;
      this.el.promoOverlay.classList.add('hidden');
      resolve(piece);
    });
    this.el.btnPromoCancel.addEventListener('click', () => {
      if (!this.promoResolve) return;
      const resolve = this.promoResolve;
      this.promoResolve = null;
      this.el.promoOverlay.classList.add('hidden');
      resolve(null);
    });

    // Draw modal
    this.el.btnDrawAccept.addEventListener('click', () => {
      this.el.drawOverlay.classList.add('hidden');
      this.handlers.onDrawResponse?.(true);
    });
    this.el.btnDrawDecline.addEventListener('click', () => {
      this.el.drawOverlay.classList.add('hidden');
      this.handlers.onDrawResponse?.(false);
    });

    // Resign modal
    this.el.btnResignConfirm.addEventListener('click', () => {
      this.el.resignOverlay.classList.add('hidden');
      this.handlers.onConfirmResign?.();
    });
    this.el.btnResignCancel.addEventListener('click', () => {
      this.el.resignOverlay.classList.add('hidden');
    });

    // Result modal
    this.el.btnRematch.addEventListener('click', () => {
      this.el.resultOverlay.classList.add('hidden');
      this.handlers.onRematch?.();
    });
    this.el.btnResultLobby.addEventListener('click', () => {
      this.el.resultOverlay.classList.add('hidden');
      this.showLobby(false);
    });
    this.el.btnResultInspect.addEventListener('click', () => {
      this.el.resultOverlay.classList.add('hidden');
      this.setHistoryOpen(true);
    });
  }

  _syncModeButtons(mode) {
    this.selectedMode = mode;
    document.body.classList.toggle('mode-holo', mode === 'holo');
    document.body.classList.toggle('mode-classic', mode !== 'holo');
    this.el.settingsModeSelector.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  }

  setSettingsOpen(open) {
    if (open) {
      this.setHistoryOpen(false);
      this._renderStyleSection('w', this.el.styleBodyW);
      this._renderStyleSection('b', this.el.styleBodyB);
    }
    this.el.settingsBackdrop.classList.toggle('hidden', !open);
    this.el.settingsDrawer.classList.toggle('hidden', !open);
  }

  isSettingsOpen() {
    return !this.el.settingsDrawer.classList.contains('hidden');
  }

  syncAllSettings(settings, qualityLabel = 'Auto') {
    this._syncModeButtons(settings.mode);
    this.el.setHints.checked = Boolean(settings.hints);
    this.el.setPlayers.checked = Boolean(settings.players);
    this.el.setAutoFlip.checked = Boolean(settings.autoFlip);
    this.el.setTrail.checked = Boolean(settings.trail);
    this.el.setAudio.checked = Boolean(settings.audio);
    this.el.setVolume.value = String(settings.volume);
    this.el.setVolumePct.textContent = `${Math.round(settings.volume * 100)}%`;
    this.el.setDust.checked = Boolean(settings.dust);
    this.el.setCoords.checked = Boolean(settings.coords);
    this.syncQualityUI(settings.quality, qualityLabel);
  }

  syncQualityUI(pref, activeLabel) {
    this.el.settingsQualitySelector.querySelectorAll('[data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === pref);
    });
    this.el.qualityActiveTag.textContent = pref === 'auto' ? `Auto · ${activeLabel}` : activeLabel;
  }

  setPlayerStyles(styles) {
    if (styles?.w) this.currentStyles.w = { ...this.currentStyles.w, ...styles.w };
    if (styles?.b) this.currentStyles.b = { ...this.currentStyles.b, ...styles.b };
    this.el.inputWhite.value = this.currentStyles.w.name;
    this.el.inputBlack.value = this.currentStyles.b.name;
    if (this.isSettingsOpen()) {
      this._renderStyleSection('w', this.el.styleBodyW);
      this._renderStyleSection('b', this.el.styleBodyB);
    }
  }

  _emitStyleUpdate(side, patch) {
    this.currentStyles[side] = { ...this.currentStyles[side], ...patch };
    if (patch.name !== undefined) {
      if (side === 'w' && this.el.inputWhite.value !== patch.name) {
        this.el.inputWhite.value = patch.name;
      } else if (side === 'b' && this.el.inputBlack.value !== patch.name) {
        this.el.inputBlack.value = patch.name;
      }
    }
    this.handlers.onPlayerStyleChange?.(side, patch);
  }

  setLobbyPlayMode(mode) {
    const isOnline = mode === 'online';
    this.el.lobbyPlayModeSelector.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.playmode === (isOnline ? 'online' : 'local'));
    });
    this.el.lobbyLocalPanel.classList.toggle('hidden', isOnline);
    this.el.lobbyOnlinePanel.classList.toggle('hidden', !isOnline);
    this.clearOnlineError();
  }

  setOnlineSubMode(sub) {
    const isJoin = sub === 'join';
    this.el.onlineSubModeSelector.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.sub === (isJoin ? 'join' : 'create'));
    });
    this.el.onlineCreateView.classList.toggle('hidden', isJoin);
    this.el.onlineJoinView.classList.toggle('hidden', !isJoin);
    this.clearOnlineError();
  }

  showHostRoom(code, inviteUrl) {
    this.el.btnCreateRoom.classList.add('hidden');
    this.el.onlineHostBox.classList.remove('hidden');
    this.el.hostRoomCode.textContent = code;
    this.el.hostInviteUrl.textContent = inviteUrl;
    this.el.hostStatusText.textContent = 'Waiting for opponent to join...';
    this.clearOnlineError();
  }

  resetOnlineLobby() {
    this.el.btnCreateRoom.classList.remove('hidden');
    this.el.onlineHostBox.classList.add('hidden');
    this.el.guestStatusBox.classList.add('hidden');
    this.el.btnJoinRoom.disabled = false;
    this.clearOnlineError();
  }

  setGuestStatus(text, showSpinner = true) {
    this.el.guestStatusBox.classList.remove('hidden');
    this.el.guestStatusText.textContent = text;
    this.el.guestSpinner.classList.toggle('hidden', !showSpinner);
    this.el.btnJoinRoom.disabled = showSpinner;
  }

  showOnlineError(msg) {
    this.el.onlineErrorBox.textContent = msg;
    this.el.onlineErrorBox.classList.remove('hidden');
    this.el.guestSpinner.classList.add('hidden');
    this.el.btnJoinRoom.disabled = false;
  }

  clearOnlineError() {
    this.el.onlineErrorBox.textContent = '';
    this.el.onlineErrorBox.classList.add('hidden');
  }

  prefillInviteCode(code) {
    this.setLobbyPlayMode('online');
    this.setOnlineSubMode('join');
    this.el.inputRoomCode.value = code;
    this.el.btnJoinRoom.textContent = 'Join Match';
  }

  syncOnlineHUD({ active, status, roomCode, myColor, isMyTurn }) {
    this.el.onlineStatusPill.classList.toggle('hidden', !active);
    this.el.settingsOnlineSection.classList.toggle('hidden', !active);
    this.onlineEditableSide = active ? myColor : null;
    this.el.styleLockW.classList.toggle('hidden', !active || myColor === 'w');
    this.el.styleLockB.classList.toggle('hidden', !active || myColor === 'b');

    if (!active) return;

    const labelMap = {
      online: 'Online',
      reconnecting: 'Reconnecting',
      connecting: 'Connecting',
      waiting: 'Waiting',
      disconnected: 'Disconnected',
    };
    const label = labelMap[status] || 'Offline';
    this.el.connText.textContent = label;
    this.el.connDot.className = `conn-dot ${status === 'online' ? '' : status}`;
    this.el.onlineRoleText.textContent =
      status === 'online'
        ? isMyTurn
          ? `You (${myColor === 'w' ? 'White' : 'Black'})`
          : "Opponent's turn"
        : myColor === 'w'
          ? 'White'
          : 'Black';

    this.el.setOnlineStatus.textContent = label;
    this.el.setOnlineStatus.className = `online-room-chip ${status === 'online' ? '' : status}`;
    this.el.setOnlineCode.textContent = roomCode || '------';
    this.el.setOnlineRole.textContent = `Playing as ${myColor === 'w' ? 'White' : 'Black'}`;
  }

  showUndoRequest(opponentName) {
    this.el.undoReqText.textContent = `${opponentName} requested to undo the last move. Allow it?`;
    this.el.undoReqOverlay.classList.remove('hidden');
  }

  showRematchRequest(opponentName) {
    this.el.rematchReqText.textContent = `${opponentName} wants a rematch (colors will swap). Accept?`;
    this.el.rematchReqOverlay.classList.remove('hidden');
  }

  setReplayBannerMessage(text) {
    if (this.el.replayBannerText) {
      this.el.replayBannerText.textContent = text;
    }
  }

  _renderStyleSection(side, container) {
    if (!container) return;
    const s = this.currentStyles[side];
    container.innerHTML = '';

    // In Online Mode, each player edits ONLY their own profile so they don't overwrite the opponent's
    if (this.onlineEditableSide && this.onlineEditableSide !== side) {
      const note = document.createElement('div');
      note.className = 'style-disabled-note';
      note.textContent = `${s.name} — opponent's look syncs automatically from their device.`;
      container.appendChild(note);
      return;
    }

    const nameRow = document.createElement('div');
    nameRow.className = 'style-row';
    nameRow.innerHTML = `<div class="style-label-row"><span>Name (Chest Pocket)</span></div>`;
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 20;
    nameInput.className = 'style-inline-input';
    nameInput.value = s.name;
    nameInput.placeholder = side === 'w' ? 'Player 1 name' : 'Player 2 name';
    nameInput.addEventListener('input', () => {
      this._emitStyleUpdate(side, { name: nameInput.value });
    });
    nameRow.appendChild(nameInput);
    container.appendChild(nameRow);

    const buildColorRow = (label, key, presets) => {
      const row = document.createElement('div');
      row.className = 'style-row';
      row.innerHTML = `<div class="style-label-row"><span>${label}</span></div>`;
      const swatches = document.createElement('div');
      swatches.className = 'swatch-row';

      const native = document.createElement('input');
      native.type = 'color';
      native.className = 'color-picker-native';
      native.value = s[key];
      native.title = `Custom ${label}`;

      presets.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-swatch';
        if (s[key].toLowerCase() === p.hex.toLowerCase()) btn.classList.add('active');
        btn.style.background = p.hex;
        btn.title = p.name;
        btn.addEventListener('click', () => {
          native.value = p.hex;
          swatches.querySelectorAll('.color-swatch').forEach((el) => el.classList.remove('active'));
          btn.classList.add('active');
          this._emitStyleUpdate(side, { [key]: p.hex });
        });
        swatches.appendChild(btn);
      });

      native.addEventListener('input', () => {
        swatches.querySelectorAll('.color-swatch').forEach((el) => el.classList.remove('active'));
        this._emitStyleUpdate(side, { [key]: native.value });
      });

      swatches.appendChild(native);
      row.appendChild(swatches);
      container.appendChild(row);
    };

    buildColorRow('Shirt Color', 'shirtColor', SHIRT_PRESETS);
    buildColorRow('Hair Color', 'hairColor', HAIR_PRESETS);
    buildColorRow('Skin Tone', 'skinTone', SKIN_PRESETS);
    buildColorRow('Pocket / Accent Trim', 'accentColor', SHIRT_PRESETS);
  }

  showLobby(canResume = false) {
    this.el.btnResume.classList.toggle('hidden', !canResume);
    this.el.lobby.classList.remove('hidden');
  }

  hideLobby() {
    this.el.lobby.classList.add('hidden');
    this.el.hudTop.classList.remove('hidden');
    this.el.hudBottom.classList.remove('hidden');
    this.el.hudBrandBadge.classList.remove('hidden');
    this.el.squareReadout.classList.remove('hidden');
  }

  toggleHistoryDrawer() {
    this.setHistoryOpen(this.el.drawer.classList.contains('hidden'));
  }

  setHistoryOpen(open) {
    this.el.drawer.classList.toggle('hidden', !open);
  }

  setPieceTip(text) {
    if (!text) {
      this.el.pieceTip.classList.add('hidden');
      this.el.pieceTip.textContent = '';
      return;
    }
    this.el.pieceTip.textContent = text;
    this.el.pieceTip.classList.remove('hidden');
  }

  setSquareReadout(square, piece) {
    if (!square) {
      this.el.squareReadout.textContent = '—';
      return;
    }
    const pieceNames = { p: 'Pawn', r: 'Rook', n: 'Knight', b: 'Bishop', q: 'Queen', k: 'King' };
    if (piece) {
      const side = piece.color === 'w' ? 'W' : 'B';
      this.el.squareReadout.textContent = `${square.toUpperCase()} · ${side} ${pieceNames[piece.type]}`;
    } else {
      this.el.squareReadout.textContent = square.toUpperCase();
    }
  }

  syncHUD(game, viewingPly, livePly) {
    const isInspecting = viewingPly !== null && viewingPly < livePly;
    const snap = isInspecting ? game.getSnapshot(viewingPly) : game.getLiveSnapshot();
    const activeColor = snap.turn;

    this.el.nameWhite.textContent = game.playerNames.w;
    this.el.nameBlack.textContent = game.playerNames.b;

    this.el.turnWhite.classList.toggle('active', activeColor === 'w' && !game.result);
    this.el.turnBlack.classList.toggle('active', activeColor === 'b' && !game.result);
    this.el.cardWhite.classList.toggle('active-turn', activeColor === 'w' && !game.result);
    this.el.cardBlack.classList.toggle('active-turn', activeColor === 'b' && !game.result);

    const advW = snap.material?.w || 0;
    const advB = snap.material?.b || 0;
    this.el.matWhite.textContent = `+${advW}`;
    this.el.matWhite.classList.toggle('hidden', advW <= 0);
    this.el.matBlack.textContent = `+${advB}`;
    this.el.matBlack.classList.toggle('hidden', advB <= 0);

    if (game.result && !isInspecting) {
      this.el.statusPill.textContent = game.result.kicker;
      this.el.statusPill.classList.remove('check');
      this.el.checkEdge.classList.remove('active');
    } else if (snap.inCheck) {
      const name = game.playerNames[activeColor];
      this.el.statusPill.textContent = `${name} is in Check!`;
      this.el.statusPill.classList.add('check');
      this.el.checkEdge.classList.toggle('active', !isInspecting);
    } else {
      const name = game.playerNames[activeColor];
      this.el.statusPill.textContent = `${name} to Move`;
      this.el.statusPill.classList.remove('check');
      this.el.checkEdge.classList.remove('active');
    }

    this.el.replayBanner.classList.toggle('hidden', !isInspecting);
    this.el.btnSetUndo.disabled = livePly === 0 || isInspecting;
    this.el.btnSetDraw.disabled = Boolean(game.result) || isInspecting;
    this.el.btnSetResign.disabled = Boolean(game.result) || isInspecting;

    this.updateClocks(game);
    this.syncTimeline(game, viewingPly, livePly);
  }

  updateClocks(game) {
    this.el.clockWhite.textContent = formatClock(game.clocks.w);
    this.el.clockBlack.textContent = formatClock(game.clocks.b);

    const lowW = game.clocks.w !== null && game.clocks.w <= 15000 && !game.result;
    const lowB = game.clocks.b !== null && game.clocks.b <= 15000 && !game.result;
    this.el.cardWhite.classList.toggle('low-time', lowW);
    this.el.cardBlack.classList.toggle('low-time', lowB);
  }

  syncTimeline(game, viewingPly, livePly) {
    const effectivePly = viewingPly === null ? livePly : viewingPly;
    const isLive = viewingPly === null || viewingPly === livePly;

    this.el.timelineSlider.max = String(livePly);
    this.el.timelineSlider.value = String(effectivePly);
    this.el.timelineLabel.textContent = isLive
      ? `Live · Move ${Math.ceil(effectivePly / 2)}`
      : `Replay · Ply ${effectivePly}`;
    this.el.timelineTotal.textContent = `${livePly} ${livePly === 1 ? 'ply' : 'plies'}`;

    const history = game.getHistoryVerbose();
    if (history.length === 0) {
      this.el.moveList.innerHTML =
        '<div class="empty-history">No moves played yet. Make the opening move!</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';

      const num = document.createElement('div');
      num.className = 'move-num';
      num.textContent = `${i / 2 + 1}.`;
      row.appendChild(num);

      for (let j = 0; j < 2; j++) {
        const m = history[i + j];
        const ply = i + j + 1;
        if (!m) {
          row.appendChild(document.createElement('div'));
          continue;
        }
        const btn = document.createElement('button');
        btn.className = 'move-cell';
        if (ply === effectivePly) btn.classList.add('active');
        btn.textContent = m.san;
        btn.addEventListener('click', () => {
          this.handlers.onTimelineScrub?.(ply === livePly ? null : ply);
        });
        row.appendChild(btn);
      }

      frag.appendChild(row);
    }

    this.el.moveList.innerHTML = '';
    this.el.moveList.appendChild(frag);

    if (isLive) {
      this.el.moveList.scrollTop = this.el.moveList.scrollHeight;
    }
  }

  askPromotion(color) {
    const glyphs = PROMO_GLYPHS[color];
    document.getElementById('glyph-q').textContent = glyphs.q;
    document.getElementById('glyph-r').textContent = glyphs.r;
    document.getElementById('glyph-b').textContent = glyphs.b;
    document.getElementById('glyph-n').textContent = glyphs.n;
    this.el.promoOverlay.classList.remove('hidden');

    return new Promise((resolve) => {
      this.promoResolve = resolve;
    });
  }

  showDrawOffer(offeringName, opponentName) {
    this.el.drawOfferText.textContent = `${offeringName} offers a draw. Does ${opponentName} accept?`;
    this.el.drawOverlay.classList.remove('hidden');
  }

  showResignConfirm(playerName) {
    this.el.resignText.textContent = `Are you sure ${playerName} wants to resign this match?`;
    this.el.resignOverlay.classList.remove('hidden');
  }

  showResult(game) {
    const r = game.result;
    if (!r) return;
    const history = game.getHistoryVerbose();
    const captures = history.filter((m) => Boolean(m.captured)).length;

    if (r.winner) {
      this.el.resultCrown.textContent = r.winner === 'w' ? '♔' : '♚';
      this.el.resultTitle.textContent = `${game.playerNames[r.winner]} Wins!`;
    } else {
      this.el.resultCrown.textContent = '½';
      this.el.resultTitle.textContent = 'Match Drawn';
    }

    this.el.resultKicker.textContent = r.kicker;
    this.el.resultReason.textContent = r.reason;
    this.el.statMoves.textContent = String(Math.ceil(history.length / 2));
    this.el.statCaptures.textContent = String(captures);
    this.el.statTime.textContent = TIME_CONTROLS[game.timeControlKey]?.label || 'Unlimited';
    this.el.resultOverlay.classList.remove('hidden');
  }

  hideResult() {
    this.el.resultOverlay.classList.add('hidden');
  }

  toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.el.toasts.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
}
