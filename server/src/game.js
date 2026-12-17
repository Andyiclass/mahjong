import { buildWall, shuffle, isFlower, sortTiles } from './tiles.js';
import { scoreHand, fanUnit } from './scoring.js';

export const DEFAULT_RULES = {
  flowers: true,         // 花牌
  minFan: 3,             // 起糊番數
  maxFan: 10,            // 封頂番數
  scoring: 'half',       // half=半辣上, full=全辣上, custom=自訂倍率
  base: 1,               // 底分
  customMult: 2,         // 自訂每番倍率
  payMode: 'discarderPays', // discarderPays=出銃包賠, allPay=三家齊賠
  rounds: 1,             // 1=東風戰, 4=全莊
  timeLimit: 30,         // 秒, 0=無限時
};

export function sanitizeRules(r = {}) {
  const d = DEFAULT_RULES;
  const num = (v, def, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
  const out = {
    flowers: r.flowers === undefined ? d.flowers : !!r.flowers,
    minFan: num(r.minFan, d.minFan, 0, 13),
    maxFan: num(r.maxFan, d.maxFan, 1, 13),
    scoring: ['half', 'full', 'custom'].includes(r.scoring) ? r.scoring : d.scoring,
    base: num(r.base, d.base, 1, 10000),
    customMult: num(r.customMult, d.customMult, 1, 10),
    payMode: ['discarderPays', 'allPay'].includes(r.payMode) ? r.payMode : d.payMode,
    rounds: [1, 2, 4].includes(Number(r.rounds)) ? Number(r.rounds) : d.rounds,
    timeLimit: [0, 10, 15, 20, 30, 60].includes(Number(r.timeLimit)) ? Number(r.timeLimit) : d.timeLimit,
  };
  if (out.minFan > out.maxFan) out.minFan = out.maxFan;
  return out;
}

const removeTiles = (hand, tile, n) => {
  for (let i = 0; i < n; i++) {
    const k = hand.indexOf(tile);
    if (k < 0) throw new Error('手牌不足');
    hand.splice(k, 1);
  }
};
const countOf = (hand, t) => hand.filter((x) => x === t).length;

export class Match {
  constructor(rules = {}) {
    this.rules = sanitizeRules(rules);
    this.scores = [0, 0, 0, 0];
    this.dealer = 0;
    this.roundWind = 0;
    this.handNo = 0;
    this.over = false;
    this.hand = null;
    this.history = [];
    this.next = null;
  }
  startHand(wall) {
    this.handNo++;
    this.hand = new Hand(this, wall);
    return this.hand;
  }
  finishHand(result) {
    for (let i = 0; i < 4; i++) this.scores[i] += result.deltas[i];
    let dealer = this.dealer, wind = this.roundWind;
    if (result.type === 'win' && result.winner !== dealer) {
      dealer = (dealer + 1) % 4;
      if (dealer === 0) wind++;
    }
    this.next = { dealer, wind };
    if (wind >= this.rules.rounds || this.handNo >= this.rules.rounds * 16) this.over = true;
    result.scores = [...this.scores];
    result.matchOver = this.over;
    this.history.push({ handNo: this.handNo, type: result.type, winner: result.winner, fan: result.fan, deltas: result.deltas });
  }
  nextHand() {
    if (this.over || !this.next) return null;
    this.dealer = this.next.dealer;
    this.roundWind = this.next.wind;
    this.next = null;
    return this.startHand();
  }
}

export class Hand {
  constructor(match, wall) {
    this.m = match;
    this.rules = match.rules;
    this.dealer = match.dealer;
    this.roundWind = match.roundWind;
    this.wall = wall ? [...wall] : shuffle(buildWall(this.rules.flowers));
    this.p = [0, 1, 2, 3].map(() => ({ hand: [], melds: [], discards: [], flowers: [] }));
    this.phase = 'discard';
    this.turn = this.dealer;
    this.claim = null;
    this.result = null;
    this.lastDiscard = null;
    this.lastDraw = null;
    this.kongDraw = false;
    this.discardCount = 0;
    this.anyCall = false;
    this.seq = 0;
    this.lastEvent = null;
    for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) this.p[(this.dealer + i) % 4].hand.push(this.wall.shift());
    for (let i = 0; i < 4; i++) this.replaceFlowers((this.dealer + i) % 4);
    this.drawTile(this.dealer, false);
  }

  seatWind(s) { return (s - this.dealer + 4) % 4; }
  event(e) { this.lastEvent = { ...e, id: ++this.seq }; }

  replaceFlowers(s) {
    const pl = this.p[s];
    let f;
    while ((f = pl.hand.find(isFlower))) {
      pl.hand.splice(pl.hand.indexOf(f), 1);
      pl.flowers.push(f);
      if (!this.wall.length) return;
      pl.hand.push(this.wall.pop());
    }
  }

  drawTile(s, fromBack) {
    if (this.phase === 'end') return;
    if (!this.wall.length) return this.exhaust();
    let t = fromBack ? this.wall.pop() : this.wall.shift();
    const pl = this.p[s];
    while (isFlower(t)) {
      pl.flowers.push(t);
      this.event({ type: 'flower', seat: s, tile: t });
      if (!this.wall.length) return this.exhaust();
      t = this.wall.pop();
    }
    pl.hand.push(t);
    this.lastDraw = t;
    this.turn = s;
    this.phase = 'discard';
    this.claim = null;
    this.seq++;
  }

  scoreFor(s, concealed, winTile, selfDraw, extra = {}) {
    return scoreHand({
      concealed, winTile, selfDraw,
      melds: this.p[s].melds,
      seatWind: this.seatWind(s),
      roundWind: this.roundWind,
      flowers: this.p[s].flowers,
      rules: this.rules,
      flags: {
        kongDraw: selfDraw && this.kongDraw,
        lastTile: this.wall.length === 0,
        robKong: !!extra.robKong,
        heaven: selfDraw && s === this.dealer && this.discardCount === 0 && !this.anyCall,
        earth: !selfDraw && s !== this.dealer && this.discardCount === 1 && !this.anyCall && !extra.robKong,
      },
    });
  }

  selfActions(s) {
    if (this.phase !== 'discard' || this.turn !== s) return null;
    const pl = this.p[s];
    const res = { discard: true, zimo: false, kongs: [] };
    if (this.lastDraw) {
      const sc = this.scoreFor(s, pl.hand, this.lastDraw, true);
      res.zimo = !!sc && sc.fan >= this.rules.minFan;
      res.zimoFan = sc ? sc.fan : null;
    }
    if (this.wall.length) {
      for (const t of new Set(pl.hand)) if (countOf(pl.hand, t) === 4) res.kongs.push({ tile: t, kind: 'concealed' });
      for (const m of pl.melds) if (m.type === 'pung' && pl.hand.includes(m.tiles[0])) res.kongs.push({ tile: m.tiles[0], kind: 'added' });
    }
    return res;
  }

  assertTurn(s) {
    if (this.phase !== 'discard' || this.turn !== s) throw new Error('未輪到你');
  }

  discard(s, tile) {
    this.assertTurn(s);
    const pl = this.p[s];
    const k = pl.hand.indexOf(tile);
    if (k < 0) throw new Error('沒有這張牌');
    pl.hand.splice(k, 1);
    pl.discards.push(tile);
    this.discardCount++;
    this.kongDraw = false;
    this.lastDraw = null;
    this.lastDiscard = { seat: s, tile };
    this.event({ type: 'discard', seat: s, tile });
    this.openClaim('discard', s, tile);
  }

  chowOptions(hand, tile) {
    if (tile[1] === 'z' || tile[1] === 'f') return [];
    const n = Number(tile[0]), su = tile[1];
    const out = [];
    for (const [a, b] of [[n - 2, n - 1], [n - 1, n + 1], [n + 1, n + 2]]) {
      if (a < 1 || b > 9) continue;
      const ta = `${a}${su}`, tb = `${b}${su}`;
      if (hand.includes(ta) && hand.includes(tb)) out.push([ta, tb]);
    }
    return out;
  }

  openClaim(kind, from, tile) {
    const opts = {};
    for (let k = 1; k <= 3; k++) {
      const s = (from + k) % 4;
      const pl = this.p[s];
      const actions = [];
      let chows = [];
      const sc = this.scoreFor(s, [...pl.hand, tile], tile, false, { robKong: kind === 'robKong' });
      if (sc && sc.fan >= this.rules.minFan) actions.push('hu');
      if (kind === 'discard') {
        const n = countOf(pl.hand, tile);
        if (n >= 2) actions.push('pong');
        if (n >= 3 && this.wall.length) actions.push('kong');
        if (k === 1) {
          chows = this.chowOptions(pl.hand, tile);
          if (chows.length) actions.push('chow');
        }
      }
      if (actions.length) opts[s] = { actions, chows, huFan: sc ? sc.fan : null };
    }
    if (!Object.keys(opts).length) {
      if (kind === 'discard') return this.drawTile((from + 1) % 4, false);
      return this.completeAddedKong();
    }
    this.phase = 'claim';
    this.claim = { kind, from, tile, opts, responses: {} };
    this.seq++;
  }

  respond(s, action, tiles) {
    const c = this.claim;
    if (this.phase !== 'claim' || !c || !c.opts[s]) throw new Error('目前不可操作');
    if (c.responses[s]) throw new Error('已回應');
    if (action !== 'pass' && !c.opts[s].actions.includes(action)) throw new Error('不可執行此動作');
    if (action === 'chow') {
      const ok = c.opts[s].chows.find((ch) => tiles && ch[0] === tiles[0] && ch[1] === tiles[1]);
      if (!ok) tiles = c.opts[s].chows[0];
    }
    c.responses[s] = { action, tiles };
    const seats = Object.keys(c.opts).map(Number);
    if (seats.every((x) => c.responses[x])) return this.resolve();
    // 提前結算：若已回應者中有人的動作不可能被更高優先者奪去
    const order = [1, 2, 3].map((k) => (c.from + k) % 4);
    const rank = (a) => (a === 'hu' ? 3 : a === 'pong' || a === 'kong' ? 2 : a === 'chow' ? 1 : 0);
    let best = 0;
    for (const x of order) if (c.responses[x]) best = Math.max(best, rank(c.responses[x].action));
    if (best === 0) return;
    const pendingHigher = seats.some((x) => !c.responses[x] && Math.max(...c.opts[x].actions.map(rank)) >= best);
    if (!pendingHigher) this.resolve();
  }

  resolve() {
    const { kind, from, tile, responses } = this.claim;
    const order = [1, 2, 3].map((k) => (from + k) % 4);
    const hu = order.find((s) => responses[s]?.action === 'hu');
    if (hu !== undefined) return this.win(hu, from, tile, kind === 'robKong');
    if (kind === 'robKong') return this.completeAddedKong();
    const pk = order.find((s) => ['pong', 'kong'].includes(responses[s]?.action));
    const ch = order.find((s) => responses[s]?.action === 'chow');
    const take = (s) => { this.p[from].discards.pop(); this.anyCall = true; this.claim = null; this.turn = s; this.lastDraw = null; };
    if (pk !== undefined) {
      const isKong = responses[pk].action === 'kong';
      take(pk);
      removeTiles(this.p[pk].hand, tile, isKong ? 3 : 2);
      this.p[pk].melds.push({ type: isKong ? 'kong' : 'pung', tiles: Array(isKong ? 4 : 3).fill(tile), from });
      this.event({ type: isKong ? 'kong' : 'pong', seat: pk, tile });
      if (isKong) { this.kongDraw = true; return this.drawTile(pk, true); }
      this.phase = 'discard';
      this.seq++;
      return;
    }
    if (ch !== undefined) {
      const [a, b] = responses[ch].tiles;
      take(ch);
      removeTiles(this.p[ch].hand, a, 1);
      removeTiles(this.p[ch].hand, b, 1);
      this.p[ch].melds.push({ type: 'chow', tiles: sortTiles([a, b, tile]), from, claimed: tile });
      this.event({ type: 'chow', seat: ch, tile });
      this.phase = 'discard';
      this.seq++;
      return;
    }
    this.claim = null;
    this.drawTile((from + 1) % 4, false);
  }

  declareKong(s, tile) {
    this.assertTurn(s);
    const sa = this.selfActions(s);
    const opt = sa.kongs.find((k) => k.tile === tile);
    if (!opt) throw new Error('不可槓');
    const pl = this.p[s];
    this.lastDraw = null;
    if (opt.kind === 'concealed') {
      removeTiles(pl.hand, tile, 4);
      pl.melds.push({ type: 'kong', tiles: Array(4).fill(tile), concealed: true });
      this.event({ type: 'kong', seat: s, tile: 'back' });
      this.kongDraw = true;
      return this.drawTile(s, true);
    }
    removeTiles(pl.hand, tile, 1);
    this.pendingAddKong = { s, tile };
    this.event({ type: 'kong', seat: s, tile });
    this.openClaim('robKong', s, tile);
  }

  completeAddedKong() {
    const { s, tile } = this.pendingAddKong;
    const meld = this.p[s].melds.find((m) => m.type === 'pung' && m.tiles[0] === tile);
    meld.type = 'kong';
    meld.tiles.push(tile);
    this.pendingAddKong = null;
    this.claim = null;
    this.kongDraw = true;
    this.drawTile(s, true);
  }

  zimo(s) {
    this.assertTurn(s);
    const sa = this.selfActions(s);
    if (!sa.zimo) throw new Error('未夠番或未糊');
    this.win(s, null, this.lastDraw, false);
  }

  win(s, from, tile, robKong) {
    const selfDraw = from === null;
    const concealed = selfDraw ? [...this.p[s].hand] : [...this.p[s].hand, tile];
    const sc = this.scoreFor(s, concealed, tile, selfDraw, { robKong });
    const unit = fanUnit(sc.fan, this.rules);
    const deltas = [0, 0, 0, 0];
    if (selfDraw) {
      for (let i = 0; i < 4; i++) if (i !== s) { deltas[i] -= unit; deltas[s] += unit; }
    } else if (this.rules.payMode === 'discarderPays') {
      deltas[from] -= unit * 3; deltas[s] += unit * 3;
    } else {
      for (let i = 0; i < 4; i++) if (i !== s) { deltas[i] -= unit; deltas[s] += unit; }
    }
    this.claim = null;
    this.phase = 'end';
    this.event({ type: selfDraw ? 'zimo' : 'hu', seat: s, tile });
    this.result = {
      type: 'win', winner: s, from, tile, selfDraw, robKong,
      fan: sc.fan, items: sc.items, limit: sc.limit, unit, deltas,
      hands: this.p.map((pl, i) => ({ hand: sortTiles(pl.hand), melds: pl.melds, flowers: pl.flowers, winner: i === s })),
    };
    this.m.finishHand(this.result);
  }

  exhaust() {
    this.phase = 'end';
    this.claim = null;
    this.event({ type: 'draw' });
    this.result = {
      type: 'draw', deltas: [0, 0, 0, 0],
      hands: this.p.map((pl) => ({ hand: sortTiles(pl.hand), melds: pl.melds, flowers: pl.flowers })),
    };
    this.m.finishHand(this.result);
  }

  view(s) {
    const ended = this.phase === 'end';
    const c = this.claim;
    return {
      handNo: this.m.handNo,
      dealer: this.dealer,
      roundWind: this.roundWind,
      wallCount: this.wall.length,
      phase: this.phase,
      turn: this.turn,
      lastDiscard: this.lastDiscard,
      lastEvent: this.lastEvent,
      claimTile: c ? { tile: c.tile, from: c.from, kind: c.kind } : null,
      players: this.p.map((pl, i) => ({
        seat: i,
        seatWind: this.seatWind(i),
        score: this.m.scores[i],
        handCount: pl.hand.length,
        hand: i === s || ended ? sortTiles(pl.hand) : null,
        melds: pl.melds.map((m) => (m.concealed && i !== s && !ended ? { ...m, tiles: ['back', m.tiles[0], m.tiles[0], 'back'] } : m)),
        discards: pl.discards,
        flowers: pl.flowers,
      })),
      my: {
        seat: s,
        self: this.selfActions(s),
        claim: c && c.opts[s] && !c.responses[s] ? { ...c.opts[s], tile: c.tile, kind: c.kind } : null,
        lastDraw: this.turn === s && this.phase === 'discard' ? this.lastDraw : null,
      },
      result: this.result,
      matchOver: this.m.over,
    };
  }
}
