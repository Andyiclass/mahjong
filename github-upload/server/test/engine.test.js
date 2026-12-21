import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWall, shuffle, counts } from '../src/tiles.js';
import { isWinningShape } from '../src/hand.js';
import { scoreHand, fanUnit } from '../src/scoring.js';
import { scoreRiichi, scoreTaiwan, scoreAmerican } from '../src/variants.js';
import { Match } from '../src/game.js';
import { Room } from '../src/room.js';
import { botAct } from '../src/ai.js';

const T = (s) => s.trim().split(/\s+/);
const rules = { maxFan: 10, flowers: false };
const sc = (tiles, extra = {}) => scoreHand({
  concealed: T(tiles), winTile: extra.win || T(tiles)[0], selfDraw: false,
  seatWind: 0, roundWind: 0, melds: [], flowers: [], rules, ...extra,
});
const names = (r) => r.items.map((i) => i.name);

test('wall sizes', () => {
  assert.equal(buildWall(false).length, 136);
  assert.equal(buildWall(true).length, 144);
});

test('winning shapes', () => {
  assert.ok(isWinningShape(counts(T('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 1p 1p 2s 2s'))));
  assert.ok(!isWinningShape(counts(T('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 1p 3p 2s 2s'))));
  assert.ok(isWinningShape(counts(T('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 7z'))));
});

test('雞糊 / 平糊', () => {
  const r = sc('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', { win: '4s', melds: [], selfDraw: false });
  assert.ok(names(r).includes('平糊'));
  assert.ok(names(r).includes('門前清'));
  assert.equal(r.fan, 2);
});

test('清一色 + 對對糊', () => {
  const r = sc('1m 1m 1m 3m 3m 3m 5m 5m 5m 7m 7m 7m 9m 9m', { win: '9m', selfDraw: true });
  assert.ok(names(r).includes('清一色'));
  assert.ok(names(r).includes('對對糊'));
  assert.equal(r.fan, 10); // 坑坑 limit → capped at 10
});

test('混一色 對對糊 番子', () => {
  const r = scoreHand({
    concealed: T('2p 2p 2p 5z 5z 5z 9p 9p'), winTile: '9p', selfDraw: false, seatWind: 1, roundWind: 0,
    melds: [{ type: 'pung', tiles: T('1z 1z 1z') }, { type: 'pung', tiles: T('4p 4p 4p') }],
    flowers: [], rules,
  });
  // 混一色3 + 對對糊3 + 紅中1 + 圈風1 = 8
  assert.equal(r.fan, 8);
});

test('大三元 / 小三元', () => {
  const big = sc('5z 5z 5z 6z 6z 6z 7z 7z 7z 1m 2m 3m 9p 9p', { win: '3m', melds: [] });
  assert.ok(names(big).includes('大三元'));
  const small = sc('5z 5z 5z 6z 6z 6z 7z 7z 1m 2m 3m 7p 8p 9p', { win: '3m' });
  assert.ok(names(small).includes('小三元'));
  assert.ok(!names(small).some((n) => n.startsWith('番子')));
});

test('十三么 limit', () => {
  const r = sc('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 7z', { win: '7z' });
  assert.equal(r.fan, 10);
  assert.ok(r.limit);
});

test('九子連環', () => {
  const r = sc('1p 1p 1p 2p 3p 4p 5p 5p 6p 7p 8p 9p 9p 9p', { win: '5p', selfDraw: true });
  assert.ok(names(r).includes('九子連環'));
});

test('flowers', () => {
  const r = scoreHand({
    concealed: T('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s'), winTile: '4s', selfDraw: false,
    seatWind: 1, roundWind: 0, melds: [], flowers: ['2f', '6f', '3f'], rules: { maxFan: 10, flowers: true },
  });
  assert.ok(r.items.find((i) => i.name === '正花' && i.fan === 2));
});

test('fan unit tables', () => {
  assert.equal(fanUnit(3, { scoring: 'half', base: 1 }), 8);
  assert.equal(fanUnit(5, { scoring: 'half', base: 1 }), 24);
  assert.equal(fanUnit(5, { scoring: 'full', base: 2 }), 64);
  assert.equal(fanUnit(2, { scoring: 'custom', base: 1, customMult: 3 }), 9);
});

function totalTiles(h) {
  let n = h.wall.length;
  for (const p of h.p) n += p.hand.length + p.discards.length + p.flowers.length + p.melds.reduce((s, m) => s + m.tiles.length, 0);
  if (h.pendingAddKong) n += 1;
  return n;
}

test('full bot matches: tile conservation and zero-sum scores', () => {
  for (const flowers of [true, false]) {
    for (const minFan of [0, 3]) {
      const m = new Match({ flowers, minFan, rounds: 1 });
      let h = m.startHand();
      let steps = 0;
      while (true) {
        assert.equal(totalTiles(h), flowers ? 144 : 136);
        if (h.phase === 'end') {
          assert.equal(m.scores.reduce((a, b) => a + b, 0), 0);
          if (m.over) break;
          h = m.nextHand();
          continue;
        }
        const acted = [0, 1, 2, 3].some((s) => botAct(h, s));
        assert.ok(acted, 'someone must be able to act');
        assert.ok(++steps < 200000);
      }
      assert.ok(m.over);
    }
  }
});

test('claim priority: hu beats pong', () => {
  const m = new Match({ flowers: false, minFan: 0 });
  const h = m.startHand();
  // craft state
  h.p[0].hand = T('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 1p 3s 4s 5z');
  h.p[1].hand = T('1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 1p 3p 3p');
  h.p[2].hand = T('5z 5z 7z 7z 3p 3p 6p 8p 1s 3s 5s 7s 9s');
  h.p[3].hand = T('5z 1s 2s 3s 4s 5s 6s 7s 8s 9s 9s 9s 2z');
  h.p[0].hand.push('3p');
  h.turn = 0; h.phase = 'discard'; h.claim = null; h.lastDraw = '3p';
  h.discard(0, '3p');
  assert.equal(h.phase, 'claim');
  assert.ok(h.claim.opts[1].actions.includes('hu'));
  assert.ok(h.claim.opts[2].actions.includes('pong'));
  h.respond(2, 'pong');
  assert.equal(h.phase, 'claim'); // must wait for higher-priority hu
  h.respond(1, 'hu');
  assert.equal(h.phase, 'end');
  assert.equal(h.result.winner, 1);
});

test('interactive dice determines dealer, open wall, front draw and kong back draw', () => {
  const m = new Match({ flowers: false, minFan: 0 }, { interactiveDice: true });
  const h = m.startHand();
  assert.equal(h.phase, 'dice_dealer');
  // 4 walls * 17 stacks, all height 2 before dealing
  const ws0 = h.wallView();
  assert.equal(ws0.stacksPerWall, 17);
  assert.ok(ws0.walls.every((w) => w.length === 17 && w.every((x) => x === 2)));

  // Seat 0 rolls [2, 3, 2] = 7 -> (7 - 1) % 4 = seat 2 becomes dealer
  h.rollDice(0, [2, 3, 2]);
  assert.equal(h.dealer, 2);
  assert.equal(m.firstDealer, 2);
  assert.equal(h.phase, 'dice_wall');
  assert.equal(h.turn, 2);

  // Dealer (seat 2) rolls [3, 4, 4] = 11 -> openWall = (2 + 11 - 1) % 4 = 0, offset = 11
  h.rollDice(2, [3, 4, 4]);
  assert.equal(h.phase, 'discard');
  assert.equal(h.wallDice.openWall, 0);
  assert.equal(h.wallDice.offset, 11);
  // 53 tiles dealt from front (26 full stacks + 1 tile from stack 11+26=37)
  assert.equal(h.wall.length, 136 - 53);
  const ws1 = h.wallView();
  assert.equal(ws1.startStack, 11);
  assert.equal(ws1.frontStack, (11 + 26) % 68);
  assert.equal(h.wallStacks[ws1.frontStack].length, 1); // 53rd tile took upper tile, 1 left in stack
  // Back end (other side of break: stack 10) untouched since no flowers
  assert.equal(ws1.backStack, 10);
  assert.equal(h.wallStacks[10].length, 2);

  // Normal discard -> next draw takes lower tile of frontStack (1 -> 0)
  const prevFront = ws1.frontStack;
  h.p[1].hand = T('2m 4m 6m 8m 2p 4p 6p 8p 2s 4s 6s 8s 7z'); // avoid claims
  h.p[3].hand = T('2m 4m 6m 8m 2p 4p 6p 8p 2s 4s 6s 8s 7z');
  h.p[0].hand = T('2m 4m 6m 8m 2p 4p 6p 8p 2s 4s 6s 8s 7z');
  h.p[2].hand = T('1z 1z 1z 1z 3m 5m 7m 9m 3p 5p 7p 9p 3s 5s');
  // Concealed kong draws from BACK (stack 10: 2 -> 1), leaving frontStack untouched!
  h.declareKong(2, '1z');
  assert.equal(h.wallStacks[10].length, 1);
  assert.equal(h.wallStacks[prevFront].length, 1);
  assert.equal(h.wallView().lastDraw.side, 'back');

  // Discard 9m after kong (others only have 2,4,6,8 so no chow/pong) -> next seat draws from FRONT (prevFront: 1 -> 0)
  h.discard(2, '9m');
  assert.equal(h.wallStacks[prevFront].length, 0);
  assert.equal(h.wallView().frontStack, (prevFront + 1) % 68);
  assert.equal(h.wallView().lastDraw.side, 'front');
});

test('full interactive-dice bot match completes cleanly', () => {
  const m = new Match({ flowers: true, minFan: 0, rounds: 1 }, { interactiveDice: true });
  let h = m.startHand();
  let steps = 0;
  while (true) {
    assert.equal(totalTiles(h), 144);
    if (h.phase === 'end') {
      if (m.over) break;
      h = m.nextHand();
      continue;
    }
    const acted = [0, 1, 2, 3].some((s) => botAct(h, s));
    assert.ok(acted);
    assert.ok(++steps < 200000);
  }
  assert.ok(m.over);
});

test('shuffle randomness: zero clumping bias across 600 walls', () => {
  // 理論上 144 張牌中（34種×4張 + 8單張花），相鄰兩張完全相同的機率為 (34 * 4 * 3) / (144 * 143) ≈ 0.0198
  let adjSame = 0;
  let totalPairs = 0;
  for (let k = 0; k < 600; k++) {
    const w = shuffle(buildWall(true));
    for (let i = 0; i < w.length - 1; i++) {
      if (w[i] === w[i + 1]) adjSame++;
      totalPairs++;
    }
  }
  const rate = adjSame / totalPairs;
  assert.ok(rate > 0.014 && rate < 0.026, `unexpected adjacent duplicate rate: ${rate}`);
});

test('Japanese Riichi: yaku required (dora alone cannot win), chiitoitsu, furiten', () => {
  // 無役（副露後無役牌、含么九非斷么）即使有寶牌亦不可胡
  const noYaku = scoreRiichi({
    concealed: T('2m 3m 4m 7p 8p 9p 1s 1s 2z 2z 2z'),
    melds: [{ type: 'chow', tiles: T('1m 2m 3m') }],
    winTile: '4m',
    selfDraw: false,
    seatWind: 0,
    roundWind: 0,
    doraIndicators: ['1m'],
  });
  assert.equal(noYaku, null);

  // 立直 + 斷么九 + 平和 + 寶牌
  const riichiWin = scoreRiichi({
    concealed: T('2m 3m 4m 5m 6m 7m 3p 4p 5p 6s 7s 8s 4s 4s'),
    melds: [],
    winTile: '2m',
    selfDraw: false,
    seatWind: 1,
    roundWind: 0,
    doraIndicators: ['3s'], // 寶牌 4s x2
    uraIndicators: ['1m'],  // 裏寶牌 2m x1
    flags: { riichi: true, ippatsu: true },
  });
  assert.ok(riichiWin.fan >= 7);

  // 振聽測試：自己打過待牌則不可榮和，僅可自摸
  const m = new Match({ variant: 'riichi', rounds: 1 });
  const h = m.startHand();
  h.p[1].hand = T('2m 3m 4m 5m 6m 7m 3p 4p 5p 6s 7s 4s 4s'); // 聽 5s, 8s (斷么平和)
  h.p[1].allDiscarded = ['5s']; // 曾打過 5s -> 捨牌振聽！
  h.p[0].hand = T('8s 1z 1z 2z 2z 3z 3z 4z 4z 5z 5z 6z 6z 7z');
  h.turn = 0; h.phase = 'discard'; h.claim = null; h.lastDraw = '8s';
  h.discard(0, '8s');
  assert.ok(!h.claim?.opts?.[1]?.actions?.includes('hu'), 'furiten seat must not be offered Ron');
});

test('Taiwanese 16-tile: 17-tile 5-meld win, 門清一摸三, 嚦咕嚦咕', () => {
  const m = new Match({ variant: 'tw', rounds: 1 });
  const h = m.startHand();
  for (let s = 0; s < 4; s++) {
    assert.equal(h.p[s].hand.length, s === h.dealer ? 17 : 16);
  }
  const tw = scoreTaiwan({
    concealed: T('1m 2m 3m 4m 5m 6m 7m 8m 9m 2p 3p 4p 5s 5s 5s 1z 1z'),
    melds: [],
    winTile: '3m',
    selfDraw: true,
    seatWind: 0,
    roundWind: 0,
    dealerStreak: 1,
    flowers: ['1f'],
  });
  assert.ok(tw.items.some((x) => x.name.includes('門清一摸三')));
  assert.ok(tw.items.some((x) => x.name === '連1拉1'));

  const ligu = scoreTaiwan({
    concealed: T('1m 1m 3m 3m 5m 5m 7m 7m 2p 2p 4p 4p 6p 6p 5z 5z 5z'),
    melds: [],
    winTile: '5z',
    selfDraw: false,
    seatWind: 1,
    roundWind: 0,
    flowers: [],
  });
  assert.ok(ligu.items.some((x) => x.name === '嚦咕嚦咕'));
});

test('American 152-tile: Jokers in pungs (forbidden in pairs) & all 4 variants full bot games', () => {
  assert.equal(buildWall(true, true).length, 152);
  // 2468 Evens with Jokers + Flower pair
  const usOk = scoreAmerican({
    concealed: T('2m 2m 1j 4p 4p 1j 6s 8s 8s 8s 1f 3f 6m 6m'), // wait: 6s single fails
    melds: [],
  });
  assert.equal(usOk, null);

  const usWin = scoreAmerican({
    concealed: T('2m 2m 1j 4p 4p 1j 8s 8s 8s 1f 3f'),
    melds: [{ type: 'pung', tiles: T('6m 6m 1j') }],
    selfDraw: true,
  });
  assert.ok(usWin && usWin.items.some((x) => x.name.includes('2468')));

  // Pair CANNOT use a Joker in NMJL rules!
  const jokerPairIllegal = scoreAmerican({
    concealed: T('2m 2m 2m 4p 4p 4p 6s 6s 6s 8m 8m 8m 1f 1j'),
    melds: [],
    selfDraw: true,
  });
  assert.equal(jokerPairIllegal, null);

  // Full bot matches across Riichi, Taiwan 16-tile, and US 152-tile (with Charleston)
  for (const variant of ['riichi', 'tw', 'us']) {
    const m = new Match({ variant, rounds: 1 }, { interactiveDice: true });
    let h = m.startHand();
    let steps = 0;
    while (h.phase !== 'end') {
      assert.ok([0, 1, 2, 3].some((s) => botAct(h, s)));
      assert.ok(++steps < 10000);
    }
    assert.equal(h.phase, 'end');
  }
});

test('Room: 60s disconnect window + AI takeover + 30s inter-hand auto-leave', () => {
  const emitted = [];
  const fakeIo = { to: (sid) => ({ emit: (ev, data) => emitted.push({ sid, ev, data }) }) };
  const room = new Room('TEST', fakeIo);
  room.join('p1', 'Host', 's1');
  room.join('p2', 'Guest', 's2');
  room.addBot();
  room.addBot();
  room.start('p1');

  // Guest disconnects -> within 60s can reconnect to exact same seat
  const p2Seat = room.byId('p2').seat;
  room.setConnected('p2', false);
  assert.equal(room.byId('p2').connected, false);
  room.join('p2', 'Guest', 's2b');
  assert.equal(room.byId('p2').connected, true);
  assert.equal(room.byId('p2').seat, p2Seat);

  // Guest disconnects for > 60s -> rejected with expired=true and converted to AI bot
  room.setConnected('p2', false);
  room.clearExpireTimer('p2'); // clear real 60s timer for unit test exit
  room.byId('p2').disconnectedAt = Date.now() - 61_000;
  assert.throws(
    () => room.join('p2', 'Guest', 's2c'),
    (err) => err.expired === true
  );
  assert.equal(room.bySeat(p2Seat).isBot, true);

  // Add a 3rd test scenario: inter-hand 30s timeout auto-leaves unready human and advances ready human
  const room2 = new Room('TST2', fakeIo);
  room2.join('h1', 'ReadyPlayer', 'sh1');
  room2.join('h2', 'AFKPlayer', 'sh2');
  room2.addBot();
  room2.addBot();
  room2.start('h1');
  room2.match.hand.exhaust(); // end hand 1
  room2.markReady(room2.byId('h1').seat);
  assert.equal(room2.match.handNo, 1); // waiting on h2
  room2.handleNextHandTimeout();
  clearTimeout(room2.timer);
  clearTimeout(room2.botTimer);
  assert.ok(emitted.some((e) => e.sid === 'sh2' && e.ev === 'auto_left'));
  assert.equal(room2.byId('h2'), undefined); // converted to bot
  assert.equal(room2.match.handNo, 2); // ReadyPlayer advanced to Hand 2!
});

test('Audited scoring completeness: 花么九, 清么九, 海底撈月/河底撈魚, 花上自摸, 門前清, 台麻中洞/清老頭', () => {
  // 1. 香港牌：花么九 (4番，不重複疊加對對糊 3番) + 門前清 (1番，榮和 1p 故非四暗刻) = 5番
  const hmy = sc('1m 1m 1m 9m 9m 9m 1p 1p 1p 1z 1z 1z 5z 5z', {
    win: '1p',
    selfDraw: false,
    seatWind: 1,
    roundWind: 2,
  });
  assert.ok(names(hmy).includes('花么九（混么九）'));
  assert.ok(names(hmy).includes('門前清'));
  assert.ok(!names(hmy).includes('對對糊'));
  assert.equal(hmy.fan, 5);

  // 2. 香港牌：清么九 -> 爆棚
  const qmy = sc('1m 1m 1m 9m 9m 9m 1p 1p 1p 9s 9s 9s 1s 1s', { win: '1s' });
  assert.ok(qmy.limit);
  assert.ok(names(qmy).includes('清么九'));

  // 3. 香港牌：海底撈月（自摸最後一張）與 河底撈魚（食銃最後一張）皆有 +1 番
  const haidiZimo = sc('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', {
    win: '4s',
    selfDraw: true,
    flags: { lastTile: true },
  });
  assert.ok(names(haidiZimo).includes('海底撈月'));

  const hediRon = sc('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', {
    win: '4s',
    selfDraw: false,
    flags: { lastTile: true },
  });
  assert.ok(names(hediRon).some((n) => n.includes('海底撈月')));

  // 4. 香港牌：花上自摸 (+1番) & 八仙過海 (8花直胡爆棚)
  const flowerWin = sc('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', {
    win: '4s',
    selfDraw: true,
    flags: { flowerDraw: true },
  });
  assert.ok(names(flowerWin).includes('花上自摸'));

  const eightFlowers = scoreHand({
    concealed: T('1m 3m 5m 7p 9p 2s 4s 6s 8s 1z 2z 3z 4z 5z'), // 非胡牌形亦可直胡八仙過海
    melds: [],
    winTile: '5z',
    selfDraw: true,
    seatWind: 0,
    roundWind: 0,
    flowers: T('1f 2f 3f 4f 5f 6f 7f 8f'),
    rules: { maxFan: 10, flowers: true },
  });
  assert.ok(eightFlowers && eightFlowers.limit && names(eightFlowers).includes('八仙過海'));

  // 5. 日麻：混全帶么九不可把 7m 雀頭誤判為么九
  const fakeChanta = scoreRiichi({
    concealed: T('1m 2m 3m 7p 8p 9p 7s 8s 9s 7m 7m'),
    melds: [{ type: 'chow', tiles: T('1s 2s 3s') }],
    winTile: '3m',
    selfDraw: false,
    seatWind: 1,
    roundWind: 0,
  });
  assert.equal(fakeChanta, null);

  // 6. 台灣 16 張：中洞（嵌張獨聽 1台）與 清老頭（清么九 8台）
  const twKanchan = scoreTaiwan({
    concealed: T('1m 2m 3m 4p 5p 6p 7p 8p 9p 2s 3s 4s 6s 8s 2z 2z 7s'),
    melds: [],
    winTile: '7s',
    selfDraw: false,
    seatWind: 1,
    roundWind: 0,
    flowers: ['1f'],
  });
  assert.ok(twKanchan.items.some((x) => x.name.includes('中洞')));

  const twChinroutou = scoreTaiwan({
    concealed: T('1m 1m 1m 9m 9m 9m 1p 1p 1p 9p 9p 9p 1s 1s 1s 9s 9s'),
    melds: [],
    winTile: '9s',
    selfDraw: false,
    seatWind: 1,
    roundWind: 0,
    flowers: [],
  });
  assert.ok(twChinroutou.items.some((x) => x.name.includes('清老頭')));
});
