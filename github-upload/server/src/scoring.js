import { toIdx, counts } from './tiles.js';
import { decompositions, isThirteenOrphans } from './hand.js';

// 香港麻雀計番引擎
export const LIMIT = 'LIMIT';
const isHonor = (i) => i >= 27;
const isTerm = (i) => i < 27 && (i % 9 === 0 || i % 9 === 8);
const suitOf = (i) => (i < 27 ? Math.floor(i / 9) : 3);
const DRAGON_NAME = { 31: '紅中', 32: '發財', 33: '白板' };

function patternItems(all, pair, seatWind, roundWind) {
  const items = [];
  const idxs = all.flatMap((m) => (m.type === 'chow' ? [m.idx, m.idx + 1, m.idx + 2] : [m.idx])).concat([pair]);
  const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
  const honors = idxs.some(isHonor);
  const pungs = all.filter((m) => m.type === 'pung');
  const chows = all.filter((m) => m.type === 'chow');
  const dragonP = pungs.filter((m) => m.idx >= 31);
  const windP = pungs.filter((m) => m.idx >= 27 && m.idx <= 30).length;
  const allHonor = idxs.every(isHonor);
  const allTerm = idxs.every(isTerm);
  const allTermHon = idxs.every((i) => isHonor(i) || isTerm(i));

  if (allHonor) items.push(['字一色', LIMIT]);
  if (allTerm) items.push(['清么九', LIMIT]);
  if (windP === 4) items.push(['大四喜', LIMIT]);
  else if (windP === 3 && pair >= 27 && pair <= 30) items.push(['小四喜', LIMIT]);
  if (pungs.filter((m) => m.concealed).length === 4) items.push(['坑坑糊（四暗刻）', LIMIT]);
  if (all.filter((m) => m.kong).length === 4) items.push(['十八羅漢', LIMIT]);

  if (dragonP.length === 3) items.push(['大三元', 8]);
  else if (dragonP.length === 2 && pair >= 31) items.push(['小三元', 5]);
  else for (const m of dragonP) items.push([`番子（${DRAGON_NAME[m.idx]}）`, 1]);

  if (pungs.some((m) => m.idx === 27 + seatWind)) items.push(['門風', 1]);
  if (pungs.some((m) => m.idx === 27 + roundWind)) items.push(['圈風', 1]);

  if (!allHonor) {
    if (suits.size === 1 && !honors) items.push(['清一色', 7]);
    else if (suits.size === 1 && honors) items.push(['混一色', 3]);
  }
  if (chows.length === 0) items.push(['對對糊', 3]);
  if (pungs.length === 0) items.push(['平糊', 1]);
  if (allTermHon && !allHonor && !allTerm) items.push(['混么九', 1]);
  return items;
}

function isNineGates(concealed, winTile) {
  const rest = [...concealed];
  rest.splice(rest.indexOf(winTile), 1);
  const c = counts(rest);
  for (let s = 0; s < 3; s++) {
    const seg = c.slice(s * 9, s * 9 + 9);
    if (seg.reduce((a, b) => a + b, 0) !== 13) continue;
    const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    if (need.every((n, k) => seg[k] === n)) return true;
  }
  return false;
}

function commonItems(ctx, hasOpen) {
  const { selfDraw, flowers = [], rules, flags = {}, seatWind } = ctx;
  const items = [];
  if (selfDraw) items.push(['自摸', 1]);
  if (!hasOpen) items.push(['門前清', 1]);
  if (rules.flowers) {
    if (flowers.length === 0) items.push(['無花', 1]);
    else {
      const nums = flowers.map((f) => Number(f[0]));
      const own = nums.filter((n) => (n - 1) % 4 === seatWind).length;
      if (own) items.push(['正花', own]);
      if ([1, 2, 3, 4].every((n) => nums.includes(n))) items.push(['一台花（四季）', 2]);
      if ([5, 6, 7, 8].every((n) => nums.includes(n))) items.push(['一台花（四君子）', 2]);
      if (flowers.length === 8) items.push(['八仙過海', LIMIT]);
    }
  }
  if (flags.kongDraw && selfDraw) items.push(['槓上開花', 1]);
  if (flags.lastTile && selfDraw) items.push(['海底撈月', 1]);
  if (flags.robKong) items.push(['搶槓', 1]);
  if (flags.heaven) items.push(['天糊', LIMIT]);
  if (flags.earth) items.push(['地糊', LIMIT]);
  return items;
}

/**
 * ctx: { concealed (incl. win tile), melds: [{type:'chow'|'pung'|'kong', tiles, concealed}],
 *        winTile, selfDraw, seatWind, roundWind, flowers, rules:{maxFan, flowers}, flags }
 * returns { fan, items:[{name,fan}], limit } or null if not a winning hand
 */
export function scoreHand(ctx) {
  const { concealed, melds = [], winTile, selfDraw, seatWind, roundWind, rules } = ctx;
  const cap = rules.maxFan;
  const c = counts(concealed);
  const hasOpen = melds.some((m) => !m.concealed);
  const exposed = melds.map((m) => ({
    type: m.type === 'chow' ? 'chow' : 'pung',
    kong: m.type === 'kong',
    idx: Math.min(...m.tiles.map(toIdx)),
    concealed: !!m.concealed,
  }));
  const candidates = [];
  if (melds.length === 0 && isThirteenOrphans(c)) candidates.push([['十三么', LIMIT]]);
  const winIdx = toIdx(winTile);
  for (const d of decompositions(c)) {
    const mine = d.melds.map((m) => ({
      ...m, kong: false,
      concealed: m.type === 'pung' && !(m.idx === winIdx && !selfDraw),
    }));
    const items = patternItems([...mine, ...exposed], d.pair, seatWind, roundWind);
    if (melds.length === 0 && isNineGates(concealed, winTile)) items.push(['九子連環', LIMIT]);
    candidates.push(items);
  }
  if (!candidates.length) return null;
  const common = commonItems(ctx, hasOpen);
  let best = null;
  for (const pat of candidates) {
    const all = [...pat, ...common];
    const limit = all.some(([, f]) => f === LIMIT);
    const raw = all.reduce((s, [, f]) => s + (f === LIMIT ? 0 : f), 0);
    const fan = limit ? cap : Math.min(raw, cap);
    const res = {
      fan, limit, raw: limit ? cap : raw,
      items: all.map(([name, f]) => ({ name, fan: f === LIMIT ? '爆棚' : f })),
    };
    if (!best || res.fan > best.fan || (res.fan === best.fan && res.raw > best.raw)) best = res;
  }
  if (best.items.length === 0) best.items.push({ name: '雞糊', fan: 0 });
  return best;
}

// 每番對應的基本單位
const HALF = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384];
export function fanUnit(fan, rules) {
  const base = Number(rules.base) || 1;
  if (rules.scoring === 'full') return base * 2 ** fan;
  if (rules.scoring === 'custom') return Math.round(base * Math.pow(Number(rules.customMult) || 2, fan));
  return base * (HALF[fan] ?? HALF[HALF.length - 1]);
}
