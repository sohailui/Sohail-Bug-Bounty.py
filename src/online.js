import Peer from 'peerjs';

/**
 * Online 2-Player Peer-to-Peer WebRTC Manager (PeerJS)
 * -----------------------------------------------------------------------------
 * - Works 100% client-side on static Vercel hosting — NO backend server,
 *   NO login, and NO API keys required.
 * - Uses public Google STUN servers for standard NAT traversal.
 *
 * OPTIONAL TURN RELAY (for strict 4G/5G carrier symmetric NATs):
 * If players on separate mobile networks ever get blocked from direct P2P,
 * you can append a TURN entry to ICE_SERVERS below:
 *   {
 *     urls: 'turn:your-turn-host.example.com:3478',
 *     username: 'your-username',
 *     credential: 'your-password',
 *   }
 */
export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
];

const ROOM_PREFIX = 'sbb-chess-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // excludes 0, O, 1, I
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Generates a clean 6-character room code (uppercase letters & digits, no 0/O/1/I).
 */
export function generateRoomCode(length = 6) {
  let code = '';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
  }
  return code;
}

/**
 * Normalizes a user-typed room code or invite parameter.
 */
export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, '')
    .slice(0, 6);
}

export function buildInviteUrl(code) {
  const clean = normalizeRoomCode(code);
  return `${window.location.origin}${window.location.pathname}?room=${clean}`;
}

/**
 * Sanitizes incoming player names (plain text only, zero HTML/control chars).
 */
export function sanitizeName(raw, fallback = 'Player') {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 20);
  return cleaned || fallback;
}

/**
 * Validates strict #RRGGBB hex colors before applying them to 3D materials.
 */
export function sanitizeHexColor(raw, fallback = '#233b66') {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())
    ? raw.trim().toLowerCase()
    : fallback;
}

export function sanitizeStylePayload(raw, fallback = {}) {
  return {
    name: sanitizeName(raw?.name, fallback.name || 'Player'),
    shirtColor: sanitizeHexColor(raw?.shirtColor, fallback.shirtColor || '#efe8da'),
    hairColor: sanitizeHexColor(raw?.hairColor, fallback.hairColor || '#2a201b'),
    skinTone: sanitizeHexColor(raw?.skinTone, fallback.skinTone || '#e8b996'),
    accentColor: sanitizeHexColor(raw?.accentColor, fallback.accentColor || '#233b66'),
  };
}

/**
 * Converts low-level PeerJS / WebRTC errors into plain-English guidance.
 */
export function describePeerError(err) {
  const type = err?.type || '';
  const msg = String(err?.message || '').toLowerCase();

  if (type === 'peer-unavailable' || msg.includes('could not connect to peer')) {
    return 'Room not found — double-check the 6-character code or ask your friend to create a new room.';
  }
  if (type === 'unavailable-id') {
    return 'That room code is already in use — please try creating a new room.';
  }
  if (type === 'network' || type === 'server-error' || type === 'socket-error') {
    return 'Could not reach signaling server. Check your internet connection and retry.';
  }
  if (type === 'webrtc' || msg.includes('ice') || msg.includes('failed')) {
    return 'Mobile network blocked direct P2P connection — try switching Wi-Fi or retrying.';
  }
  if (type === 'disconnected') {
    return 'Connection temporarily interrupted — reconnecting...';
  }
  return err?.message || 'Connection error. Please retry.';
}

export class OnlineMatchManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest' | null
    this.roomCode = null;
    this.myColor = null; // 'w' | 'b' | null
    this.status = 'offline'; // 'offline' | 'connecting' | 'waiting' | 'online' | 'reconnecting' | 'disconnected'
    this.pingTimer = null;
    this.lastPongAt = 0;
    this._destroying = false;
  }

  isActive() {
    return this.role !== null && !this._destroying;
  }

  isConnected() {
    return this.status === 'online' && Boolean(this.conn?.open);
  }

  _setStatus(status, detail = '') {
    this.status = status;
    this.callbacks.onStatusChange?.(status, detail);
  }

  _createPeerInstance(peerId = undefined) {
    const opts = {
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    };
    return peerId ? new Peer(peerId, opts) : new Peer(opts);
  }

  /**
   * Host creates a room (default White) and waits for one opponent.
   */
  createRoom({ hostColor = 'w', existingCode = null } = {}) {
    this.destroy();
    this._destroying = false;
    this.role = 'host';
    this.myColor = hostColor === 'b' ? 'b' : 'w';
    this.roomCode = existingCode ? normalizeRoomCode(existingCode) : generateRoomCode(6);
    this._setStatus('connecting', 'Creating room...');

    const fullId = `${ROOM_PREFIX}${this.roomCode}`;
    try {
      this.peer = this._createPeerInstance(fullId);
    } catch (err) {
      this._setStatus('disconnected', describePeerError(err));
      this.callbacks.onError?.(describePeerError(err));
      return null;
    }

    this.peer.on('open', () => {
      this._setStatus('waiting', 'Waiting for opponent to join...');
      this.callbacks.onRoomReady?.(this.roomCode, buildInviteUrl(this.roomCode));
    });

    this.peer.on('connection', (incomingConn) => {
      // Only allow ONE opponent inside a room (reject extras cleanly)
      if (this.conn && this.conn.open) {
        incomingConn.on('open', () => {
          try {
            incomingConn.send({ type: 'room_full', message: 'Room is already full (2 players connected).' });
          } catch {
            // ignore
          }
          setTimeout(() => incomingConn.close(), 150);
        });
        return;
      }
      this._attachConnection(incomingConn);
    });

    this.peer.on('disconnected', () => {
      if (this._destroying) return;
      this._setStatus('reconnecting', 'Reconnecting...');
      try {
        this.peer.reconnect();
      } catch {
        // ignore
      }
    });

    this.peer.on('error', (err) => {
      if (this._destroying) return;
      if (err?.type === 'unavailable-id' && !existingCode) {
        // Retry automatically with a fresh code once
        this.createRoom({ hostColor });
        return;
      }
      const friendly = describePeerError(err);
      this.callbacks.onError?.(friendly, err?.type);
      if (this.status !== 'online') {
        this._setStatus('disconnected', friendly);
      }
    });

    return this.roomCode;
  }

  /**
   * Guest joins an existing room by its 6-character code (default Black).
   */
  joinRoom(rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 6) {
      this.callbacks.onError?.('Please enter a valid 6-character room code.');
      return false;
    }

    this.destroy();
    this._destroying = false;
    this.role = 'guest';
    this.myColor = 'b';
    this.roomCode = code;
    this._setStatus('connecting', `Connecting to room ${code}...`);

    try {
      this.peer = this._createPeerInstance();
    } catch (err) {
      const friendly = describePeerError(err);
      this._setStatus('disconnected', friendly);
      this.callbacks.onError?.(friendly);
      return false;
    }

    const connectTimeout = setTimeout(() => {
      if (!this.isConnected() && !this._destroying && this.role === 'guest') {
        const msg = 'Mobile network blocked direct P2P connection — try switching Wi-Fi or retrying.';
        this.callbacks.onError?.(msg, 'ice-timeout');
        this._setStatus('disconnected', msg);
      }
    }, 15000);

    this.peer.on('open', () => {
      if (this._destroying) return;
      const targetId = `${ROOM_PREFIX}${this.roomCode}`;
      const conn = this.peer.connect(targetId, {
        reliable: true,
        serialization: 'json',
      });
      this._attachConnection(conn, connectTimeout);
    });

    this.peer.on('disconnected', () => {
      if (this._destroying) return;
      this._setStatus('reconnecting', 'Reconnecting...');
      try {
        this.peer.reconnect();
      } catch {
        // ignore
      }
    });

    this.peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      if (this._destroying) return;
      const friendly = describePeerError(err);
      this.callbacks.onError?.(friendly, err?.type);
      this._setStatus('disconnected', friendly);
    });

    return true;
  }

  _attachConnection(conn, connectTimeout = null) {
    this.conn = conn;

    conn.on('open', () => {
      if (connectTimeout) clearTimeout(connectTimeout);
      this.lastPongAt = Date.now();
      this._setStatus('online', 'Connected');
      this._startHeartbeat();
      this.callbacks.onConnected?.({
        role: this.role,
        roomCode: this.roomCode,
        myColor: this.myColor,
      });
    });

    conn.on('data', (data) => {
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      if (data.type === 'ping') {
        this.send({ type: 'pong', t: data.t });
        return;
      }
      if (data.type === 'pong') {
        this.lastPongAt = Date.now();
        if (this.status === 'reconnecting') {
          this._setStatus('online', 'Connected');
        }
        return;
      }
      if (data.type === 'room_full') {
        const msg = data.message || 'Room is full.';
        this.callbacks.onError?.(msg, 'room-full');
        this.destroy();
        this._setStatus('disconnected', msg);
        return;
      }
      this.lastPongAt = Date.now();
      this.callbacks.onMessage?.(data);
    });

    conn.on('close', () => {
      if (connectTimeout) clearTimeout(connectTimeout);
      this._stopHeartbeat();
      if (this._destroying) return;
      this._setStatus(
        'disconnected',
        this.role === 'host' ? 'Opponent disconnected.' : 'Host disconnected.'
      );
      this.callbacks.onPeerDisconnected?.(this.role === 'host' ? 'guest' : 'host');
    });

    conn.on('error', (err) => {
      if (connectTimeout) clearTimeout(connectTimeout);
      if (this._destroying) return;
      const friendly = describePeerError(err);
      this.callbacks.onError?.(friendly, err?.type);
    });
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (!this.conn || !this.conn.open) return;
      this.send({ type: 'ping', t: Date.now() });
      const silentMs = Date.now() - this.lastPongAt;
      if (silentMs > 12000 && this.status === 'online') {
        this._setStatus('reconnecting', 'Reconnecting...');
      }
    }, 4000);
  }

  _stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(payload) {
    if (!this.conn || !this.conn.open) return false;
    try {
      this.conn.send(payload);
      return true;
    } catch {
      return false;
    }
  }

  setMyColor(color) {
    this.myColor = color === 'b' ? 'b' : 'w';
  }

  /**
   * Attempts lightweight recovery after a player switches phone apps and returns.
   */
  handleVisibilityReturn() {
    if (!this.isActive()) return;
    if (this.peer?.disconnected) {
      try {
        this.peer.reconnect();
      } catch {
        // ignore
      }
    }
    if (this.conn?.open) {
      this.send({ type: 'ping', t: Date.now() });
      if (this.role === 'guest') {
        this.send({ type: 'sync_request' });
      }
    }
  }

  destroy() {
    this._destroying = true;
    this._stopHeartbeat();
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = null;
    this.roomCode = null;
    this.myColor = null;
    this.status = 'offline';
  }
}
