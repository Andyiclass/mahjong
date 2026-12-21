import { buildWall, shuffle, isFlower, isJoker, sortTiles, randInt } from './tiles.js';
import { fanUnit } from './scoring.js';
import { evaluateWin, getShapeWaits, VARIANT_INFO } from './variants.js';

export const DEFAULT_RULES = {
  variant: 'hk',         // 'hk' | 'riichi' | 'tw' | 'us'
  flowers: true,         // 香港牌可開關；台麻必開；日麻無花；美麻花牌入牌
  hkNewStyle: false,     // 香港牌：false=傳統港麻, true=新章港麻（含七對/一般高/三暗刻/斷么/三色/一氣）
  minFan: 3,             // 香港牌起糊番數 (台麻/美麻無最低番限制，日麻固定 1 役起糊)
  maxFan: 10,            // 香港牌封頂番數
  scoring: 'half',       // half=半辣上, full=全辣上, custom=自訂倍率
  base: 1,               // 底分 (台麻預設底 3、每台 1)
  customMult: 2,         // 自訂每番倍率
  twBase: 3,             // 台灣麻將：底
  twPerTai: 1,           // 台灣麻將：每台分數
  charleston: true,      // 美國麻將：開局換三張 (Charleston)
  payMode: 'discarderPays', // discarderPays=出銃包賠, allPay=三家齊賠
  rounds: 1,             // 1=東風戰, 2=半莊, 4=全莊
  timeLimit: 30,         // 秒, 0=無限時
};

export function roll3Dice() {
  return [randInt(1, 7), randInt(1, 7), randInt(1, 7)];
}

export function sanitizeRules(r = {}) {
  const d = DEFAULT_RULES;
  const num = (v, def, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const variant = ['hk', 'riichi', 'tw', 'us'].includes(r.variant) ? r.variant : d.variant;
  const out = {
    variant,
    flowers: variant === 'riichi' ? false : (variant === 'tw' || variant === 'us') ? true : (r.flowers === undefined ? d.flowers : !!r.flowers),
    hkNewStyle: !!r.hkNewStyle,
    minFan: variant === 'hk' ? num(r.minFan, d.minFan, 0, 13) : variant === 'riichi' ? 1 : 0,
    maxFan: num(r.maxFan, d.maxFan, 1, 13),
    scoring: ['half', 'full', 'custom'].includes(r.scoring) ? r.scoring : d.scoring,
    base: num(r.base, d.base, 1, 10000),
    customMult: num(r.customMult, d.customMult, 1, 10),
    twBase: num(r.twBase, d.twBase, 1, 1000),
    twPerTai: num(r.twPerTai, d.twPerTai, 1, 1000),
    charleston: r.charleston === undefined ? d.charleston : !!r.charleston,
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
  constructor(rules = {}, opts = {}) {
    this.rules = sanitizeRules(rules);
    this.interactiveDice = !!opts.interactiveDice;
    const startPt = VARIANT_INFO[this.rules.variant]?.startScore || 0;
    this.scores = [startPt, startPt, startPt, startPt];
    this.dealer = 0;
    this.firstDealer = 0;
    this.dealerStreak = 0; // 連莊次數 (台麻連N拉N / 日麻本場)
    this.riichiPool = 0;   // 日麻場上供託立直棒數量 (每支 1000 點)
    this.dealerDecided = !this.interactiveDice;
    this.dealerDice = null;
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
    let keepDealer = false;
    if (this.rules.variant === 'riichi') {
      if (result.type === 'win') keepDealer = result.winner === dealer;
      else keepDealer = !!result.tenpai?.includes(dealer);
      // 日麻若有人被飛 (分數 < 0) 亦直接結束
      if (this.scores.some((sc) => sc < 0)) this.over = true;
    } else if (this.rules.variant === 'us') {
      keepDealer = result.type === 'win' && result.winner === dealer;
    } else {
      // 香港牌 / 台灣牌：莊家胡牌或流局皆連莊
      keepDealer = result.type === 'draw' || (result.type === 'win' && result.winner === dealer);
    }

    if (keepDealer) {
      this.dealerStreak++;
    } else {
      this.dealerStreak = 0;
      dealer = (dealer + 1) % 4;
      if (dealer === this.firstDealer) wind++;
    }

    this.next = { dealer, wind };
    if (wind >= this.rules.rounds || this.handNo >= this.rules.rounds * 16) this.over = true;
    result.scores = [...this.scores];
    result.matchOver = this.over;
    this.history.push({
      handNo: this.handNo,
      type: result.type,
      winner: result.winner,
      fan: result.fan,
      deltas: result.deltas,
    });
  }
  nextHand() {
    if (this.over || !this.next) return null;
    this.dealer = this.next.dealer;
    this.roundWind = this.next.wind;
    this.next = null;
    return this.startHand();
  }
  toJSON() {
    return {
      rules: this.rules,
      interactiveDice: this.interactiveDice,
      scores: this.scores,
      dealer: this.dealer,
      firstDealer: this.firstDealer,
      dealerStreak: this.dealerStreak,
      riichiPool: this.riichiPool,
      dealerDecided: this.dealerDecided,
      dealerDice: this.dealerDice,
      roundWind: this.roundWind,
      handNo: this.handNo,
      over: this.over,
      history: this.history,
      next: this.next,
      hand: this.hand ? this.hand.toJSON() : null,
    };
  }
  static fromJSON(d) {
    const m = Object.create(Match.prototype);
    Object.assign(m, d);
    if (d.hand) m.hand = Hand.fromJSON(d.hand, m);
    return m;
  }
}

export class Hand {
  constructor(match, wall) {
    this.m = match;
    this.rules = match.rules;
    this.variant = this.rules.variant || 'hk';
    this.dealer = match.dealer;
    this.roundWind = match.roundWind;
    this.handSize = VARIANT_INFO[this.variant]?.handSize || 13;
    this.deadWallSize = VARIANT_INFO[this.variant]?.deadWall || 0;
    this.autoFlower = this.variant === 'tw' || (this.variant === 'hk' && this.rules.flowers);

    const raw = wall ? [...wall] : shuffle(buildWall(this.rules.flowers, this.variant === 'us'));
    this.stacksPerWall = Math.floor(raw.length / 8); // 17(136), 18(144), 19(152美麻)
    this.totalStacks = this.stacksPerWall * 4;
    this.wallStacks = Array.from({ length: this.totalStacks }, (_, i) => [raw[2 * i], raw[2 * i + 1]]);
    this.wallLeft = raw.length;
    this.startStack = null;
    this.frontStack = 0;
    this.backStack = this.totalStacks - 1;
    this.lastWallDraw = null;
    this.dealerDice = match.dealerDice || null;
    this.wallDice = null;

    // 日麻寶牌指示牌
    this.doraCount = 1;
    this.doraStackIndices = [];
    this.doraTiles = [];
    this.uraTiles = [];

    // 美麻 Charleston 換三張暫存
    this.charlestonPicks = {};

    this.p = [0, 1, 2, 3].map(() => ({
      hand: [],
      melds: [],
      discards: [],
      allDiscarded: [], // 含被鳴走的捨牌（日麻振聽判定用）
      flowers: [],
      riichi: false,
      doubleRiichi: false,
      ippatsu: false,
      riichiDiscardIdx: -1,
      tempFuriten: false,
      riichiFuriten: false,
    }));
    this.claim = null;
    this.result = null;
    this.lastDiscard = null;
    this.lastDraw = null;
    this.kongDraw = false;
    this.kongChain = 0;
    this.flowerDraw = false;
    this.kongCount = 0;
    this.discardCount = 0;
    this.anyCall = false;
    this.seq = 0;
    this.lastEvent = null;

    if (!match.interactiveDice) {
      const dice = roll3Dice();
      const sum = dice[0] + dice[1] + dice[2];
      const openWall = (this.dealer + sum - 1) % 4;
      this.wallDice = { roller: this.dealer, dice, sum, openWall, offset: sum };
      this.breakAndDeal(openWall, sum, false);
    } else if (!match.dealerDecided) {
      this.phase = 'dice_dealer';
      this.turn = 0;
    } else {
      this.phase = 'dice_wall';
      this.turn = this.dealer;
    }
  }

  get wall() {
    return this.wallStacks.flat();
  }

  playableWallLeft() {
    return Math.max(0, this.wallLeft - this.deadWallSize);
  }

  seatWind(s) { return (s - this.dealer + 4) % 4; }
  event(e) { this.lastEvent = { ...e, id: ++this.seq }; }

  rollDice(s, fixedDice) {
    if (this.phase !== 'dice_dealer' && this.phase !== 'dice_wall') throw new Error('目前不是擲骰階段');
    if (s !== this.turn) throw new Error('未輪到你擲骰');
    const dice = fixedDice || roll3Dice();
    const sum = dice[0] + dice[1] + dice[2];

    if (this.phase === 'dice_dealer') {
      const dealer = (sum - 1) % 4;
      this.dealer = dealer;
      this.m.dealer = dealer;
      this.m.firstDealer = dealer;
      this.m.dealerDecided = true;
      this.dealerDice = { roller: s, dice, sum, dealer };
      this.m.dealerDice = this.dealerDice;
      this.phase = 'dice_wall';
      this.turn = dealer;
      this.event({ type: 'dice_dealer', seat: s, dice, sum, dealer });
      return this.dealerDice;
    }

    const openWall = (this.dealer + sum - 1) % 4;
    this.wallDice = { roller: s, dice, sum, openWall, offset: sum };
    this.breakAndDeal(openWall, sum, true);
    this.event({ type: 'dice_wall', seat: s, dice, sum, openWall, offset: sum });
    return this.wallDice;
  }

  breakAndDeal(openWall, offset, allowCharleston = true) {
    const N = this.totalStacks;
    const openWallStart = ((4 - openWall) % 4) * this.stacksPerWall;
    this.startStack = (openWallStart + offset) % N;
    this.frontStack = this.startStack;
    this.backStack = (this.startStack - 1 + N) % N;

    // 日麻王牌：槓尾第 1、2 棟為 4 張嶺上牌，第 3..7 棟上層為表寶牌指示牌、下層為裏寶牌指示牌
    if (this.variant === 'riichi') {
      this.doraStackIndices = [];
      this.doraTiles = [];
      this.uraTiles = [];
      for (let k = 3; k <= 7; k++) {
        const idx = (this.startStack - k + N) % N;
        this.doraStackIndices.push(idx);
        this.doraTiles.push(this.wallStacks[idx][0]);
        this.uraTiles.push(this.wallStacks[idx][1]);
      }
      this.doraCount = 1;
    }

    // 派牌：港/日/美各派 13 張 (3 輪×4 張 + 1 張)；台灣牌各派 16 張 (4 輪×4 張)
    const fullRounds = Math.floor(this.handSize / 4);
    const rem = this.handSize % 4;
    for (let round = 0; round < fullRounds; round++) {
      for (let i = 0; i < 4; i++) {
        const seat = (this.dealer + i) % 4;
        for (let k = 0; k < 4; k++) this.p[seat].hand.push(this.takeFromWall(false));
      }
    }
    if (rem > 0) {
      for (let i = 0; i < 4; i++) {
        for (let k = 0; k < rem; k++) this.p[(this.dealer + i) % 4].hand.push(this.takeFromWall(false));
      }
    }

    if (this.autoFlower) {
      for (let i = 0; i < 4; i++) this.replaceFlowers((this.dealer + i) % 4);
    }

    // 美國麻將開局 Charleston（換三張）：莊家先摸第 14 張，四家同時選 3 張非百搭牌傳給下家
    if (this.variant === 'us' && this.rules.charleston && allowCharleston) {
      const first = this.takeFromWall(false);
      this.p[this.dealer].hand.push(first);
      this.lastDraw = first;
      this.turn = this.dealer;
      this.phase = 'charleston';
      this.charlestonPicks = {};
      return;
    }

    this.drawTile(this.dealer, false);
  }

  // 美國麻將 Charleston 提交 3 張要換給下家的牌（不可傳 Joker 百搭）
  submitCharleston(s, tiles) {
    if (this.phase !== 'charleston') throw new Error('目前不是換三張階段');
    if (this.charlestonPicks[s]) throw new Error('已提交換牌');
    if (!Array.isArray(tiles) || tiles.length !== 3) throw new Error('請選擇 3 張牌');
    if (tiles.some(isJoker)) throw new Error('百搭牌 (Joker) 不可用於換牌');
    const copy = [...this.p[s].hand];
    for (const t of tiles) {
      const k = copy.indexOf(t);
      if (k < 0) throw new Error('手牌中沒有所選的牌');
      copy.splice(k, 1);
    }
    this.charlestonPicks[s] = [...tiles];
    if ([0, 1, 2, 3].every((seat) => this.charlestonPicks[seat])) {
      for (let seat = 0; seat < 4; seat++) {
        for (const t of this.charlestonPicks[seat]) removeTiles(this.p[seat].hand, t, 1);
      }
      for (let seat = 0; seat < 4; seat++) {
        const nextSeat = (seat + 1) % 4;
        this.p[nextSeat].hand.push(...this.charlestonPicks[seat]);
      }
      this.charlestonPicks = {};
      this.turn = this.dealer;
      this.lastDraw = this.p[this.dealer].hand[this.p[this.dealer].hand.length - 1];
      this.phase = 'discard';
      this.event({ type: 'charleston_done', seat: this.dealer });
    } else {
      this.seq++;
    }
  }

  takeFromWall(fromBack) {
    if (this.playableWallLeft() <= 0) return null;
    const N = this.totalStacks;
    if (!fromBack) {
      while (this.wallStacks[this.frontStack].length === 0) {
        this.frontStack = (this.frontStack + 1) % N;
      }
      const stackIdx = this.frontStack;
      const t = this.wallStacks[stackIdx].shift();
      this.wallLeft--;
      this.lastWallDraw = { side: 'front', stack: stackIdx };
      if (this.wallLeft > 0 && this.wallStacks[this.frontStack].length === 0) {
        this.frontStack = (this.frontStack + 1) % N;
      }
      return t;
    }
    while (this.wallStacks[this.backStack].length === 0) {
      this.backStack = (this.backStack - 1 + N) % N;
    }
    const stackIdx = this.backStack;
    const t = this.wallStacks[stackIdx].shift();
    this.wallLeft--;
    this.lastWallDraw = { side: 'back', stack: stackIdx };
    if (this.wallLeft > 0 && this.wallStacks[this.backStack].length === 0) {
      this.backStack = (this.backStack - 1 + N) % N;
    }
    return t;
  }

  replaceFlowers(s) {
    if (!this.autoFlower) return;
    const pl = this.p[s];
    let f;
    while ((f = pl.hand.find(isFlower))) {
      pl.hand.splice(pl.hand.indexOf(f), 1);
      pl.flowers.push(f);
      if (this.playableWallLeft() <= 0) return;
      pl.hand.push(this.takeFromWall(true));
    }
  }

  drawTile(s, fromBack) {
    if (this.phase === 'end') return;
    if (this.playableWallLeft() <= 0) return this.exhaust();
    let t = this.takeFromWall(fromBack);
    if (!t) return this.exhaust();
    const pl = this.p[s];
    this.flowerDraw = false;
    if (this.autoFlower) {
      while (isFlower(t)) {
        pl.flowers.push(t);
        this.flowerDraw = this.discardCount > 0 || this.anyCall;
        this.event({ type: 'flower', seat: s, tile: t });
        // 香港牌與台灣牌集滿 8 張花皆可直接八仙過海自摸胡牌！
        if ((this.variant === 'tw' || this.variant === 'hk') && pl.flowers.length === 8) {
          pl.hand.push(t);
          this.lastDraw = t;
          this.turn = s;
          this.phase = 'discard';
          return;
        }
        if (this.playableWallLeft() <= 0) return this.exhaust();
        t = this.takeFromWall(true);
      }
    }
    pl.tempFuriten = false; // 摸牌解除同巡振聽
    pl.hand.push(t);
    this.lastDraw = t;
    this.turn = s;
    this.phase = 'discard';
    this.claim = null;
    this.seq++;
  }

  activeDoraIndicators() {
    return this.variant === 'riichi' ? this.doraTiles.slice(0, this.doraCount) : [];
  }

  activeUraIndicators() {
    return this.variant === 'riichi' ? this.uraTiles.slice(0, this.doraCount) : [];
  }

  isFuriten(s) {
    if (this.variant !== 'riichi') return false;
    const pl = this.p[s];
    if (pl.tempFuriten || pl.riichiFuriten) return true;
    const waits = getShapeWaits(pl.hand, pl.melds);
    if (!waits.length) return false;
    return waits.some((w) => pl.allDiscarded.includes(w));
  }

  scoreFor(s, concealed, winTile, selfDraw, extra = {}) {
    const pl = this.p[s];
    return evaluateWin({
      concealed,
      winTile,
      selfDraw,
      melds: pl.melds,
      seatWind: this.seatWind(s),
      roundWind: this.roundWind,
      flowers: pl.flowers,
      rules: this.rules,
      dealerStreak: this.m.dealerStreak,
      doraIndicators: this.activeDoraIndicators(),
      uraIndicators: this.activeUraIndicators(),
      flags: {
        riichi: pl.riichi,
        doubleRiichi: pl.doubleRiichi,
        ippatsu: pl.ippatsu,
        kongDraw: selfDraw && this.kongDraw,
        doubleKongDraw: selfDraw && this.kongChain >= 2,
        flowerDraw: selfDraw && this.flowerDraw,
        lastTile: this.playableWallLeft() === 0,
        robKong: !!extra.robKong,
        heaven: selfDraw && s === this.dealer && this.discardCount === 0 && !this.anyCall && pl.melds.length === 0,
        earth:
          (selfDraw && s !== this.dealer && pl.allDiscarded.length === 0 && !this.anyCall && pl.melds.length === 0) ||
          (this.variant !== 'riichi' && !selfDraw && s !== this.dealer && this.discardCount === 1 && !this.anyCall && !extra.robKong),
        humanHand: !selfDraw && s !== this.dealer && pl.allDiscarded.length === 0 && this.discardCount <= 4 && !this.anyCall && !extra.robKong,
      },
    });
  }

  // 查詢日麻可宣告立直的捨牌清單
  riichiCandidates(s) {
    if (this.variant !== 'riichi') return [];
    const pl = this.p[s];
    if (pl.riichi) return [];
    if (pl.melds.some((m) => !m.concealed)) return [];
    if (this.m.scores[s] < 1000) return [];
    if (this.playableWallLeft() < 4) return [];
    const out = [];
    for (const t of new Set(pl.hand)) {
      const rest = [...pl.hand];
      rest.splice(rest.indexOf(t), 1);
      if (getShapeWaits(rest, pl.melds).length > 0) out.push(t);
    }
    return out;
  }

  // 查詢美麻可向場上公開副露換取 Joker 的選項
  jokerSwapOptions(s) {
    if (this.variant !== 'us') return [];
    const pl = this.p[s];
    const opts = [];
    for (let seat = 0; seat < 4; seat++) {
      this.p[seat].melds.forEach((m, meldIdx) => {
        if (m.concealed || !m.tiles.includes('1j')) return;
        const nat = m.tiles.find((x) => !isJoker(x));
        if (!nat) return;
        const matchTile = isFlower(nat) ? pl.hand.find(isFlower) : pl.hand.find((x) => x === nat);
        if (matchTile) opts.push({ targetSeat: seat, meldIdx, tile: matchTile, targetTile: nat });
      });
    }
    return opts;
  }

  selfActions(s) {
    if (this.phase !== 'discard' || this.turn !== s) return null;
    const pl = this.p[s];
    const res = {
      discard: true,
      zimo: false,
      kongs: [],
      riichiTiles: [],
      jokerSwaps: [],
      lockedDiscard: pl.riichi ? this.lastDraw : null,
    };
    if (this.lastDraw) {
      const sc = this.scoreFor(s, pl.hand, this.lastDraw, true);
      res.zimo = !!sc && sc.fan >= this.rules.minFan;
      res.zimoFan = sc ? sc.fan : null;
    }
    if (this.playableWallLeft() > 0 && !(this.variant === 'riichi' && this.kongCount >= 4)) {
      for (const t of new Set(pl.hand)) {
        if (isJoker(t) || (this.autoFlower && isFlower(t))) continue;
        if (countOf(pl.hand, t) === 4) {
          // 日麻立直後暗槓不可改變聽牌形
          if (pl.riichi) {
            const beforeWaits = getShapeWaits(pl.hand.filter((_, i) => i !== pl.hand.lastIndexOf(this.lastDraw)), pl.melds).join(',');
            const afterHand = pl.hand.filter((x) => x !== t);
            const afterWaits = getShapeWaits(afterHand, [...pl.melds, { type: 'kong', tiles: [t, t, t, t], concealed: true }]).join(',');
            if (beforeWaits !== afterWaits) continue;
          }
          res.kongs.push({ tile: t, kind: 'concealed' });
        }
      }
      if (!pl.riichi) {
        for (const m of pl.melds) {
          const baseTile = m.tiles.find((x) => !isJoker(x));
          if (m.type === 'pung' && baseTile && pl.hand.includes(baseTile)) {
            res.kongs.push({ tile: baseTile, kind: 'added' });
          }
        }
      }
    }
    res.riichiTiles = this.riichiCandidates(s);
    res.jokerSwaps = this.jokerSwapOptions(s);
    return res;
  }

  assertTurn(s) {
    if (this.phase !== 'discard' || this.turn !== s) throw new Error('未輪到你');
  }

  swapJoker(s, targetSeat, meldIdx) {
    this.assertTurn(s);
    const opt = this.jokerSwapOptions(s).find((o) => o.targetSeat === targetSeat && o.meldIdx === meldIdx);
    if (!opt) throw new Error('不可換取百搭');
    const pl = this.p[s];
    const meld = this.p[targetSeat].melds[meldIdx];
    const jIdx = meld.tiles.indexOf('1j');
    removeTiles(pl.hand, opt.tile, 1);
    meld.tiles[jIdx] = opt.tile;
    pl.hand.push('1j');
    this.lastDraw = '1j';
    this.event({ type: 'joker_swap', seat: s, tile: '1j' });
  }

  discard(s, tile, declareRiichi = false) {
    this.assertTurn(s);
    const pl = this.p[s];
    if (pl.riichi && this.lastDraw && tile !== this.lastDraw) {
      throw new Error('立直後只能摸切剛摸到的牌');
    }
    const k = pl.hand.indexOf(tile);
    if (k < 0) throw new Error('沒有這張牌');

    if (declareRiichi) {
      const allowed = this.riichiCandidates(s);
      if (!allowed.includes(tile)) throw new Error('打此牌無法聽牌立直');
      this.m.scores[s] -= 1000;
      this.m.riichiPool++;
      pl.riichi = true;
      pl.doubleRiichi = this.discardCount === 0 && !this.anyCall;
      pl.ippatsu = true;
      pl.riichiDiscardIdx = pl.discards.length;
    } else if (pl.riichi) {
      pl.ippatsu = false; // 立直後打出一巡解除一發
    }

    pl.hand.splice(k, 1);
    pl.discards.push(tile);
    pl.allDiscarded.push(tile);
    this.discardCount++;
    this.kongDraw = false;
    this.kongChain = 0;
    this.flowerDraw = false;
    this.lastDraw = null;
    this.lastDiscard = { seat: s, tile, riichi: !!declareRiichi };
    this.event({ type: declareRiichi ? 'riichi' : 'discard', seat: s, tile });
    this.openClaim('discard', s, tile);
  }

  chowOptions(hand, tile) {
    if (this.variant === 'us') return []; // 美麻禁止上牌(吃)
    if (tile[1] === 'z' || tile[1] === 'f' || isJoker(tile)) return [];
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
    // 美國麻將打出的 Joker 為死牌，任何人皆不可鳴或胡
    if (this.variant === 'us' && isJoker(tile)) {
      return this.drawTile((from + 1) % 4, false);
    }

    const opts = {};
    for (let k = 1; k <= 3; k++) {
      const s = (from + k) % 4;
      const pl = this.p[s];
      const actions = [];
      let chows = [];

      // 日麻振聽不可榮和
      if (!this.isFuriten(s)) {
        const sc = this.scoreFor(s, [...pl.hand, tile], tile, false, { robKong: kind === 'robKong' });
        if (sc && sc.fan >= this.rules.minFan) {
          actions.push('hu');
          if (opts[s]) opts[s].huFan = sc.fan;
        }
      }

      // 日麻已立直者不可再吃/碰/明槓
      if (kind === 'discard' && !pl.riichi) {
        if (this.variant === 'us') {
          const jCount = countOf(pl.hand, '1j');
          const natCount = isFlower(tile) ? pl.hand.filter(isFlower).length : countOf(pl.hand, tile);
          // 美麻規則：至少需有 1 張天然同牌，可搭配 Joker 碰/槓
          if (natCount >= 1 && natCount + jCount >= 2) actions.push('pong');
          if (natCount >= 1 && natCount + jCount >= 3 && this.playableWallLeft() > 0) actions.push('kong');
        } else {
          const n = countOf(pl.hand, tile);
          if (n >= 2) actions.push('pong');
          if (n >= 3 && this.playableWallLeft() > 0 && !(this.variant === 'riichi' && this.kongCount >= 4)) actions.push('kong');
          if (k === 1) {
            chows = this.chowOptions(pl.hand, tile);
            if (chows.length) actions.push('chow');
          }
        }
      }
      if (actions.length) opts[s] = { actions, chows };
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
    if (action === 'pass' && c.opts[s].actions.includes('hu') && this.variant === 'riichi') {
      // 日麻見逃榮和 -> 進入同巡振聽（立直中則永久立直振聽）
      this.p[s].tempFuriten = true;
      if (this.p[s].riichi) this.p[s].riichiFuriten = true;
    }
    if (action === 'chow') {
      const ok = c.opts[s].chows.find((ch) => tiles && ch[0] === tiles[0] && ch[1] === tiles[1]);
      if (!ok) tiles = c.opts[s].chows[0];
    }
    c.responses[s] = { action, tiles };
    const seats = Object.keys(c.opts).map(Number);
    if (seats.every((x) => c.responses[x])) return this.resolve();
    const order = [1, 2, 3].map((k) => (c.from + k) % 4);
    const rank = (a) => (a === 'hu' ? 3 : a === 'pong' || a === 'kong' ? 2 : a === 'chow' ? 1 : 0);
    let best = 0;
    for (const x of order) if (c.responses[x]) best = Math.max(best, rank(c.responses[x].action));
    if (best === 0) return;
    const pendingHigher = seats.some((x) => !c.responses[x] && Math.max(...c.opts[x].actions.map(rank)) >= best);
    if (!pendingHigher) this.resolve();
  }

  clearIppatsu() {
    for (const pl of this.p) pl.ippatsu = false;
  }

  resolve() {
    const { kind, from, tile, responses } = this.claim;
    const order = [1, 2, 3].map((k) => (from + k) % 4);
    const hu = order.find((s) => responses[s]?.action === 'hu');
    if (hu !== undefined) return this.win(hu, from, tile, kind === 'robKong');
    if (kind === 'robKong') return this.completeAddedKong();
    const pk = order.find((s) => ['pong', 'kong'].includes(responses[s]?.action));
    const ch = order.find((s) => responses[s]?.action === 'chow');
    const take = (s) => {
      this.p[from].discards.pop();
      this.anyCall = true;
      this.clearIppatsu();
      this.claim = null;
      this.turn = s;
      this.lastDraw = null;
    };
    if (pk !== undefined) {
      const isKong = responses[pk].action === 'kong';
      const need = isKong ? 3 : 2;
      take(pk);
      const pl = this.p[pk];
      const used = [tile];
      // 先取天然同牌，不足處於美麻以 Joker 補足
      for (let i = 0; i < need; i++) {
        const matchIdx = isFlower(tile) ? pl.hand.findIndex(isFlower) : pl.hand.indexOf(tile);
        if (matchIdx >= 0) {
          used.push(pl.hand[matchIdx]);
          pl.hand.splice(matchIdx, 1);
        } else {
          removeTiles(pl.hand, '1j', 1);
          used.push('1j');
        }
      }
      pl.melds.push({ type: isKong ? 'kong' : 'pung', tiles: used, from });
      this.event({ type: isKong ? 'kong' : 'pong', seat: pk, tile });
      if (isKong) {
        this.kongCount++;
        if (this.variant === 'riichi' && this.doraCount < 5) this.doraCount++;
        this.kongDraw = true;
        this.kongChain++;
        return this.drawTile(pk, true);
      }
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
    this.clearIppatsu();
    if (opt.kind === 'concealed') {
      removeTiles(pl.hand, tile, 4);
      pl.melds.push({ type: 'kong', tiles: Array(4).fill(tile), concealed: true });
      this.event({ type: 'kong', seat: s, tile: 'back' });
      this.kongCount++;
      if (this.variant === 'riichi' && this.doraCount < 5) this.doraCount++;
      this.kongDraw = true;
      this.kongChain++;
      return this.drawTile(s, true);
    }
    removeTiles(pl.hand, tile, 1);
    this.pendingAddKong = { s, tile };
    this.event({ type: 'kong', seat: s, tile });
    this.openClaim('robKong', s, tile);
  }

  completeAddedKong() {
    const { s, tile } = this.pendingAddKong;
    const meld = this.p[s].melds.find((m) => m.type === 'pung' && m.tiles.includes(tile));
    meld.type = 'kong';
    meld.tiles.push(tile);
    this.pendingAddKong = null;
    this.claim = null;
    this.kongCount++;
    if (this.variant === 'riichi' && this.doraCount < 5) this.doraCount++;
    this.kongDraw = true;
    this.kongChain++;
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
    const deltas = [0, 0, 0, 0];
    let unit = 0;

    if (this.variant === 'riichi') {
      const honba = this.m.dealerStreak;
      if (selfDraw) {
        for (let i = 0; i < 4; i++) {
          if (i === s) continue;
          const pay = (s === this.dealer || i === this.dealer ? sc.dealerTsumoPay : sc.nonDealerTsumoPay) + honba * 100;
          deltas[i] -= pay;
          deltas[s] += pay;
        }
      } else {
        const pay = sc.ronPay + honba * 300;
        deltas[from] -= pay;
        deltas[s] += pay;
      }
      if (this.m.riichiPool > 0) {
        deltas[s] += this.m.riichiPool * 1000;
        this.m.riichiPool = 0;
      }
      unit = deltas[s];
    } else if (this.variant === 'tw') {
      // 台灣麻將：每家基礎 = 底 + 台數*台分；若閒家與莊家交手則另計莊家連拉台數
      const baseUnit = this.rules.twBase + sc.fan * this.rules.twPerTai;
      const dealerExtra = (1 + this.m.dealerStreak * 2) * this.rules.twPerTai;
      unit = baseUnit;
      if (selfDraw) {
        for (let i = 0; i < 4; i++) {
          if (i === s) continue;
          const pay = baseUnit + (s !== this.dealer && i === this.dealer ? dealerExtra : 0);
          deltas[i] -= pay;
          deltas[s] += pay;
        }
      } else {
        const pay = baseUnit + (s !== this.dealer && from === this.dealer ? dealerExtra : 0);
        deltas[from] -= pay;
        deltas[s] += pay;
      }
    } else if (this.variant === 'us') {
      unit = sc.unit;
      if (selfDraw) {
        for (let i = 0; i < 4; i++) if (i !== s) { deltas[i] -= unit * 2; deltas[s] += unit * 2; }
      } else {
        for (let i = 0; i < 4; i++) {
          if (i === s) continue;
          const pay = i === from ? unit * 2 : unit;
          deltas[i] -= pay;
          deltas[s] += pay;
        }
      }
    } else {
      // 香港廣東牌
      unit = fanUnit(sc.fan, this.rules);
      if (selfDraw) {
        for (let i = 0; i < 4; i++) if (i !== s) { deltas[i] -= unit; deltas[s] += unit; }
      } else if (this.rules.payMode === 'discarderPays') {
        deltas[from] -= unit * 3; deltas[s] += unit * 3;
      } else {
        for (let i = 0; i < 4; i++) if (i !== s) { deltas[i] -= unit; deltas[s] += unit; }
      }
    }

    this.claim = null;
    this.phase = 'end';
    this.event({ type: selfDraw ? 'zimo' : 'hu', seat: s, tile });
    this.result = {
      type: 'win',
      variant: this.variant,
      unitLabel: VARIANT_INFO[this.variant]?.unitLabel || '番',
      winner: s,
      from,
      tile,
      selfDraw,
      robKong,
      fan: sc.fan,
      fu: sc.fu || null,
      items: sc.items,
      limit: sc.limit,
      unit,
      deltas,
      doraIndicators: this.activeDoraIndicators(),
      uraIndicators: this.p[s].riichi ? this.activeUraIndicators() : [],
      hands: this.p.map((pl, i) => ({
        hand: sortTiles(pl.hand),
        melds: pl.melds,
        flowers: pl.flowers,
        winner: i === s,
      })),
    };
    this.m.finishHand(this.result);
  }

  exhaust() {
    this.phase = 'end';
    this.claim = null;
    this.event({ type: 'draw' });
    const deltas = [0, 0, 0, 0];
    let tenpai = null;

    // 日麻荒牌流局：計算聽牌 / 不聽罰符（共 3000 點）
    if (this.variant === 'riichi') {
      tenpai = [0, 1, 2, 3].filter((s) => getShapeWaits(this.p[s].hand, this.p[s].melds).length > 0);
      if (tenpai.length > 0 && tenpai.length < 4) {
        const gain = 3000 / tenpai.length;
        const loss = 3000 / (4 - tenpai.length);
        for (let s = 0; s < 4; s++) deltas[s] = tenpai.includes(s) ? gain : -loss;
      }
    }

    this.result = {
      type: 'draw',
      variant: this.variant,
      tenpai,
      deltas,
      hands: this.p.map((pl) => ({ hand: sortTiles(pl.hand), melds: pl.melds, flowers: pl.flowers })),
    };
    this.m.finishHand(this.result);
  }

  wallView() {
    const S = this.stacksPerWall;
    const dealt = this.startStack !== null;
    let front = null, back = null;
    if (dealt && this.playableWallLeft() > 0) {
      const N = this.totalStacks;
      let f = this.frontStack;
      for (let k = 0; k < N; k++) { if (this.wallStacks[f].length > 0) { front = f; break; } f = (f + 1) % N; }
      let b = this.backStack;
      for (let k = 0; k < N; k++) { if (this.wallStacks[b].length > 0) { back = b; break; } b = (b - 1 + N) % N; }
    }
    // 日麻王牌上翻開的表寶牌指示牌位置與牌面
    const doraRevealed = this.variant === 'riichi' && dealt
      ? this.doraStackIndices.slice(0, this.doraCount).map((stack, i) => ({ stack, tile: this.doraTiles[i] }))
      : [];
    return {
      stacksPerWall: S,
      walls: [0, 1, 2, 3].map((ws) => {
        const base = ((4 - ws) % 4) * S;
        return Array.from({ length: S }, (_, k) => this.wallStacks[base + k].length);
      }),
      startStack: this.startStack,
      frontStack: front,
      backStack: back,
      lastDraw: this.lastWallDraw,
      dealerDice: this.dealerDice,
      wallDice: this.wallDice,
      doraRevealed,
    };
  }

  view(s) {
    const ended = this.phase === 'end';
    const c = this.claim;
    return {
      variant: this.variant,
      handNo: this.m.handNo,
      dealer: this.dealer,
      dealerStreak: this.m.dealerStreak,
      riichiPool: this.m.riichiPool,
      dealerDecided: this.m.dealerDecided,
      roundWind: this.roundWind,
      wallCount: this.playableWallLeft(),
      rawWallCount: this.wallLeft,
      wallState: this.wallView(),
      phase: this.phase,
      turn: this.turn,
      lastDiscard: this.lastDiscard,
      lastEvent: this.lastEvent,
      claimTile: c ? { tile: c.tile, from: c.from, kind: c.kind } : null,
      doraIndicators: this.activeDoraIndicators(),
      players: this.p.map((pl, i) => ({
        seat: i,
        seatWind: this.seatWind(i),
        score: this.m.scores[i],
        handCount: pl.hand.length,
        hand: i === s || ended ? sortTiles(pl.hand) : null,
        melds: pl.melds.map((m) => (m.concealed && i !== s && !ended ? { ...m, tiles: ['back', m.tiles[0], m.tiles[0], 'back'] } : m)),
        discards: pl.discards,
        flowers: pl.flowers,
        riichi: pl.riichi,
        riichiDiscardIdx: pl.riichiDiscardIdx,
        charlestonDone: this.phase === 'charleston' ? !!this.charlestonPicks[i] : false,
      })),
      my: {
        seat: s,
        canRoll: (this.phase === 'dice_dealer' || this.phase === 'dice_wall') && this.turn === s,
        canCharleston: this.phase === 'charleston' && !this.charlestonPicks[s],
        furiten: this.isFuriten(s),
        waits: this.variant === 'riichi' ? getShapeWaits(this.p[s].hand, this.p[s].melds) : [],
        self: this.selfActions(s),
        claim: c && c.opts[s] && !c.responses[s] ? { ...c.opts[s], tile: c.tile, kind: c.kind } : null,
        lastDraw: this.turn === s && this.phase === 'discard' ? this.lastDraw : null,
      },
      result: this.result,
      matchOver: this.m.over,
    };
  }

  toJSON() {
    const { m, ...rest } = this;
    return rest;
  }

  static fromJSON(d, match) {
    const h = Object.create(Hand.prototype);
    Object.assign(h, d);
    h.m = match;
    return h;
  }
}
