import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWall, counts } from '../src/tiles.js';
import { isWinningShape } from '../src/hand.js';
import { scoreHand, fanUnit } from '../src/scoring.js';
import { Match } from '../src/game.js';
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
