import { toIdx, counts } from './tiles.js';

// 簡單 AI：能糊就糊、碰有番的字牌、打最孤立的牌
function tileValue(t, hand, h, s) {
  const c = counts(hand);
  const i = toIdx(t);
  let v = (c[i] - 1) * 4;
  if (i >= 27) {
    const valued = i >= 31 || i === 27 + h.seatWind(s) || i === 27 + h.roundWind;
    if (valued && c[i] >= 2) v += 3;
    return v;
  }
  const pos = i % 9;
  for (const d of [-2, -1, 1, 2]) {
    const p = pos + d;
    if (p < 0 || p > 8) continue;
    v += c[i + d] * (Math.abs(d) === 1 ? 2 : 1);
  }
  if (pos === 0 || pos === 8) v -= 0.5;
  return v + 0.1;
}

export function chooseDiscard(h, s) {
  const hand = h.p[s].hand;
  let best = hand[0], bv = Infinity;
  for (const t of new Set(hand)) {
    const v = tileValue(t, hand, h, s) + Math.random() * 0.05;
    if (v < bv) { bv = v; best = t; }
  }
  return best;
}

/** Perform one bot step for seat s. Returns true if acted. */
export function botAct(h, s) {
  if ((h.phase === 'dice_dealer' || h.phase === 'dice_wall') && h.turn === s) {
    h.rollDice(s);
    return true;
  }
  if (h.phase === 'claim' && h.claim?.opts[s] && !h.claim.responses[s]) {
    const o = h.claim.opts[s];
    const t = h.claim.tile;
    const i = toIdx(t);
    if (o.actions.includes('hu')) return h.respond(s, 'hu'), true;
    const valued = i >= 31 || i === 27 + h.seatWind(s) || i === 27 + h.roundWind;
    if (o.actions.includes('kong') && valued) return h.respond(s, 'kong'), true;
    if (o.actions.includes('pong') && (valued || h.p[s].melds.length > 0)) return h.respond(s, 'pong'), true;
    h.respond(s, 'pass');
    return true;
  }
  if (h.phase === 'discard' && h.turn === s) {
    const sa = h.selfActions(s);
    if (sa.zimo) return h.zimo(s), true;
    const k = sa.kongs[0];
    if (k) return h.declareKong(s, k.tile), true;
    h.discard(s, chooseDiscard(h, s));
    return true;
  }
  return false;
}
