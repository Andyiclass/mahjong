import { toIdx, counts } from './tiles.js';
import { decompositions, isThirteenOrphans, isSevenPairs } from './hand.js';

// 香港麻雀（廣東牌）完整計番引擎
export const LIMIT = 'LIMIT';
const isHonor = (i) => i >= 27;
const isTerm = (i) => i < 27 && (i % 9 === 0 || i % 9 === 8);
const isSimple = (i) => i < 27 && i % 9 >= 1 && i % 9 <= 7;
const suitOf = (i) => (i < 27 ? Math.floor(i / 9) : 3);
const DRAGON_NAME = { 31: '紅中', 32: '發財', 33: '白板' };
const WIND_NAME = ['東', '南', '西', '北'];

function patternItems(all, pair, seatWind, roundWind, hasOpen, selfDraw, rules) {
  const items = [];
  const idxs = all.flatMap((m) => (m.type === 'chow' ? [m.idx, m.idx + 1, m.idx + 2] : [m.idx])).concat([pair]);
  const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
  const honors = idxs.some(isHonor);
  const pungs = all.filter((m) => m.type === 'pung');
  const chows = all.filter((m) => m.type === 'chow');
  const concealedPungs = pungs.filter((m) => m.concealed).length;
  const dragonP = pungs.filter((m) => m.idx >= 31);
  const windP = pungs.filter((m) => m.idx >= 27 && m.idx <= 30).length;
  const allHonor = idxs.every(isHonor);
  const allTerm = idxs.every(isTerm);
  const allTermHon = idxs.every((i) => isHonor(i) || isTerm(i));

  // 爆棚大牌型
  if (allHonor) items.push(['字一色', LIMIT]);
  if (allTerm) items.push(['清么九', LIMIT]);
  if (windP === 4) items.push(['大四喜', LIMIT]);
  if (concealedPungs === 4) items.push(['坎坎胡（四暗刻）', LIMIT]);
  if (all.filter((m) => m.kong).length === 4) items.push(['十八羅漢（四槓子）', LIMIT]);

  // 三元牌：大三元(8) / 小三元(5) / 單組番子(1)
  if (dragonP.length === 3) items.push(['大三元', 8]);
  else if (dragonP.length === 2 && pair >= 31) items.push(['小三元', 5]);
  else for (const m of dragonP) items.push([`番子（${DRAGON_NAME[m.idx]}）`, 1]);

  // 風牌：小四喜(6番，可疊加混一色/對對糊/字一色) 或 門風/圈風(各1番)
  if (windP === 3 && pair >= 27 && pair <= 30) {
    items.push(['小四喜', 6]);
  } else if (windP < 4) {
    if (pungs.some((m) => m.idx === 27 + seatWind)) items.push([`門風（${WIND_NAME[seatWind]}）`, 1]);
    if (pungs.some((m) => m.idx === 27 + roundWind)) items.push([`圈風（${WIND_NAME[roundWind]}）`, 1]);
  }

  // 清一色(7) / 混一色(3)
  if (!allHonor) {
    if (suits.size === 1 && !honors) items.push(['清一色', 7]);
    else if (suits.size === 1 && honors) items.push(['混一色', 3]);
  }

  // 花么九（混么九，4番，已含對對糊性質不重複計對對糊）/ 對對糊(3) / 平糊(1)
  if (allTermHon && !allHonor && !allTerm && chows.length === 0) {
    items.push(['花么九（混么九）', 4]);
  } else if (chows.length === 0 && !allHonor && !allTerm) {
    items.push(['對對糊', 3]);
  }
  if (pungs.length === 0) items.push(['平糊', 1]);

  // 全求人：4 組皆為上/碰/明槓公開副露，最後單吊食銃胡牌 (1番)
  if (hasOpen && all.every((m) => !m.concealed) && all.filter((m) => m.fromOpened).length === 4 && !selfDraw) {
    items.push(['全求人', 1]);
  }

  // 新章港麻可選額外番種（一般高、斷么九、三暗刻、三相逢、一條龍、全帶么）
  if (rules.hkNewStyle) {
    if (idxs.every(isSimple)) items.push(['斷么九', 1]);
    if (concealedPungs === 3) items.push(['三暗刻', 2]);
    if (!hasOpen && chows.length >= 2) {
      const cc = {};
      for (const ch of chows) cc[ch.idx] = (cc[ch.idx] || 0) + 1;
      const pairs = Object.values(cc).reduce((s, v) => s + Math.floor(v / 2), 0);
      if (pairs >= 1) items.push(['一般高', pairs]);
    }
    for (let pos = 0; pos <= 6; pos++) {
      if ([0, 1, 2].every((s) => chows.some((ch) => ch.idx === s * 9 + pos))) {
        items.push(['三相逢（三色同順）', 2]);
        break;
      }
    }
    for (let s = 0; s < 3; s++) {
      if ([0, 3, 6].every((pos) => chows.some((ch) => ch.idx === s * 9 + pos))) {
        items.push(['一條龍（一氣通貫）', 2]);
        break;
      }
    }
    const pairTermHon = isHonor(pair) || isTerm(pair);
    const meldsTermHon = all.every((m) =>
      m.type === 'chow' ? (m.idx % 9 === 0 || m.idx % 9 === 6) : (isHonor(m.idx) || isTerm(m.idx))
    );
    if (chows.length > 0 && pairTermHon && meldsTermHon) {
      items.push([honors ? '混全帶么' : '純全帶么', honors ? 2 : 3]);
    }
  }

  return items;
}

function isNineGates(concealed, winTile) {
  const rest = [...concealed];
  const k = rest.indexOf(winTile);
  if (k >= 0) rest.splice(k, 1);
  const c = counts(rest);
  for (let s = 0; s < 3; s++) {
    const seg = c.slice(s * 9, s * 9 + 9);
    if (seg.reduce((a, b) => a + b, 0) !== 13) continue;
    const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    if (need.every((n, j) => seg[j] === n)) return true;
  }
  return false;
}

function commonItems(ctx, hasOpen) {
  const { selfDraw, flowers = [], rules, flags = {}, seatWind } = ctx;
  const items = [];
  if (selfDraw) items.push(['自摸', 1]);
  if (!hasOpen) items.push(['門前清', 1]);

  if (rules.flowers) {
    if (flowers.length === 0) {
      items.push(['無花', 1]);
    } else if (flowers.length === 8) {
      items.push(['八仙過海', LIMIT]);
    } else {
      const nums = flowers.map((f) => Number(f[0]));
      const allSeasons = [1, 2, 3, 4].every((n) => nums.includes(n));
      const allPlants = [5, 6, 7, 8].every((n) => nums.includes(n));
      if (allSeasons) items.push(['一台花（春夏秋冬）', 2]);
      if (allPlants) items.push(['一台花（梅蘭菊竹）', 2]);
      // 一台花已包含該組的正花；未成一台花的另一組若有正花則照計 +1 番
      let own = 0;
      for (const n of nums) {
        if (allSeasons && n <= 4) continue;
        if (allPlants && n >= 5) continue;
        if ((n - 1) % 4 === seatWind) own++;
      }
      if (own > 0) items.push(['正花', own]);
    }
  }

  if (flags.doubleKongDraw && selfDraw) items.push(['槓上槓開花', LIMIT]);
  else if (flags.kongDraw && selfDraw) items.push(['槓上開花', 1]);
  else if (flags.flowerDraw && selfDraw) items.push(['花上自摸', 1]);

  // 海底撈月（最後一張自摸）與 河底撈魚/海底銃（最後一張食銃）皆計 1 番（不與槓上開花重複）
  if (flags.lastTile && selfDraw && !flags.kongDraw) items.push(['海底撈月', 1]);
  else if (flags.lastTile && !selfDraw) items.push(['海底撈月（河底撈魚）', 1]);

  if (flags.robKong) items.push(['搶槓', 1]);
  if (flags.heaven) items.push(['天糊', LIMIT]);
  else if (flags.earth) items.push(['地糊', LIMIT]);
  else if (flags.humanHand) items.push(['人糊', LIMIT]);

  return items;
}

export function scoreHand(ctx) {
  const { concealed, melds = [], winTile, selfDraw, seatWind, roundWind, flowers = [], rules } = ctx;
  const cap = rules.maxFan;

  // 八仙過海：集齊 8 張花牌可直接自摸爆棚胡牌（無需湊齊 4 面子 1 眼）
  if (rules.flowers && flowers.length === 8 && selfDraw) {
    return { fan: cap, limit: true, raw: cap, items: [{ name: '八仙過海', fan: '爆棚' }] };
  }

  const c = counts(concealed);
  const hasOpen = melds.some((m) => !m.concealed);
  const exposed = melds.map((m) => ({
    type: m.type === 'chow' ? 'chow' : 'pung',
    kong: m.type === 'kong',
    idx: Math.min(...m.tiles.map(toIdx)),
    concealed: !!m.concealed,
    fromOpened: !m.concealed,
  }));

  const candidates = [];
  if (melds.length === 0 && isThirteenOrphans(c)) candidates.push([['十三么', LIMIT]]);

  // 新章港麻支援七對子 (3番，可疊加清一色/混一色/花么九/清么九/字一色)
  if (rules.hkNewStyle && melds.length === 0 && isSevenPairs(c, true)) {
    const idxs = [];
    for (let i = 0; i < 34; i++) if (c[i] >= 2) idxs.push(i);
    const sp = [['七對子', 3]];
    if (idxs.every(isHonor)) sp.push(['字一色', LIMIT]);
    else if (idxs.every(isTerm)) sp.push(['清么九', LIMIT]);
    else {
      if (idxs.every((i) => isHonor(i) || isTerm(i))) sp.push(['花么九（混么九）', 4]);
      const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
      const honors = idxs.some(isHonor);
      if (suits.size === 1 && !honors) sp.push(['清一色', 7]);
      else if (suits.size === 1 && honors) sp.push(['混一色', 3]);
      if (idxs.every(isSimple)) sp.push(['斷么九', 1]);
    }
    candidates.push(sp);
  }

  const winIdx = toIdx(winTile);
  for (const d of decompositions(c)) {
    // 若榮和牌可歸入順子，則同牌暗刻維持暗刻資格！
    const winFitsChow = !selfDraw && d.melds.some((m) => m.type === 'chow' && winIdx >= m.idx && winIdx <= m.idx + 2);
    let brokeOnePung = false;
    const mine = d.melds.map((m) => {
      let isConc = m.type === 'pung';
      if (isConc && !selfDraw && m.idx === winIdx && !winFitsChow && !brokeOnePung) {
        isConc = false;
        brokeOnePung = true;
      }
      return { ...m, kong: false, concealed: isConc, fromOpened: false };
    });
    const items = patternItems([...mine, ...exposed], d.pair, seatWind, roundWind, hasOpen, selfDraw, rules);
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
      fan,
      limit,
      raw: limit ? cap : raw,
      items: all.map(([name, f]) => ({ name, fan: f === LIMIT ? '爆棚' : f })),
    };
    if (!best || res.fan > best.fan || (res.fan === best.fan && res.raw > best.raw)) best = res;
  }
  if (best.items.length === 0) best.items.push({ name: '雞糊', fan: 0 });
  return best;
}

const HALF = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384];
export function fanUnit(fan, rules) {
  const base = Number(rules.base) || 1;
  if (rules.scoring === 'full') return base * 2 ** fan;
  if (rules.scoring === 'custom') return Math.round(base * Math.pow(Number(rules.customMult) || 2, fan));
  return base * (HALF[fan] ?? HALF[HALF.length - 1]);
}
