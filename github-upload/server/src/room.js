import { Match, DEFAULT_RULES, sanitizeRules } from './game.js';
import { botAct, suggestCharlestonTiles } from './ai.js';

const BOT_NAMES = ['電腦·阿發', '電腦·雀神', '電腦·大三元', '電腦·清一色'];
const BOT_DELAY = () => 950 + Math.floor(Math.random() * 350);
const DICE_BOT_DELAY = 1600;
const DICE_TIME_LIMIT = 12;
const CHARLESTON_TIME_LIMIT = 25;
export const NEXT_HAND_LIMIT_MS = 30_000;   // 結算視窗 30 秒未選繼續即自動離場
export const RECONNECT_WINDOW_MS = 60_000;  // 斷線 60 秒內可重連，逾時永久轉交 AI 並禁止重連

export class Room {
  constructor(id, io) {
    this.id = id;
    this.io = io;
    this.players = []; // {id,name,isBot,socketId,connected,seat,disconnectedAt,reconnectDeadline}
    this.expireTimers = new Map(); // playerId -> timeout
    this.expiredIds = new Set();   // 斷線逾 60 秒或已離場之 playerId（不可再重連原局）
    this.hostId = null;
    this.rules = { ...DEFAULT_RULES };
    this.status = 'lobby';
    this.match = null;
    this.ready = new Set();
    this.timer = null;
    this.botTimer = null;
    this.deadline = null;
    this.lastActive = Date.now();
  }

  freeSeat() {
    for (let s = 0; s < 4; s++) if (!this.players.some((p) => p.seat === s)) return s;
    return -1;
  }
  bySeat(s) { return this.players.find((p) => p.seat === s); }
  byId(id) { return this.players.find((p) => p.id === id); }

  clearExpireTimer(playerId) {
    const t = this.expireTimers.get(playerId);
    if (t) {
      clearTimeout(t);
      this.expireTimers.delete(playerId);
    }
  }

  join(playerId, name, socketId) {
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
      existing.socketId = socketId;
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
      socketId,
      connected: true,
      seat,
      disconnectedAt: null,
      reconnectDeadline: null,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = playerId;
    return p;
  }

  convertPlayerToBot(p, tag = 'AI接管') {
    if (!p || p.isBot) return;
    const oldId = p.id;
    this.clearExpireTimer(oldId);
    this.expiredIds.add(oldId);
    p.id = `bot-takeover-${this.id}-${p.seat}-${Date.now()}`;
    p.isBot = true;
    p.connected = true;
    p.socketId = null;
    p.disconnectedAt = null;
    p.reconnectDeadline = null;
    if (!p.name.includes('AI') && !p.name.includes('電腦')) {
      p.name = `${p.name.slice(0, 7)}(${tag})`;
    }
    if (this.hostId === oldId) {
      this.hostId = this.players.find((x) => !x.isBot)?.id || null;
    }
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
      // 牌局進行中或結算中主動離開：由 AI 接管該座位，確保其他玩家可繼續遊玩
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
    this.players = this.players.filter((p) => p.id !== targetId);
    if (targetId === this.hostId) this.hostId = this.players.find((p) => !p.isBot)?.id || null;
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
    this.clearExpireTimer(playerId);
    // 60 秒內未重連：永久轉交 AI 接管並標記過期，重開連結不會再重連舊進度
    const timer = setTimeout(() => {
      this.expireTimers.delete(playerId);
      const cur = this.byId(playerId);
      if (cur && !cur.isBot && !cur.connected) {
        this.convertPlayerToBot(cur, 'AI接管');
        if (this.match?.hand?.phase === 'end') this.checkReadyAdvance();
        this.afterChange();
      }
    }, RECONNECT_WINDOW_MS);
    this.expireTimers.set(playerId, timer);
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
    const allReady = humans.every((p) => this.ready.has(p.seat));
    if (allReady) this.advanceHand();
  }

  // 結算視窗 30 秒到期：未按「繼續下一局」的真人玩家自動離場（座位轉 AI 接管），已準備玩家繼續下一局
  handleNextHandTimeout() {
    const h = this.match?.hand;
    if (!h || h.phase !== 'end') return;
    const unreadyHumans = this.players.filter((p) => !p.isBot && !this.ready.has(p.seat));
    for (const p of unreadyHumans) {
      if (p.socketId) {
        this.io.to(p.socketId).emit('auto_left', { reason: '30 秒內未選擇繼續下一局，已自動離場' });
      }
      this.convertPlayerToBot(p, '離場AI');
    }
    const remainingHumans = this.players.filter((p) => !p.isBot);
    if (remainingHumans.length > 0) {
      this.advanceHand();
    } else {
      this.status = 'ended';
    }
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
    this.lastActive = Date.now();
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    this.deadline = null;
    if (this.status === 'playing' && this.match) {
      const h = this.match.hand;
      const isDice = h.phase === 'dice_dealer' || h.phase === 'dice_wall';
      const isCharleston = h.phase === 'charleston';
      const pending = this.pendingSeats();

      // 在線真人玩家 vs 電腦或暫時斷線玩家（斷線期間立即由 AI 自動代打，絕不卡住其他玩家！）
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
      if (!p.isBot && p.connected && p.socketId) this.io.to(p.socketId).emit('state', this.stateFor(p));
    }
  }

  isAbandoned() {
    return !this.players.some((p) => !p.isBot && p.connected) && Date.now() - this.lastActive > 5 * 60 * 1000;
  }
}
