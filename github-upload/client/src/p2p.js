import { Peer } from 'peerjs';
import { Match, DEFAULT_RULES, sanitizeRules } from '../../server/src/game.js';
import { botAct } from '../../server/src/ai.js';
import { randBelow } from '../../server/src/tiles.js';

const PEER_PREFIX = 'hkmj-2026-room-';
const SNAP_KEY = 'mj_host_snapshot_v1';
const BOT_NAMES = ['電腦·阿發', '電腦·雀神', '電腦·大三元', '電腦·清一色'];
const BOT_DELAY = 700;
const DICE_BOT_DELAY = 1600;
const DICE_TIME_LIMIT = 12;
const OFFLINE_LIMIT = 10;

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
  constructor(id, onHostState) {
    this.id = id;
    this.onHostState = onHostState;
    this.players = []; // { id, name, isBot, connected, seat }
    this.conns = new Map(); // playerId -> DataConnection
    this.hostId = null;
    this.rules = { ...DEFAULT_RULES };
    this.status = 'lobby';
    this.match = null;
    this.ready = new Set();
    this.timer = null;
    this.botTimer = null;
    this.deadline = null;
    this.p2pStatus = 'connecting'; // 'connecting' | 'online' | 'offline'
  }

  toSnapshot() {
    return {
      id: this.id,
      hostId: this.hostId,
      rules: this.rules,
      status: this.status,
      players: this.players,
      ready: [...this.ready],
      match: this.match ? this.match.toJSON() : null,
      savedAt: Date.now(),
    };
  }

  static fromSnapshot(snap, onHostState) {
    const r = new P2PHostRoom(snap.id, onHostState);
    r.hostId = snap.hostId;
    r.rules = sanitizeRules(snap.rules);
    r.status = snap.status || 'lobby';
    r.players = (snap.players || []).map((p) => ({
      ...p,
      connected: p.isBot || p.id === snap.hostId,
    }));
    r.ready = new Set(snap.ready || []);
    if (snap.match) r.match = Match.fromJSON(snap.match);
    return r;
  }

  saveSnapshot() {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(this.toSnapshot()));
    } catch { /* ignore quota */ }
  }

  freeSeat() {
    for (let s = 0; s < 4; s++) if (!this.players.some((p) => p.seat === s)) return s;
    return -1;
  }
  bySeat(s) { return this.players.find((p) => p.seat === s); }
  byId(id) { return this.players.find((p) => p.id === id); }

  join(playerId, name) {
    const existing = this.byId(playerId);
    if (existing) {
      existing.connected = true;
      if (name) existing.name = String(name).slice(0, 12);
      return existing;
    }
    if (this.status !== 'lobby') throw new Error('牌局已開始，無法加入');
    const seat = this.freeSeat();
    if (seat < 0) throw new Error('房間已滿');
    const p = { id: playerId, name: String(name || '玩家').slice(0, 12), isBot: false, connected: true, seat };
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
    if (this.status !== 'lobby') throw new Error('牌局已開始');
    if (byId !== this.hostId && byId !== targetId) throw new Error('只有房主可以移除玩家');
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
    if (p) p.connected = connected;
  }

  action(playerId, a) {
    const p = this.byId(playerId);
    if (!p || !this.match) throw new Error('不在牌局中');
    const h = this.match.hand;
    const s = p.seat;
    switch (a.type) {
      case 'roll': h.rollDice(s); break;
      case 'discard': h.discard(s, a.tile); break;
      case 'zimo': h.zimo(s); break;
      case 'kong': h.declareKong(s, a.tile); break;
      case 'respond': h.respond(s, a.action, a.tiles); break;
      case 'ready': this.markReady(s); break;
      default: throw new Error('未知動作');
    }
  }

  markReady(s) {
    const h = this.match.hand;
    if (h.phase !== 'end') return;
    this.ready.add(s);
    const allReady = this.players.every((p) => p.isBot || !p.connected || this.ready.has(p.seat));
    if (allReady) this.advanceHand();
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
      const pending = this.pendingSeats();
      const humans = pending.map((s) => this.bySeat(s)).filter((p) => !p.isBot);
      const bots = pending.filter((s) => this.bySeat(s).isBot);
      if (bots.length) {
        const delay = isDice ? DICE_BOT_DELAY : BOT_DELAY;
        this.botTimer = setTimeout(() => {
          for (const s of bots) { try { botAct(h, s); } catch { /* stale */ } }
          this.afterChange();
        }, delay);
      }
      let limit = isDice ? DICE_TIME_LIMIT : this.rules.timeLimit;
      if (humans.length && humans.every((p) => !p.connected)) limit = limit ? Math.min(limit, OFFLINE_LIMIT) : OFFLINE_LIMIT;
      if (humans.length && limit) {
        this.deadline = Date.now() + limit * 1000;
        this.timer = setTimeout(() => this.timeout(), limit * 1000 + 300);
      }
      if (h.phase === 'end') {
        this.deadline = Date.now() + 30000;
        this.timer = setTimeout(() => {
          if (h.phase === 'end' && this.match?.hand === h) {
            this.advanceHand();
            this.afterChange();
          }
        }, 30000);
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
      players: this.players.map(({ id, name, isBot, connected, seat }) => ({ id, name, isBot, connected, seat })),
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
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.conns.clear();
  }
}

export function createP2PTransport() {
  const listeners = { connect: new Set(), disconnect: new Set(), state: new Set() };
  const fire = (ev, arg) => listeners[ev]?.forEach((fn) => fn(arg));

  let hostRoom = null;
  let hostPeer = null;
  let guestPeer = null;
  let guestConn = null;
  let guestInfo = null; // { roomId, playerId, name }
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
    if (transport.connected === val) return;
    transport.connected = val;
    fire(val ? 'connect' : 'disconnect');
  };

  function cleanupAll(clearSnap = false) {
    clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    reconnectTimer = null;
    pingTimer = null;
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
        if (hostRoom.status === 'lobby') hostRoom.removePlayer(pid, pid);
        else hostRoom.setConnected(pid, false);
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
          handleHostEvent(conn.playerId, event, payload);
          conn.send({ type: 'ack', reqId, res: { ok: true } });
        } catch (e) {
          try { conn.send({ type: 'ack', reqId, res: { ok: false, error: e.message } }); } catch { /* ignore */ }
        }
      }
    });
    const onDrop = () => {
      if (!hostRoom || !conn.playerId) return;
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
      const room = new P2PHostRoom(code, (st) => fire('state', st));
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
    const room = P2PHostRoom.fromSnapshot(snap, (st) => fire('state', st));
    room.join(playerId, name);
    hostRoom = room;
    room.afterChange();

    // 重新整理後舊 Peer ID 可能需 1-3 秒才在信令伺服器釋放，背景重試綁定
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
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (!guestInfo) return;
      const res = await connectAsGuest(guestInfo, true);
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
      }, 10000);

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
          } else if (msg.type === 'kicked') {
            cleanupAll(false);
            fire('state', null);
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
        // 若此玩家正是該房間的房主（例如重新整理網頁），直接還原房主狀態
        try {
          const raw = localStorage.getItem(SNAP_KEY);
          if (raw) {
            const snap = JSON.parse(raw);
            if (snap?.id === code && snap?.hostId === payload.playerId && Date.now() - (snap.savedAt || 0) < 6 * 3600 * 1000) {
              return await restoreHostRoom(snap, payload.playerId, payload.name);
            }
          }
        } catch { /* ignore corrupt snapshot */ }
        return await connectAsGuest(payload, false);
      }

      if (event === 'leave_room') {
        if (hostRoom) {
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
