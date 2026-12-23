import { Chess } from 'chess.js';

/**
 * Pure Human-vs-Human chess state controller powered by chess.js v1+ API.
 * Strictly NO AI, NO bot, NO engine, and NO auto-move logic.
 */

export const TIME_CONTROLS = {
  unlimited: { label: 'Unlimited', baseMs: null, incMs: 0 },
  '3+2': { label: '3 + 2', baseMs: 3 * 60 * 1000, incMs: 2 * 1000 },
  '5+0': { label: '5 + 0', baseMs: 5 * 60 * 1000, incMs: 0 },
  '10+0': { label: '10 + 0', baseMs: 10 * 60 * 1000, incMs: 0 },
  '15+10': { label: '15 + 10', baseMs: 15 * 60 * 1000, incMs: 10 * 1000 },
};

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const INITIAL_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

export class ChessGameController {
  constructor() {
    this.chess = new Chess();
    this.playerNames = { w: 'White', b: 'Black' };
    this.timeControlKey = 'unlimited';
    this.clocks = { w: null, b: null };
    this.clockRunning = false;
    this.started = false;
    this.result = null; // { outcome, winner, reason, kicker }

    // 4D Timeline snapshots: index 0 = initial position
    this.timeline = [];
    this.clockHistory = [];
    this._recordSnapshot(null);
  }

  startNewMatch({ whiteName = 'White', blackName = 'Black', timeControlKey = 'unlimited' } = {}) {
    this.chess.reset();
    this.playerNames = {
      w: (whiteName || 'White').trim().slice(0, 20) || 'White',
      b: (blackName || 'Black').trim().slice(0, 20) || 'Black',
    };
    this.timeControlKey = TIME_CONTROLS[timeControlKey] ? timeControlKey : 'unlimited';
    const tc = TIME_CONTROLS[this.timeControlKey];
    this.clocks = { w: tc.baseMs, b: tc.baseMs };
    this.clockRunning = false;
    this.started = true;
    this.result = null;

    this.timeline = [];
    this.clockHistory = [{ w: this.clocks.w, b: this.clocks.b }];
    this._recordSnapshot(null);
  }

  _recordSnapshot(lastMove) {
    this.timeline.push({
      ply: this.timeline.length,
      fen: this.chess.fen(),
      turn: this.chess.turn(),
      lastMove: lastMove ? { ...lastMove } : null,
      inCheck: this.chess.isCheck(),
      checkedKingSquare: this.chess.isCheck() ? this.findKingSquare(this.chess.turn()) : null,
      captured: this.computeCapturedPieces(this.chess),
      material: this.computeMaterialAdvantage(this.chess),
    });
  }

  getTurn() {
    return this.chess.turn();
  }

  getActivePlayerName() {
    return this.playerNames[this.chess.turn()];
  }

  getLegalMovesFrom(square) {
    if (!this.started || this.result) return [];
    return this.chess.moves({ square, verbose: true });
  }

  getPieceAt(square) {
    return this.chess.get(square) || null;
  }

  getBoardMatrix(fen = null) {
    const inst = fen ? new Chess(fen) : this.chess;
    return inst.board();
  }

  findKingSquare(color, chessInstance = this.chess) {
    const board = chessInstance.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === 'k' && piece.color === color) {
          return piece.square;
        }
      }
    }
    return null;
  }

  isPromotionMove(from, to) {
    const moves = this.chess.moves({ square: from, verbose: true });
    return moves.some((m) => m.to === to && Boolean(m.promotion));
  }

  /**
   * Executes a legal human move via chess.js v1+ and returns rich move & rule status metadata.
   */
  makeMove({ from, to, promotion = undefined }) {
    if (!this.started || this.result) return null;

    const prevMover = this.chess.turn();
    let moveObj;
    try {
      moveObj = this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
    if (!moveObj) return null;

    // Apply Fischer increment once a player completes a move
    const tc = TIME_CONTROLS[this.timeControlKey];
    if (tc.baseMs !== null) {
      if (!this.clockRunning) {
        this.clockRunning = true;
      } else if (tc.incMs > 0) {
        this.clocks[prevMover] += tc.incMs;
      }
    }

    this.clockHistory.push({ w: this.clocks.w, b: this.clocks.b });
    this._recordSnapshot(moveObj);

    // Check official chess.js v1+ termination conditions
    if (this.chess.isCheckmate()) {
      const winner = prevMover;
      this.clockRunning = false;
      this.result = {
        outcome: 'checkmate',
        winner,
        kicker: 'CHECKMATE',
        reason: `${this.playerNames[winner]} delivered checkmate to ${this.playerNames[winner === 'w' ? 'b' : 'w']}.`,
      };
    } else if (this.chess.isStalemate()) {
      this.clockRunning = false;
      this.result = {
        outcome: 'draw',
        winner: null,
        kicker: 'STALEMATE',
        reason: 'No legal moves remain — match drawn by stalemate.',
      };
    } else if (this.chess.isThreefoldRepetition()) {
      this.clockRunning = false;
      this.result = {
        outcome: 'draw',
        winner: null,
        kicker: 'THREEFOLD REPETITION',
        reason: 'Same position occurred three times — match drawn.',
      };
    } else if (this.chess.isInsufficientMaterial()) {
      this.clockRunning = false;
      this.result = {
        outcome: 'draw',
        winner: null,
        kicker: 'INSUFFICIENT MATERIAL',
        reason: 'Neither side has sufficient material to checkmate.',
      };
    } else if (this.chess.isDraw()) {
      this.clockRunning = false;
      this.result = {
        outcome: 'draw',
        winner: null,
        kicker: 'DRAW',
        reason: 'Match ended in a draw under official chess rules (50-move rule or draw condition).',
      };
    }

    return {
      move: moveObj,
      inCheck: this.chess.isCheck(),
      checkedKingSquare: this.chess.isCheck() ? this.findKingSquare(this.chess.turn()) : null,
      result: this.result,
      ply: this.timeline.length - 1,
    };
  }

  /**
   * Steps the active player's chess clock by elapsed milliseconds.
   * Returns winner color if a player flags (runs out of time).
   */
  tickClock(dtMs) {
    if (!this.started || !this.clockRunning || this.result) return null;
    const active = this.chess.turn();
    if (this.clocks[active] === null) return null;

    this.clocks[active] = Math.max(0, this.clocks[active] - dtMs);
    if (this.clocks[active] === 0) {
      this.clockRunning = false;
      const winner = active === 'w' ? 'b' : 'w';
      this.result = {
        outcome: 'timeout',
        winner,
        kicker: 'TIME OUT',
        reason: `${this.playerNames[active]} ran out of time. ${this.playerNames[winner]} wins!`,
      };
      return winner;
    }
    return null;
  }

  undoLastMove() {
    if (this.timeline.length <= 1) return null;
    const undone = this.chess.undo();
    if (!undone) return null;

    this.timeline.pop();
    this.clockHistory.pop();
    const prevClocks = this.clockHistory[this.clockHistory.length - 1];
    if (prevClocks) {
      this.clocks = { w: prevClocks.w, b: prevClocks.b };
    }
    if (this.timeline.length <= 1) {
      this.clockRunning = false;
    }
    this.result = null;
    return {
      undone,
      snapshot: this.getLiveSnapshot(),
    };
  }

  resign(color = this.chess.turn()) {
    if (!this.started || this.result) return null;
    const winner = color === 'w' ? 'b' : 'w';
    this.clockRunning = false;
    this.result = {
      outcome: 'resignation',
      winner,
      kicker: 'RESIGNATION',
      reason: `${this.playerNames[color]} resigned. ${this.playerNames[winner]} wins!`,
    };
    return this.result;
  }

  agreeDraw() {
    if (!this.started || this.result) return null;
    this.clockRunning = false;
    this.result = {
      outcome: 'draw',
      winner: null,
      kicker: 'DRAW AGREED',
      reason: 'Both players mutually agreed to a draw.',
    };
    return this.result;
  }

  getHistoryVerbose() {
    return this.chess.history({ verbose: true });
  }

  getLiveSnapshot() {
    return this.timeline[this.timeline.length - 1];
  }

  getSnapshot(ply) {
    const idx = Math.max(0, Math.min(this.timeline.length - 1, ply));
    return this.timeline[idx];
  }

  /**
   * Exports complete serializable state for peer-to-peer state_sync & reconnect recovery.
   */
  exportSyncState() {
    return {
      fen: this.chess.fen(),
      history: this.chess.history({ verbose: true }).map((m) => ({
        from: m.from,
        to: m.to,
        promotion: m.promotion,
      })),
      clocks: { w: this.clocks.w, b: this.clocks.b },
      clockRunning: this.clockRunning,
      timeControlKey: this.timeControlKey,
      playerNames: { w: this.playerNames.w, b: this.playerNames.b },
      result: this.result ? { ...this.result } : null,
      sentAt: Date.now(),
    };
  }

  /**
   * Reconstructs exact board, move history, 4D timeline snapshots, captured pieces,
   * and clocks from an incoming host state_sync packet.
   */
  loadFromSyncState(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const nextTc = TIME_CONTROLS[payload.timeControlKey] ? payload.timeControlKey : 'unlimited';
    this.timeControlKey = nextTc;
    if (payload.playerNames) {
      this.playerNames = {
        w: String(payload.playerNames.w || 'White').slice(0, 20),
        b: String(payload.playerNames.b || 'Black').slice(0, 20),
      };
    }

    const temp = new Chess();
    let replayedOk = true;
    this.timeline = [];
    this.clockHistory = [];
    const baseMs = TIME_CONTROLS[nextTc].baseMs;

    // Reset & replay history so timeline & threefold repetition stay exact
    this.chess.reset();
    this.clocks = { w: baseMs, b: baseMs };
    this.clockHistory.push({ w: this.clocks.w, b: this.clocks.b });
    this._recordSnapshot(null);

    if (Array.isArray(payload.history)) {
      for (const h of payload.history) {
        if (!h?.from || !h?.to) {
          replayedOk = false;
          break;
        }
        try {
          const mv = this.chess.move({ from: h.from, to: h.to, promotion: h.promotion });
          if (!mv) {
            replayedOk = false;
            break;
          }
          this.clockHistory.push({ w: this.clocks.w, b: this.clocks.b });
          this._recordSnapshot(mv);
        } catch {
          replayedOk = false;
          break;
        }
      }
    }

    // Fallback to raw FEN if history replay failed or didn't match
    if ((!replayedOk || (payload.fen && this.chess.fen() !== payload.fen)) && payload.fen) {
      try {
        temp.load(payload.fen);
        this.chess.load(payload.fen);
        this.timeline = [];
        this.clockHistory = [];
        this._recordSnapshot(null);
      } catch {
        return false;
      }
    }

    if (payload.clocks && typeof payload.clocks === 'object') {
      this.clocks = {
        w: payload.clocks.w === null ? null : Math.max(0, Number(payload.clocks.w) || 0),
        b: payload.clocks.b === null ? null : Math.max(0, Number(payload.clocks.b) || 0),
      };
      if (this.clockHistory.length > 0) {
        this.clockHistory[this.clockHistory.length - 1] = { w: this.clocks.w, b: this.clocks.b };
      }
    }
    this.clockRunning = Boolean(payload.clockRunning);
    this.started = true;
    this.result = payload.result ? { ...payload.result } : null;
    return true;
  }

  /**
   * Computes captured pieces for each side directly from the current board state
   * (accounts accurately for promotions as well).
   */
  computeCapturedPieces(chessInstance = this.chess) {
    const remaining = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    };
    const board = chessInstance.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece) remaining[piece.color][piece.type]++;
      }
    }

    const order = ['q', 'r', 'b', 'n', 'p'];
    const capturedByWhite = []; // black pieces missing
    const capturedByBlack = []; // white pieces missing

    for (const t of order) {
      const missingB = Math.max(0, INITIAL_COUNTS[t] - remaining.b[t]);
      const missingW = Math.max(0, INITIAL_COUNTS[t] - remaining.w[t]);
      for (let i = 0; i < missingB; i++) capturedByWhite.push(t);
      for (let i = 0; i < missingW; i++) capturedByBlack.push(t);
    }

    return { w: capturedByWhite, b: capturedByBlack };
  }

  computeMaterialAdvantage(chessInstance = this.chess) {
    let scoreW = 0;
    let scoreB = 0;
    const board = chessInstance.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (!piece) continue;
        if (piece.color === 'w') scoreW += PIECE_VALUES[piece.type];
        else scoreB += PIECE_VALUES[piece.type];
      }
    }
    const diff = scoreW - scoreB;
    return {
      w: diff > 0 ? diff : 0,
      b: diff < 0 ? -diff : 0,
      diff,
    };
  }
}
