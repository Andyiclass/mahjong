import { Peer } from 'peerjs';
import { Match, DEFAULT_RULES, sanitizeRules } from '../../server/src/game.js';
import { botAct, suggestCharlestonTiles } from '../../server/src/ai.js';
import { randBelow } from '../../server/src/tiles.js';

const PEER_PREFIX = 'hkmj-2026-room-';
const SNAP_KEY = 'mj_host_snapshot_v1';
const BOT_NAMES = ['電腦·阿發', '電腦·雀神', '電腦·大三元', '電腦·清一色'];
const BOT_DELAY = () => 950 + Math.floor(Math.random() * 350);
const DICE_BOT_DELAY = 1600;
const DICE_TIME_LIMIT = 12;
const CHARLESTON_TIME_LIMIT = 25;
export const NEXT_HAND_LIMIT_MS = 30_000;  // 結算視窗 30 秒未選繼續即自動離場
export const RECONNECT_WINDOW_MS = 60_000; // 斷線 60 秒內可重連，逾 60 秒禁止重連舊局

const PEER_OPTS = {
  secure: true,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[randBelow(chars.length)]).join('');
}

class P2PHostRoom {
  constructor(id, onHostState, onHostAutoLeft) {
    this.id = id;
    this.onHostState = onHostState;
    this.onHostAutoLeft = onHostAutoLeft;
    this.players = []; // { id, name, isBot, connected, seat, disconnectedAt, reconnectDeadline }
    this.conns = new Map();
    this.expireTimers = new Map();
    this.expiredIds = new Set();
    this.hostId = null;
    this.rules = { ...DEFAULT_RULES };
    this.status = 'lobby';
    this.match = null;
    this.ready = new Set();
    this.timer = null;
    this.botTimer = null;
    this.deadline = null;
    this.p2pStatus = 'connecting';
  }

  toSnapshot() {
    return {
      id: this.id,
      hostId: this.hostId,
      rules: this.rules,
      status: this.status,
      players: this.players,
      expiredIds: [...this.expiredIds],
      ready: [...this.ready],
      match: this.match ? this.match.toJSON() : null,
      savedAt: Date.now(),
    };
  }

  static fromSnapshot(snap, onHostState, onHostAutoLeft) {
    const r = new P2PHostRoom(snap.id, onHostState, onHostAutoLeft);
    r.hostId = snap.hostId;
    r.rules = sanitizeRules(snap.rules);
    r.status = snap.status || 'lobby';
    r.expiredIds = new Set(snap.expiredIds || []);
    const now = Date.now();
    r.players = (snap.players || []).map((p) => {
      const isOnline = p.isBot || p.id === snap.hostId;
      return {
        ...p,
        connected: isOnline,
        disconnectedAt: isOnline ? null : (p.disconnectedAt || now),
        reconnectDeadline: isOnline ? null : ((p.disconnectedAt || now) + RECONNECT_WINDOW_MS),
      };
    });
    r.ready = new Set(snap.ready || []);
    if (snap.match) r.match = Match.fromJSON(snap.match);
    // 為等待重連中的遠端玩家啟動剩餘的 60 秒接管計時器
    for (const p of r.players) {
      if (!p.isBot && !p.connected) r.scheduleExpire(p);
    }
    return r;
  }

  saveSnapshot() {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(this.toSnapshot()));
    } catch { /* ignore quota */ }
  }

  clearExpireTimer(playerId) {
    const t = this.expireTimers.get(playerId);
    if (t) {
      clearTimeout(t);
      this.expireTimers.delete(playerId);
    }
  }

  scheduleExpire(p) {
    this.clearExpireTimer(p.id);
    const remain = Math.max(0, (p.reconnectDeadline || Date.now() + RECONNECT_WINDOW_MS) - Date.now());
    const pid = p.id;
    const t = setTimeout(() => {
      this.expireTimers.delete(pid);
      const cur = this.byId(pid);
      if (cur && !cur.isBot && !cur.connected) {
        this.convertPlayerToBot(cur, 'AI接管');
        if (this.match?.hand?.phase === 'end') this.checkReadyAdvance();
        this.afterChange();
      }
    }, remain);
    this.expireTimers.set(pid, t);
  }

  convertPlayerToBot(p, tag = 'AI接管') {
    if (!p || p.isBot) return;
    const oldId = p.id;
    this.clearExpireTimer(oldId);
    this.expiredIds.add(oldId);
    const conn = this.conns.get(oldId);
    if (conn) {
      this.conns.delete(oldId);
      try { conn.close(); } catch { /* ignore */ }
    }
    p.id = `bot-takeover-${this.id}-${p.seat}-${Date.now()}`;
    p.isBot = true;
    p.connected = true;
    p.disconnectedAt = null;
    p.reconnectDeadline = null;
    if (!p.name.includes('AI') && !p.name.includes('電腦')) {
      p.name = `${p.name.slice(0, 7)}(${tag})`;
    }
  }

  freeSeat() {
    for (let s = 0; s < 4; s++) if (!this.players.some((p) => p.seat === s)) return s;
    return -1;
  }
  bySeat(s) { return this.players.find((p) => p.seat === s); }
  byId(id) { return this.players.find((p) => p.id === id); }

  join(playerId, name) {
    if (this.expiredIds.has(playerId)) {
      const err = new Error('斷線超過 60 秒或已離開牌局，請重新建立新房間');
      err.expired = true;
      throw err;
    }
    const existing = this.byId(playerId);
    if (existing) {
      if (existing.disconnectedAt && Date.now() - existing.disconnectedAt > RECONNECT_WINDOW_MS) {
        this.convertPlayerToBot(existing, 'AI接管');
        const err = new Error('斷線已超過 60 秒，原座位已由 AI 接管，請重新建立房間');
        err.expired = true;
        throw err;
      }
      this.clearExpireTimer(playerId);
      existing.connected = true;
      existing.disconnectedAt = null;
      existing.reconnectDeadline = null;
      if (name) existing.name = String(name).slice(0, 12);
      return existing;
    }
    if (this.status !== 'lobby') {
      const err = new Error('牌局已開始，無法中途加入');
      err.expired = true;
      throw err;
    }
    const seat = this.freeSeat();
    if (seat < 0) throw new Error('房間已滿');
    const p = {
      id: playerId,
      name: String(name || '玩家').slice(0, 12),
      isBot: false,
      connected: true,
      seat,
      disconnectedAt: null,
      reconnectDeadline: null,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = playerId;
    return p;
  }

  attachConn(playerId, conn) {
    const prev = this.conns.get(playerId);
    if (prev && prev !== conn) {
      try { prev.close(); } catch { /* ignore */ }
    }
    this.conns.set(playerId, conn);
  }

  addBot() {
    if (this.status !== 'lobby') throw new Error('牌局已開始');
    const seat = this.freeSeat();
    if (seat < 0) throw new Error('房間已滿');
    const used = new Set(this.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || `電腦${seat}`;
    this.players.push({ id: `bot-${this.id}-${seat}-${Date.now()}`, name, isBot: true, connected: true, seat });
  }

  removePlayer(byId, targetId) {
    if (this.status !== 'lobby') {
      if (byId !== targetId) throw new Error('牌局中不可踢出玩家');
      const p = this.byId(targetId);
      if (p) {
        this.convertPlayerToBot(p, '離場AI');
        if (this.match?.hand?.phase === 'end') this.checkReadyAdvance();
      }
      return;
    }
    if (byId !== this.hostId && byId !== targetId) throw new Error('只有房主可以移除玩家');
    this.clearExpireTimer(targetId);
    const conn = this.conns.get(targetId);
    if (conn) {
      try { conn.send({ type: 'kicked' }); conn.close(); } catch { /* ignore */ }
      this.conns.delete(targetId);
    }
    this.players = this.players.filter((p) => p.id !== targetId);
  }

  updateRules(byId, rules) {
    if (byId !== this.hostId) throw new Error('只有房主可以修改規則');
    if (this.status !== 'lobby') throw new Error('牌局已開始');
    this.rules = sanitizeRules({ ...this.rules, ...rules });
  }

  start(byId) {
    if (byId !== this.hostId) throw new Error('只有房主可以開始');
    if (this.players.length !== 4) throw new Error('需要四位玩家（可加入電腦）');
    this.match = new Match(this.rules, { interactiveDice: true });
    this.match.startHand();
    this.status = 'playing';
    this.ready.clear();
  }

  backToLobby(byId) {
    if (byId !== this.hostId) throw new Error('只有房主可以操作');
    this.status = 'lobby';
    this.match = null;
  }

  setConnected(playerId, connected) {
    const p = this.byId(playerId);
    if (!p || p.isBot) return;
    if (connected) {
      this.clearExpireTimer(playerId);
      p.connected = true;
      p.disconnectedAt = null;
      p.reconnectDeadline = null;
      return;
    }
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.reconnectDeadline = p.disconnectedAt + RECONNECT_WINDOW_MS;
    this.scheduleExpire(p);
  }

  action(playerId, a) {
    const p = this.byId(playerId);
    if (!p || !this.match) throw new Error('不在牌局中');
    const h = this.match.hand;
    const s = p.seat;
    switch (a.type) {
      case 'roll': h.rollDice(s); break;
      case 'charleston': h.submitCharleston(s, a.tiles); break;
      case 'swap_joker': h.swapJoker(s, a.targetSeat, a.meldIdx); break;
      case 'discard': h.discard(s, a.tile, !!a.riichi); break;
      case 'zimo': h.zimo(s); break;
      case 'kong': h.declareKong(s, a.tile); break;
      case 'respond': h.respond(s, a.action, a.tiles); break;
      case 'ready': this.markReady(s); break;
      default: throw new Error('未知動作');
    }
  }

  markReady(s) {
    const h = this.match?.hand;
    if (!h || h.phase !== 'end') return;
    this.ready.add(s);
    this.checkReadyAdvance();
  }

  checkReadyAdvance() {
    const humans = this.players.filter((p) => !p.isBot);
    if (humans.length === 0) return;
    if (humans.every((p) => this.ready.has(p.seat))) this.advanceHand();
  }

  handleNextHandTimeout() {
    const h = this.match?.hand;
    if (!h || h.phase !== 'end') return;
    const hostPlayer = this.byId(this.hostId);
    // 若房主自己 30 秒未選繼續：通知所有訪客並讓房主自動離場
    if (hostPlayer && !this.ready.has(hostPlayer.seat)) {
      for (const conn of this.conns.values()) {
        try { conn.send({ type: 'auto_left', reason: '房主逾時未繼續，房間已關閉' }); } catch { /* ignore */ }
      }
      this.onHostAutoLeft?.('30 秒內未選擇繼續下一局，已自動離場');
      return;
    }

    const unreadyGuests = this.players.filter((p) => !p.isBot && p.id !== this.hostId && !this.ready.has(p.seat));
    for (const p of unreadyGuests) {
      const conn = this.conns.get(p.id);
      if (conn) {
        try { conn.send({ type: 'auto_left', reason: '30 秒內未選擇繼續下一局，已自動離場' }); } catch { /* ignore */ }
      }
      this.convertPlayerToBot(p, '離場AI');
    }
    this.advanceHand();
    this.afterChange();
  }

  advanceHand() {
    this.ready.clear();
    if (this.match.over) { this.status = 'ended'; return; }
    this.match.nextHand();
  }

  pendingSeats() {
    const h = this.match?.hand;
    if (!h) return [];
    if (h.phase === 'dice_dealer' || h.phase === 'dice_wall') return [h.turn];
    if (h.phase === 'charleston') return [0, 1, 2, 3].filter((s) => !h.charlestonPicks[s]);
    if (h.phase === 'discard') return [h.turn];
    if (h.phase === 'claim') return Object.keys(h.claim.opts).map(Number).filter((s) => !h.claim.responses[s]);
    return [];
  }

  afterChange() {
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    this.deadline = null;
    if (this.status === 'playing' && this.match) {
      const h = this.match.hand;
      const isDice = h.phase === 'dice_dealer' || h.phase === 'dice_wall';
      const isCharleston = h.phase === 'charleston';
      const pending = this.pendingSeats();

      // 斷線玩家立即由 AI 自動接管代打，確保在線玩家流暢繼續遊玩！
      const onlineHumans = pending.map((s) => this.bySeat(s)).filter((p) => p && !p.isBot && p.connected);
      const aiControlled = pending.filter((s) => {
        const pl = this.bySeat(s);
        return pl && (pl.isBot || !pl.connected);
      });

      if (aiControlled.length) {
        const delay = isDice ? DICE_BOT_DELAY : BOT_DELAY();
        this.botTimer = setTimeout(() => {
          for (const s of aiControlled) { try { botAct(h, s); } catch { /* stale */ } }
          this.afterChange();
        }, delay);
      }

      const limit = isDice ? DICE_TIME_LIMIT : isCharleston ? CHARLESTON_TIME_LIMIT : this.rules.timeLimit;
      if (onlineHumans.length && limit) {
        this.deadline = Date.now() + limit * 1000;
        this.timer = setTimeout(() => this.timeout(), limit * 1000 + 300);
      }

      if (h.phase === 'end') {
        this.deadline = Date.now() + NEXT_HAND_LIMIT_MS;
        this.timer = setTimeout(() => {
          if (h.phase === 'end' && this.match?.hand === h) this.handleNextHandTimeout();
        }, NEXT_HAND_LIMIT_MS);
      }
    }
    this.saveSnapshot();
    this.broadcast();
  }

  timeout() {
    const h = this.match?.hand;
    if (!h) return;
    try {
      if (h.phase === 'dice_dealer' || h.phase === 'dice_wall') {
        h.rollDice(h.turn);
      } else if (h.phase === 'charleston') {
        for (const s of this.pendingSeats()) {
          if (h.phase === 'charleston' && !h.charlestonPicks[s]) {
            h.submitCharleston(s, suggestCharlestonTiles(h.p[s].hand));
          }
        }
      } else if (h.phase === 'discard') {
        const s = h.turn;
        const sa = h.selfActions(s);
        if (sa.zimo) h.zimo(s);
        else h.discard(s, h.lastDraw && h.p[s].hand.includes(h.lastDraw) ? h.lastDraw : h.p[s].hand[h.p[s].hand.length - 1]);
      } else if (h.phase === 'claim') {
        for (const s of this.pendingSeats()) if (h.phase === 'claim') h.respond(s, 'pass');
      }
    } catch (e) { console.error('timeout error', e); }
    this.afterChange();
  }

  publicRoom() {
    return {
      id: this.id,
      hostId: this.hostId,
      status: this.status,
      p2pStatus: this.p2pStatus,
      rules: this.rules,
      players: this.players.map(({ id, name, isBot, connected, seat, reconnectDeadline }) => ({
        id, name, isBot, connected, seat, reconnectDeadline,
      })),
      ready: [...this.ready],
      history: this.match?.history || [],
      finalScores: this.match?.scores || null,
    };
  }

  stateFor(p) {
    return {
      room: this.publicRoom(),
      you: { id: p.id, seat: p.seat },
      game: this.match ? this.match.hand.view(p.seat) : null,
      timeLeft: this.deadline ? Math.max(0, this.deadline - Date.now()) : null,
    };
  }

  broadcast() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (p.id === this.hostId) {
        this.onHostState?.(this.stateFor(p));
      } else if (p.connected) {
        const conn = this.conns.get(p.id);
        if (conn?.open) {
          try { conn.send({ type: 'state', state: this.stateFor(p) }); } catch { /* ignore */ }
        }
      }
    }
  }

  destroy() {
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    for (const t of this.expireTimers.values()) clearTimeout(t);
    this.expireTimers.clear();
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.conns.clear();
  }
}

export function createP2PTransport() {
  const listeners = { connect: new Set(), disconnect: new Set(), state: new Set(), auto_left: new Set() };
  const fire = (ev, arg) => listeners[ev]?.forEach((fn) => fn(arg));

  let hostRoom = null;
  let hostPeer = null;
  let guestPeer = null;
  let guestConn = null;
  let guestInfo = null;
  let disconnectedSince = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let reqSeq = 0;
  const pendingReqs = new Map();

  const transport = {
    connected: true,
    mode: 'p2p',
    on(ev, fn) { listeners[ev]?.add(fn); },
    off(ev, fn) { listeners[ev]?.delete(fn); },
  };

  const setConnected = (val) => {
    if (val) disconnectedSince = null;
    else if (!disconnectedSince) disconnectedSince = Date.now();
    if (transport.connected === val) return;
    transport.connected = val;
    fire(val ? 'connect' : 'disconnect');
  };

  function cleanupAll(clearSnap = false) {
    clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    reconnectTimer = null;
    pingTimer = null;
    disconnectedSince = null;
    for (const [, p] of pendingReqs) p.resolve({ ok: false, error: '連線已關閉' });
    pendingReqs.clear();
    if (hostRoom) { hostRoom.destroy(); hostRoom = null; }
    if (hostPeer) { try { hostPeer.destroy(); } catch { /* ignore */ } hostPeer = null; }
    if (guestConn) { try { guestConn.close(); } catch { /* ignore */ } guestConn = null; }
    if (guestPeer) { try { guestPeer.destroy(); } catch { /* ignore */ } guestPeer = null; }
    guestInfo = null;
    if (clearSnap) {
      try { localStorage.removeItem(SNAP_KEY); } catch { /* ignore */ }
    }
  }

  function handleHostAutoLeft(reason) {
    cleanupAll(true);
    setConnected(true);
    fire('auto_left', { reason });
  }

  function handleHostEvent(pid, event, payload = {}) {
    if (!hostRoom) throw new Error('房間不存在');
    switch (event) {
      case 'add_bot': hostRoom.addBot(); break;
      case 'remove_player': hostRoom.removePlayer(pid, payload.targetId); break;
      case 'update_rules': hostRoom.updateRules(pid, payload.rules); break;
      case 'start_game': hostRoom.start(pid); break;
      case 'back_to_lobby': hostRoom.backToLobby(pid); break;
      case 'action': hostRoom.action(pid, payload); break;
      case 'leave_room':
        hostRoom.removePlayer(pid, pid);
        break;
      default: throw new Error('未知指令');
    }
    hostRoom.afterChange();
  }

  function wireIncomingConn(conn) {
    conn.on('data', (msg) => {
      if (!msg || !hostRoom) return;
      if (msg.type === 'ping') {
        try { conn.send({ type: 'pong' }); } catch { /* ignore */ }
        return;
      }
      if (msg.type === 'req') {
        const { reqId, event, payload } = msg;
        try {
          if (event === 'join_room') {
            const p = hostRoom.join(payload.playerId, payload.name);
            conn.playerId = p.id;
            hostRoom.attachConn(p.id, conn);
            conn.send({ type: 'ack', reqId, res: { ok: true, roomId: hostRoom.id } });
            hostRoom.afterChange();
            return;
          }
          if (!conn.playerId) throw new Error('尚未加入房間');
          const pid = conn.playerId;
          if (event === 'leave_room') conn.voluntaryLeave = true;
          handleHostEvent(pid, event, payload);
          conn.send({ type: 'ack', reqId, res: { ok: true } });
        } catch (e) {
          try {
            conn.send({ type: 'ack', reqId, res: { ok: false, error: e.message, expired: !!e.expired } });
          } catch { /* ignore */ }
        }
      }
    });
    const onDrop = () => {
      if (!hostRoom || !conn.playerId || conn.voluntaryLeave) return;
      if (hostRoom.conns.get(conn.playerId) === conn) {
        hostRoom.conns.delete(conn.playerId);
        hostRoom.setConnected(conn.playerId, false);
        hostRoom.afterChange();
      }
    };
    conn.on('close', onDrop);
    conn.on('error', onDrop);
  }

  function bindHostPeer(room, fixedCode, attempt = 0) {
    const peerId = PEER_PREFIX + fixedCode;
    return new Promise((resolve) => {
      let settled = false;
      const peer = new Peer(peerId, PEER_OPTS);
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        room.p2pStatus = 'offline';
        room.broadcast();
        resolve({ ok: true, offline: true });
      }, 6000);

      peer.on('open', () => {
        clearTimeout(timer);
        hostPeer = peer;
        room.p2pStatus = 'online';
        room.broadcast();
        if (!settled) { settled = true; resolve({ ok: true }); }
      });

      peer.on('connection', (conn) => wireIncomingConn(conn));

      peer.on('disconnected', () => {
        if (!peer.destroyed) {
          try { peer.reconnect(); } catch { /* ignore */ }
        }
      });

      peer.on('error', (err) => {
        if (!settled && err?.type === 'unavailable-id') {
          clearTimeout(timer);
          settled = true;
          try { peer.destroy(); } catch { /* ignore */ }
          resolve({ ok: false, unavailable: true, attempt });
        }
      });
    });
  }

  async function createHostRoom({ playerId, name, rules }) {
    if (!playerId || !name) return { ok: false, error: '請輸入暱稱' };
    cleanupAll(true);
    setConnected(true);

    for (let tries = 0; tries < 5; tries++) {
      const code = genRoomCode();
      const room = new P2PHostRoom(code, (st) => fire('state', st), handleHostAutoLeft);
      room.join(playerId, name);
      if (rules) room.updateRules(playerId, rules);
      hostRoom = room;
      const res = await bindHostPeer(room, code, tries);
      if (res.ok) {
        room.afterChange();
        return { ok: true, roomId: code };
      }
      room.destroy();
      hostRoom = null;
    }
    return { ok: false, error: '無法建立點對點房間，請稍後再試' };
  }

  async function restoreHostRoom(snap, playerId, name) {
    cleanupAll(false);
    setConnected(true);
    const room = P2PHostRoom.fromSnapshot(snap, (st) => fire('state', st), handleHostAutoLeft);
    room.join(playerId, name);
    hostRoom = room;
    room.afterChange();

    (async () => {
      for (let i = 0; i < 6; i++) {
        if (hostRoom !== room) return;
        const r = await bindHostPeer(room, snap.id, i);
        if (r.ok) return;
        await new Promise((res) => setTimeout(res, 1300));
      }
    })();

    return { ok: true, roomId: snap.id };
  }

  function sendGuestReq(event, payload = {}, timeoutMs = 8000) {
    return new Promise((resolve) => {
      if (!guestConn || !guestConn.open) {
        resolve({ ok: false, error: '尚未連線至房主' });
        return;
      }
      const reqId = ++reqSeq;
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        resolve({ ok: false, error: '連線逾時' });
      }, timeoutMs);
      pendingReqs.set(reqId, {
        resolve: (res) => { clearTimeout(timer); resolve(res); },
      });
      try {
        guestConn.send({ type: 'req', reqId, event, payload });
      } catch {
        clearTimeout(timer);
        pendingReqs.delete(reqId);
        resolve({ ok: false, error: '傳送失敗' });
      }
    });
  }

  function scheduleGuestReconnect() {
    if (!guestInfo || reconnectTimer) return;
    setConnected(false);
    // 斷線超過 60 秒即放棄自動重連，要求重新開房
    if (disconnectedSince && Date.now() - disconnectedSince > RECONNECT_WINDOW_MS) {
      cleanupAll(false);
      setConnected(true);
      fire('auto_left', { reason: '中斷連線已超過 60 秒，原座位已交由 AI 接管，請重新建立或加入新房間。' });
      return;
    }
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (!guestInfo) return;
      if (disconnectedSince && Date.now() - disconnectedSince > RECONNECT_WINDOW_MS) {
        cleanupAll(false);
        setConnected(true);
        fire('auto_left', { reason: '中斷連線已超過 60 秒，原座位已交由 AI 接管，請重新建立或加入新房間。' });
        return;
      }
      const res = await connectAsGuest(guestInfo, true);
      if (res.expired) {
        cleanupAll(false);
        setConnected(true);
        fire('auto_left', { reason: res.error || '斷線已超過 60 秒，請重新建立新房間。' });
        return;
      }
      if (!res.ok && guestInfo) scheduleGuestReconnect();
    }, 2400);
  }

  function connectAsGuest({ roomId, playerId, name }, isReconnect = false) {
    const code = String(roomId || '').toUpperCase();
    if (!code || !name) return Promise.resolve({ ok: false, error: '請輸入暱稱與房間代碼' });

    if (!isReconnect) cleanupAll(false);
    else {
      if (guestConn) { try { guestConn.close(); } catch { /* ignore */ } guestConn = null; }
      if (guestPeer) { try { guestPeer.destroy(); } catch { /* ignore */ } guestPeer = null; }
    }
    guestInfo = { roomId: code, playerId, name };

    return new Promise((resolve) => {
      let settled = false;
      const done = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(overallTimer);
        resolve(res);
      };

      const peer = new Peer(PEER_OPTS);
      guestPeer = peer;

      const overallTimer = setTimeout(() => {
        done({ ok: false, error: `連線房間 ${code} 逾時，請確認房主網頁仍開啟中` });
      }, 9000);

      peer.on('error', (err) => {
        if (err?.type === 'peer-unavailable') {
          if (!isReconnect) guestInfo = null;
          done({ ok: false, error: `找不到房間 ${code}（房主可能已離開或關閉網頁）` });
        } else if (!settled) {
          done({ ok: false, error: `連線失敗 (${err?.type || 'network'})` });
        }
      });

      peer.on('open', () => {
        if (guestPeer !== peer) return;
        const conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
        guestConn = conn;

        conn.on('open', async () => {
          const ack = await sendGuestReq('join_room', { roomId: code, playerId, name }, 7000);
          if (!ack.ok) {
            guestInfo = null;
            try { conn.close(); peer.destroy(); } catch { /* ignore */ }
            done(ack);
            return;
          }
          setConnected(true);
          clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            if (conn.open) {
              try { conn.send({ type: 'ping' }); } catch { /* ignore */ }
            }
          }, 5000);
          done(ack);
        });

        conn.on('data', (msg) => {
          if (!msg) return;
          if (msg.type === 'ack') {
            const p = pendingReqs.get(msg.reqId);
            if (p) { pendingReqs.delete(msg.reqId); p.resolve(msg.res); }
          } else if (msg.type === 'state') {
            setConnected(true);
            fire('state', msg.state);
          } else if (msg.type === 'kicked' || msg.type === 'auto_left') {
            const reason = msg.reason || '已離開房間';
            cleanupAll(false);
            setConnected(true);
            fire('auto_left', { reason });
          }
        });

        const onLost = () => {
          if (guestConn !== conn) return;
          guestConn = null;
          if (guestInfo && settled) scheduleGuestReconnect();
        };
        conn.on('close', onLost);
        conn.on('error', onLost);
      });
    });
  }

  async function emit(event, payload = {}) {
    try {
      if (event === 'create_room') return await createHostRoom(payload);

      if (event === 'join_room') {
        const code = String(payload.roomId || '').toUpperCase();
        // 房主重新整理：僅限中斷連線 60 秒內可還原原牌局！超過 60 秒即清除快照，需重新建立房間
        try {
          const raw = localStorage.getItem(SNAP_KEY);
          if (raw) {
            const snap = JSON.parse(raw);
            if (snap?.id === code && snap?.hostId === payload.playerId) {
              const lastTs = Number(localStorage.getItem('mj_last_active_ts') || snap.savedAt || 0);
              if (Date.now() - lastTs <= RECONNECT_WINDOW_MS) {
                return await restoreHostRoom(snap, payload.playerId, payload.name);
              }
              localStorage.removeItem(SNAP_KEY);
              return { ok: false, expired: true, error: '中斷連線已超過 60 秒，請重新建立新房間' };
            }
          }
        } catch { /* ignore corrupt snapshot */ }
        return await connectAsGuest(payload, false);
      }

      if (event === 'leave_room') {
        if (hostRoom) {
          for (const conn of hostRoom.conns.values()) {
            try { conn.send({ type: 'auto_left', reason: '房主已離開房間' }); } catch { /* ignore */ }
          }
          cleanupAll(true);
          return { ok: true };
        }
        if (guestConn?.open) await sendGuestReq('leave_room', {}, 1500);
        cleanupAll(false);
        setConnected(true);
        return { ok: true };
      }

      if (hostRoom) {
        handleHostEvent(hostRoom.hostId, event, payload);
        return { ok: true };
      }
      return await sendGuestReq(event, payload);
    } catch (e) {
      return { ok: false, error: e.message || '操作失敗' };
    }
  }

  return { socket: transport, emit };
}
