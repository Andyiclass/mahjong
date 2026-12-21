import { toIdx, counts, doraFromIndicator, isFlower, isJoker, ALL_34 } from './tiles.js';
import { decompositions, isThirteenOrphans, isSevenPairs, isLiguLigu } from './hand.js';
import { scoreHand as scoreHK } from './scoring.js';

export const VARIANT_INFO = {
  hk: {
    id: 'hk',
    name: '香港麻雀（廣東牌）',
    short: '🇭🇰 香港廣東牌',
    unitLabel: '番',
    handSize: 13,
    deadWall: 0,
    startScore: 0,
    desc: '13 張手牌 · 支援花牌開關、3 番起糊或 0 番雞糊、半辣上/全辣上計分。',
  },
  riichi: {
    id: 'riichi',
    name: '日本麻雀（立直麻雀）',
    short: '🇯🇵 日本立直麻雀',
    unitLabel: '飜',
    handSize: 13,
    deadWall: 14,
    startScore: 25000,
    desc: '136 張無花 · 25,000 點起 · 14 張王牌與寶牌指示牌 · 支援立直、一發、振聽限制、1 役起糊與荒牌流局聽牌罰符。',
  },
  tw: {
    id: 'tw',
    name: '台灣麻將（十六張）',
    short: '🇹🇼 台灣十六張',
    unitLabel: '台',
    handSize: 16,
    deadWall: 16,
    startScore: 0,
    desc: '144 張含八花 · 16 張手牌（5 面子 + 1 眼共 17 張胡牌）· 留 16 張海底 · 莊家連莊拉莊、門清一摸三、嚦咕嚦咕。',
  },
  us: {
    id: 'us',
    name: '美國麻將（NMJL 美麻）',
    short: '🇺🇸 美國麻將',
    unitLabel: '分',
    handSize: 13,
    deadWall: 0,
    startScore: 0,
    desc: '152 張（含 8 張花牌入牌 + 8 張 Joker 百搭）· 開局 Charleston 換三張 · 禁上牌（無順子）· 支援換百搭與美麻牌型卡。',
  },
};

const isHonor = (i) => i >= 27;
const isTerm = (i) => i < 27 && (i % 9 === 0 || i % 9 === 8);
const isSimple = (i) => i < 27 && i % 9 >= 1 && i % 9 <= 7;
const suitOf = (i) => (i < 27 ? Math.floor(i / 9) : 3);
const DRAGON_NAME = { 31: '中', 32: '發', 33: '白' };
const WIND_NAME = ['東', '南', '西', '北'];
const GREEN_IDXS = new Set([10, 11, 12, 14, 16, 32]); // 2s,3s,4s,6s,8s,發

function isNineGates34(concealed, winTile) {
  const rest = [...concealed];
  const k = rest.indexOf(winTile);
  if (k >= 0) rest.splice(k, 1);
  const c = counts(rest);
  for (let s = 0; s < 3; s++) {
    const seg = c.slice(s * 9, s * 9 + 9);
    if (seg.reduce((a, b) => a + b, 0) !== 13) continue;
    if ([3, 1, 1, 1, 1, 1, 1, 1, 3].every((n, j) => seg[j] === n)) return true;
  }
  return false;
}

// ============================================================================
// 1. 日本立直麻雀 (Riichi Mahjong) 計飜、符數與點數引擎
// ============================================================================
export function scoreRiichi(ctx) {
  const {
    concealed, melds = [], winTile, selfDraw, seatWind, roundWind,
    flags = {}, doraIndicators = [], uraIndicators = [],
  } = ctx;

  if (concealed.some((t) => isFlower(t) || isJoker(t))) return null;
  const c = counts(concealed);
  const menzen = melds.every((m) => !!m.concealed);
  const winIdx = toIdx(winTile);
  if (winIdx < 0) return null;

  const exposed = melds.map((m) => ({
    type: m.type === 'chow' ? 'chow' : 'pung',
    kong: m.type === 'kong',
    idx: Math.min(...m.tiles.map(toIdx)),
    concealed: !!m.concealed,
  }));

  const allTiles = [...concealed, ...melds.flatMap((m) => m.tiles)];
  const doraList = doraIndicators.map(doraFromIndicator).filter(Boolean);
  const uraList = flags.riichi ? uraIndicators.map(doraFromIndicator).filter(Boolean) : [];
  const doraCount = doraList.reduce((s, dt) => s + allTiles.filter((t) => t === dt).length, 0);
  const uraCount = uraList.reduce((s, dt) => s + allTiles.filter((t) => t === dt).length, 0);

  const candidates = [];

  // 國士無雙 (十三么)
  if (melds.length === 0 && isThirteenOrphans(c)) {
    candidates.push({ yakuman: 1, items: [['國士無雙', '役滿']], fu: 30 });
  }

  // 七對子 (門清限定，7種不同對子，固定 25 符 2 飜)
  if (melds.length === 0 && isSevenPairs(c, false)) {
    const idxs = [];
    for (let i = 0; i < 34; i++) if (c[i] === 2) idxs.push(i);
    if (idxs.every(isHonor)) {
      candidates.push({ yakuman: 1, items: [['字一色', '役滿']], fu: 25 });
    } else {
      const yaku = [['七對子', 2]];
      if (flags.doubleRiichi) yaku.push(['兩立直', 2]);
      else if (flags.riichi) yaku.push(['立直', 1]);
      if (flags.ippatsu) yaku.push(['一發', 1]);
      if (selfDraw) yaku.push(['門前清自摸和', 1]);
      if (idxs.every(isSimple)) yaku.push(['斷么九', 1]);
      if (idxs.every((i) => isHonor(i) || isTerm(i))) yaku.push(['混老頭', 2]);
      const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
      const hasHon = idxs.some(isHonor);
      if (suits.size === 1 && !hasHon) yaku.push(['清一色', 6]);
      else if (suits.size === 1 && hasHon) yaku.push(['混一色', 3]);
      if (flags.lastTile && selfDraw && !flags.kongDraw) yaku.push(['海底摸月', 1]);
      if (flags.lastTile && !selfDraw) yaku.push(['河底撈魚', 1]);
      if (flags.humanHand && !selfDraw) yaku.push(['人和', 5]);
      candidates.push({ yakuman: 0, items: yaku, fu: 25 });
    }
  }

  // 標準 4 面子 + 1 雀頭
  for (const d of decompositions(c)) {
    const winFitsChow = !selfDraw && d.melds.some((m) => m.type === 'chow' && winIdx >= m.idx && winIdx <= m.idx + 2);
    let brokeOnePung = false;
    const mine = d.melds.map((m) => {
      let isConc = m.type === 'pung';
      if (isConc && !selfDraw && m.idx === winIdx && !winFitsChow && !brokeOnePung) {
        isConc = false;
        brokeOnePung = true;
      }
      return { ...m, kong: false, concealed: isConc };
    });
    const all = [...mine, ...exposed];
    const pair = d.pair;
    const idxs = all.flatMap((m) => (m.type === 'chow' ? [m.idx, m.idx + 1, m.idx + 2] : [m.idx])).concat([pair]);
    const pungs = all.filter((m) => m.type === 'pung');
    const chows = all.filter((m) => m.type === 'chow');
    const concealedPungs = pungs.filter((m) => m.concealed).length;
    const kongs = all.filter((m) => m.kong).length;
    const dragonP = pungs.filter((m) => m.idx >= 31);
    const windP = pungs.filter((m) => m.idx >= 27 && m.idx <= 30);

    // 役滿判定
    const ym = [];
    if (flags.heaven) ym.push(['天和', '役滿']);
    if (flags.earth) ym.push(['地和', '役滿']);
    if (concealedPungs === 4) ym.push(['四暗刻', '役滿']);
    if (dragonP.length === 3) ym.push(['大三元', '役滿']);
    if (windP.length === 4) ym.push(['大四喜', '役滿']);
    else if (windP.length === 3 && pair >= 27 && pair <= 30) ym.push(['小四喜', '役滿']);
    if (idxs.every(isHonor)) ym.push(['字一色', '役滿']);
    if (idxs.every(isTerm)) ym.push(['清老頭', '役滿']);
    if (idxs.every((i) => GREEN_IDXS.has(i))) ym.push(['綠一色', '役滿']);
    if (kongs === 4) ym.push(['四槓子', '役滿']);
    if (melds.length === 0 && isNineGates34(concealed, winTile)) ym.push(['九蓮寶燈', '役滿']);
    if (ym.length > 0) {
      candidates.push({ yakuman: ym.length, items: ym, fu: 30 });
      continue;
    }

    const yaku = [];
    if (flags.doubleRiichi && menzen) yaku.push(['兩立直', 2]);
    else if (flags.riichi && menzen) yaku.push(['立直', 1]);
    if (flags.ippatsu && menzen) yaku.push(['一發', 1]);
    if (menzen && selfDraw) yaku.push(['門前清自摸和', 1]);

    // 平和判定：門清、4順子、非役牌雀頭、兩面聽
    const valuedPair = pair >= 31 || pair === 27 + seatWind || pair === 27 + roundWind;
    const isRyanmen = mine.some((m) => {
      if (m.type !== 'chow') return false;
      const pos = m.idx % 9;
      return (winIdx === m.idx && pos <= 5) || (winIdx === m.idx + 2 && pos >= 1);
    });
    const isPinfu = menzen && chows.length === 4 && !valuedPair && isRyanmen;
    if (isPinfu) yaku.push(['平和', 1]);

    if (idxs.every(isSimple)) yaku.push(['斷么九', 1]);

    // 一盃口 / 二盃口 (門清限定)
    if (menzen && chows.length >= 2) {
      const chowCounts = {};
      for (const ch of chows) chowCounts[ch.idx] = (chowCounts[ch.idx] || 0) + 1;
      const pairsOfChows = Object.values(chowCounts).reduce((s, v) => s + Math.floor(v / 2), 0);
      if (pairsOfChows === 2) yaku.push(['二盃口', 3]);
      else if (pairsOfChows === 1) yaku.push(['一盃口', 1]);
    }

    // 役牌
    if (dragonP.length === 2 && pair >= 31) yaku.push(['小三元', 2]);
    for (const m of dragonP) yaku.push([`役牌（${DRAGON_NAME[m.idx]}）`, 1]);
    if (pungs.some((m) => m.idx === 27 + seatWind)) yaku.push([`自風（${WIND_NAME[seatWind]}）`, 1]);
    if (pungs.some((m) => m.idx === 27 + roundWind)) yaku.push([`場風（${WIND_NAME[roundWind]}）`, 1]);

    // 三色同順
    for (let pos = 0; pos <= 6; pos++) {
      if ([0, 1, 2].every((s) => chows.some((ch) => ch.idx === s * 9 + pos))) {
        yaku.push(['三色同順', menzen ? 2 : 1]);
        break;
      }
    }
    // 一氣通貫
    for (let s = 0; s < 3; s++) {
      if ([0, 3, 6].every((pos) => chows.some((ch) => ch.idx === s * 9 + pos))) {
        yaku.push(['一氣通貫', menzen ? 2 : 1]);
        break;
      }
    }
    // 三色同刻
    for (let pos = 0; pos <= 8; pos++) {
      if ([0, 1, 2].every((s) => pungs.some((p) => p.idx === s * 9 + pos))) {
        yaku.push(['三色同刻', 2]);
        break;
      }
    }

    if (pungs.length === 4) yaku.push(['對對和', 2]);
    if (concealedPungs === 3) yaku.push(['三暗刻', 2]);
    if (kongs === 3) yaku.push(['三槓子', 2]);

    // 混老頭（花么九）/ 純全帶么九 / 混全帶么九
    const pairTermHon = isHonor(pair) || isTerm(pair);
    const meldsTermHon = all.every((m) =>
      m.type === 'chow' ? (m.idx % 9 === 0 || m.idx % 9 === 6) : (isHonor(m.idx) || isTerm(m.idx))
    );
    if (idxs.every((i) => isHonor(i) || isTerm(i))) {
      yaku.push(['混老頭', 2]);
    } else if (pairTermHon && meldsTermHon && chows.length > 0) {
      if (!idxs.some(isHonor)) yaku.push(['純全帶么九', menzen ? 3 : 2]);
      else yaku.push(['混全帶么九', menzen ? 2 : 1]);
    }

    // 清一色 / 混一色
    const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
    const hasHon = idxs.some(isHonor);
    if (suits.size === 1 && !hasHon) yaku.push(['清一色', menzen ? 6 : 5]);
    else if (suits.size === 1 && hasHon) yaku.push(['混一色', menzen ? 3 : 2]);

    if (flags.kongDraw && selfDraw) yaku.push(['嶺上開花', 1]);
    else if (flags.lastTile && selfDraw) yaku.push(['海底摸月', 1]);
    if (flags.lastTile && !selfDraw) yaku.push(['河底撈魚', 1]);
    if (flags.robKong) yaku.push(['搶槓', 1]);
    if (flags.humanHand && !selfDraw) yaku.push(['人和', 5]);

    // 無役不可胡牌（寶牌不算起糊役！）
    if (yaku.length === 0) continue;

    // 計算符數
    let fu = 20;
    if (isPinfu && selfDraw) fu = 20;
    else if (!isPinfu) {
      if (menzen && !selfDraw) fu += 10;
      if (selfDraw) fu += 2;
      if (pair >= 31) fu += 2;
      if (pair === 27 + seatWind) fu += 2;
      if (pair === 27 + roundWind) fu += 2;
      for (const m of pungs) {
        let mfu = isHonor(m.idx) || isTerm(m.idx) ? 4 : 2;
        if (m.concealed) mfu *= 2;
        if (m.kong) mfu *= 4;
        fu += mfu;
      }
      if (!isRyanmen) fu += 2;
      fu = Math.max(30, Math.ceil(fu / 10) * 10);
    } else {
      fu = 30; // 門清平和榮和 30 符
    }

    candidates.push({ yakuman: 0, items: yaku, fu });
  }

  if (!candidates.length) return null;

  const isDealer = seatWind === 0;
  let best = null;
  for (const cand of candidates) {
    let items, fan, limit = false, basePts;
    if (cand.yakuman > 0) {
      items = cand.items.map(([name, f]) => ({ name, fan: f }));
      fan = 13 * cand.yakuman;
      limit = true;
      basePts = 8000 * cand.yakuman;
    } else {
      const list = [...cand.items];
      if (doraCount > 0) list.push(['寶牌 (Dora)', doraCount]);
      if (uraCount > 0) list.push(['裏寶牌', uraCount]);
      fan = list.reduce((s, [, f]) => s + f, 0);
      items = list.map(([name, f]) => ({ name, fan: f }));
      if (fan >= 13) { basePts = 8000; limit = true; } // 數え役満
      else if (fan >= 11) basePts = 6000; // 三倍滿
      else if (fan >= 8) basePts = 4000;  // 倍滿
      else if (fan >= 6) basePts = 3000;  // 跳滿
      else if (fan >= 5) basePts = 2000;  // 滿貫
      else {
        basePts = Math.min(2000, cand.fu * Math.pow(2, fan + 2));
      }
    }
    const ceil100 = (x) => Math.ceil(x / 100) * 100;
    const totalWin = isDealer
      ? (selfDraw ? ceil100(basePts * 2) * 3 : ceil100(basePts * 6))
      : (selfDraw ? ceil100(basePts * 2) + ceil100(basePts) * 2 : ceil100(basePts * 4));
    const res = {
      fan,
      fu: cand.fu,
      limit,
      items,
      basePts,
      unit: totalWin,
      dealerTsumoPay: ceil100(basePts * 2),
      nonDealerTsumoPay: ceil100(basePts),
      ronPay: isDealer ? ceil100(basePts * 6) : ceil100(basePts * 4),
    };
    if (!best || res.unit > best.unit || (res.unit === best.unit && res.fan > best.fan)) best = res;
  }
  return best;
}

// ============================================================================
// 2. 台灣十六張麻將 (Taiwanese 16-Tile Mahjong) 計台引擎
// ============================================================================
export function scoreTaiwan(ctx) {
  const {
    concealed, melds = [], winTile, selfDraw, seatWind, roundWind,
    flowers = [], flags = {}, dealerStreak = 0,
  } = ctx;

  // 八仙過海：集滿 8 張花牌可直接自摸胡牌 (8 台)
  if (flowers.length === 8 && selfDraw) {
    const items = [{ name: '八仙過海', fan: 8 }];
    if (seatWind === 0) {
      items.push({ name: '莊家', fan: 1 });
      if (dealerStreak > 0) items.push({ name: `連${dealerStreak}拉${dealerStreak}`, fan: dealerStreak * 2 });
    }
    const fan = items.reduce((s, it) => s + it.fan, 0);
    return { fan, items, limit: false };
  }

  const c = counts(concealed);
  const winIdx = toIdx(winTile);
  if (winIdx < 0) return null;
  const hasOpen = melds.some((m) => !m.concealed);
  const exposed = melds.map((m) => ({
    type: m.type === 'chow' ? 'chow' : 'pung',
    kong: m.type === 'kong',
    idx: Math.min(...m.tiles.map(toIdx)),
    concealed: !!m.concealed,
  }));

  const common = [];
  if (seatWind === 0) {
    common.push(['莊家', 1]);
    if (dealerStreak > 0) common.push([`連${dealerStreak}拉${dealerStreak}`, dealerStreak * 2]);
  }
  if (!hasOpen && selfDraw) {
    common.push(['門清一摸三（門清+自摸）', 3]);
  } else {
    if (!hasOpen) common.push(['門清', 1]);
    if (selfDraw) common.push(['自摸', 1]);
  }
  if (flowers.length > 0) {
    const nums = flowers.map((f) => Number(f[0]));
    const allSeasons = [1, 2, 3, 4].every((n) => nums.includes(n));
    const allPlants = [5, 6, 7, 8].every((n) => nums.includes(n));
    if (allSeasons) common.push(['花槓（春夏秋冬）', 2]);
    if (allPlants) common.push(['花槓（梅蘭菊竹）', 2]);
    let own = 0;
    for (const n of nums) {
      if (allSeasons && n <= 4) continue;
      if (allPlants && n >= 5) continue;
      if ((n - 1) % 4 === seatWind) own++;
    }
    if (own) common.push(['正花', own]);
  }
  if ((flags.kongDraw || flags.flowerDraw) && selfDraw) common.push(['槓上開花（嶺上自摸）', 1]);
  else if (flags.lastTile && selfDraw) common.push(['海底撈月', 1]);
  if (flags.lastTile && !selfDraw) common.push(['河底撈魚', 1]);
  if (flags.robKong) common.push(['搶槓', 1]);
  if (flags.heaven) common.push(['天胡', 24]);
  else if (flags.earth) common.push(['地胡', 16]);
  else if (flags.humanHand && !selfDraw) common.push(['人胡', 16]);

  // 計算胡牌前的聽牌數量（只有唯一獨聽 1 種牌才計邊張/中洞/單吊 1 台！）
  const preHand = [...concealed];
  const wk = preHand.indexOf(winTile);
  if (wk >= 0) preHand.splice(wk, 1);
  const singleWait = getShapeWaits(preHand, melds).length === 1;

  const candidates = [];

  // 嚦咕嚦咕（7 對子 + 1 刻子 = 17 張，門清 8 台）
  if (melds.length === 0 && isLiguLigu(c)) {
    candidates.push([['嚦咕嚦咕', 8]]);
  }

  for (const d of decompositions(c)) {
    const winFitsChow = !selfDraw && d.melds.some((m) => m.type === 'chow' && winIdx >= m.idx && winIdx <= m.idx + 2);
    let brokeOnePung = false;
    const mine = d.melds.map((m) => {
      let isConc = m.type === 'pung';
      if (isConc && !selfDraw && m.idx === winIdx && !winFitsChow && !brokeOnePung) {
        isConc = false;
        brokeOnePung = true;
      }
      return { ...m, kong: false, concealed: isConc };
    });
    const all = [...mine, ...exposed];
    if (all.length !== 5) continue; // 台灣牌必須 5 面子 + 1 眼
    const pair = d.pair;
    const idxs = all.flatMap((m) => (m.type === 'chow' ? [m.idx, m.idx + 1, m.idx + 2] : [m.idx])).concat([pair]);
    const pungs = all.filter((m) => m.type === 'pung');
    const chows = all.filter((m) => m.type === 'chow');
    const concealedPungs = pungs.filter((m) => m.concealed).length;
    const dragonP = pungs.filter((m) => m.idx >= 31);
    const windP = pungs.filter((m) => m.idx >= 27 && m.idx <= 30);

    const pat = [];
    if (windP.length === 4) pat.push(['大四喜', 16]);
    else if (windP.length === 3 && pair >= 27 && pair <= 30) pat.push(['小四喜', 8]);
    else {
      if (pungs.some((m) => m.idx === 27 + roundWind)) pat.push([`圈風（${WIND_NAME[roundWind]}）`, 1]);
      if (pungs.some((m) => m.idx === 27 + seatWind)) pat.push([`門風（${WIND_NAME[seatWind]}）`, 1]);
    }

    if (dragonP.length === 3) pat.push(['大三元', 8]);
    else if (dragonP.length === 2 && pair >= 31) pat.push(['小三元', 4]);
    else for (const m of dragonP) pat.push([`三元牌（${DRAGON_NAME[m.idx]}）`, 1]);

    const allHon = idxs.every(isHonor);
    const allTerm = idxs.every(isTerm);
    const allTermHon = idxs.every((i) => isHonor(i) || isTerm(i));
    const suits = new Set(idxs.filter((i) => i < 27).map(suitOf));
    const hasHon = idxs.some(isHonor);
    if (allHon) pat.push(['字一色', 16]);
    else if (suits.size === 1 && !hasHon) pat.push(['清一色', 8]);
    else if (suits.size === 1 && hasHon) pat.push(['混一色', 4]);

    if (allTerm) pat.push(['清老頭（清么九）', 8]);
    else if (allTermHon && !allHon) pat.push(['混老頭（花么九）', 4]);
    else if (pungs.length === 5 && !allHon) pat.push(['碰碰胡', 4]);

    if (concealedPungs === 5) pat.push(['五暗刻', 8]);
    else if (concealedPungs === 4) pat.push(['四暗刻', 5]);
    else if (concealedPungs === 3) pat.push(['三暗刻', 2]);

    // 全求人：5 組皆為吃/碰/明槓，最後單吊胡別人捨牌
    const isQuanQiuRen = !selfDraw && melds.length === 5 && melds.every((m) => !m.concealed);
    if (isQuanQiuRen) {
      pat.push(['全求人', 2]);
    }

    // 台灣平胡：無花、無字、全順子(5組)、非自摸、兩面聽、非字牌眼
    const isRyanmen = mine.some((m) => {
      if (m.type !== 'chow') return false;
      const pos = m.idx % 9;
      return (winIdx === m.idx && pos <= 5) || (winIdx === m.idx + 2 && pos >= 1);
    });
    if (flowers.length === 0 && !hasHon && chows.length === 5 && !selfDraw && isRyanmen) {
      pat.push(['平胡', 2]);
    } else if (singleWait && !isQuanQiuRen) {
      const isKanchan = mine.some((m) => m.type === 'chow' && winIdx === m.idx + 1);
      const isPenchan = mine.some((m) => m.type === 'chow' && ((m.idx % 9 === 0 && winIdx === m.idx + 2) || (m.idx % 9 === 6 && winIdx === m.idx)));
      if (pair === winIdx) pat.push(['單吊（獨聽）', 1]);
      else if (isKanchan) pat.push(['中洞（嵌張獨聽）', 1]);
      else if (isPenchan) pat.push(['邊張（獨聽）', 1]);
    }

    candidates.push(pat);
  }

  if (!candidates.length) return null;
  let best = null;
  for (const pat of candidates) {
    const all = [...common, ...pat];
    if (all.length === 0) all.push(['屁胡', 0]);
    const fan = all.reduce((s, [, f]) => s + f, 0);
    const res = { fan, limit: false, items: all.map(([name, f]) => ({ name, fan: f })) };
    if (!best || res.fan > best.fan) best = res;
  }
  return best;
}

// ============================================================================
// 3. 美國麻將 (American Mahjong / NMJL) 含百搭 (Joker) 與花牌入牌判定
// ============================================================================
export const US_SCORECARD_GUIDE = [
  { cat: 'Singles & Pairs (無百搭七對)', pts: 50, desc: '任意 7 組對子（含花對），不可使用 Joker 百搭' },
  { cat: 'Winds & Dragons (風與三元)', pts: 35, desc: '全由風牌、三元牌及花牌組成的刻/槓 + 對子' },
  { cat: 'Like Numbers (同數三色)', pts: 35, desc: '同一個數字（如全 7）跨花色刻/槓 + 花/番子對' },
  { cat: '2468 Evens (雙數牌型)', pts: 30, desc: '全由 2、4、6、8 雙數牌（可配花牌）組成刻/槓 + 對子' },
  { cat: '13579 Odds (單數牌型)', pts: 30, desc: '全由 1、3、5、7、9 單數牌（可配花牌）組成刻/槓 + 對子' },
  { cat: '369 Numbers (三六九牌型)', pts: 30, desc: '全由 3、6、9 數字牌（可配花牌/三元）組成刻/槓 + 對子' },
  { cat: 'Consecutive Run (連號刻組)', pts: 30, desc: '連續數字（跨度 ≤ 4，如 3·4·5·6）刻/槓 + 對子（可配花/三元）' },
  { cat: 'Terminals 1 & 9 (么九刻組)', pts: 35, desc: '全由 1、9 么九牌（可配花牌/番子）組成刻/槓 + 對子' },
  { cat: 'One-Suit Pungs (清混一色刻)', pts: 25, desc: '單一數牌花色（可配花牌/番子）4 組刻/槓 + 1 對子' },
];

// 美麻面子分解：35 類天然牌 (0..33 為 34 種標準牌, 34 為花牌組 'F' — NMJL 規則中所有花牌視為同一類可互湊花對/花刻/花槓！)
// 注意：NMJL 嚴格規定 Joker 只能用於 3 張以上面子（Pung/Kong/Quint），對子 (Pair) 必須為 2 張天然牌！
function toUsGroupIdx(t) {
  if (isFlower(t)) return 34;
  return toIdx(t);
}

function findPungsWithJokers(c, jokersLeft, groupsNeeded, startIdx, acc, out) {
  if (groupsNeeded === 0) {
    if (c.every((x) => x === 0) && jokersLeft === 0) out.push([...acc]);
    return;
  }
  let i = startIdx;
  while (i < 35 && c[i] === 0) i++;
  if (i === 35) {
    // 剩餘全為百搭 (3 張百搭自成一刻)
    if (jokersLeft >= 3 && jokersLeft % 3 === 0 && jokersLeft / 3 === groupsNeeded) {
      for (let k = 0; k < groupsNeeded; k++) acc.push({ idx: -1, size: 3 });
      out.push([...acc]);
      for (let k = 0; k < groupsNeeded; k++) acc.pop();
    }
    return;
  }
  // 嘗試將 i 湊成 3 張刻子 (用 needJ 張百搭)
  for (let useNat = Math.min(3, c[i]); useNat >= 1; useNat--) {
    const needJ = 3 - useNat;
    if (needJ <= jokersLeft) {
      c[i] -= useNat;
      acc.push({ idx: i, size: 3 });
      findPungsWithJokers(c, jokersLeft - needJ, groupsNeeded - 1, i, acc, out);
      acc.pop();
      c[i] += useNat;
    }
  }
}

export function scoreAmerican(ctx) {
  const { concealed, melds = [], selfDraw, flags = {} } = ctx;
  const hasOpen = melds.some((m) => !m.concealed);
  const totalJokers = [...concealed, ...melds.flatMap((m) => m.tiles)].filter(isJoker).length;
  const c = new Array(35).fill(0);
  let handJokers = 0;
  for (const t of concealed) {
    if (isJoker(t)) handJokers++;
    else {
      const gi = toUsGroupIdx(t);
      if (gi >= 0) c[gi]++;
    }
  }

  // 1. Singles & Pairs（無百搭 7 對子 / 十三么，50 分）
  if (melds.length === 0 && handJokers === 0) {
    let pairs = 0;
    for (let i = 0; i < 35; i++) pairs += Math.floor(c[i] / 2);
    if (pairs === 7 || isThirteenOrphans(c.slice(0, 34))) {
      const items = [{ name: 'Singles & Pairs（無百搭七對）', fan: 50 }];
      if (selfDraw) items.push({ name: 'Self-Drawn（自摸加分）', fan: 15 });
      const fan = items.reduce((s, it) => s + it.fan, 0);
      return { fan, limit: false, items, unit: fan };
    }
  }

  // 2. 分解手牌為 (4 - melds.length) 組刻子 + 1 組天然對子 (對子不可用百搭！)
  const groupsNeeded = 4 - melds.length;
  if (groupsNeeded < 0) return null;
  if (concealed.length !== groupsNeeded * 3 + 2) return null;

  const exposedGroups = melds.map((m) => {
    const nat = m.tiles.find((t) => !isJoker(t));
    return { idx: nat ? toUsGroupIdx(nat) : -1, size: m.tiles.length };
  });

  const validHands = [];
  for (let pairIdx = 0; pairIdx < 35; pairIdx++) {
    if (c[pairIdx] >= 2) {
      c[pairIdx] -= 2;
      const out = [];
      findPungsWithJokers(c, handJokers, groupsNeeded, 0, [], out);
      for (const gs of out) validHands.push({ pair: pairIdx, groups: [...gs, ...exposedGroups] });
      c[pairIdx] += 2;
    }
  }
  if (!validHands.length) return null;

  let best = null;
  for (const vh of validHands) {
    const idxs = [vh.pair, ...vh.groups.map((g) => g.idx)].filter((i) => i >= 0);
    const numIdxs = idxs.filter((i) => i < 27);
    const nums = numIdxs.map((i) => (i % 9) + 1);
    const suits = new Set(numIdxs.map(suitOf));
    const onlyWindDragonFlower = idxs.every((i) => i >= 27);
    const hasQuint = vh.groups.some((g) => g.size >= 5);

    let cat = null;
    if (hasQuint) {
      cat = ['Quints（五同美麻牌型）', 45];
    } else if (onlyWindDragonFlower) {
      cat = ['Winds & Dragons（風與三元牌卡）', 35];
    } else if (nums.length > 0 && new Set(nums).size === 1) {
      cat = [`Like Numbers（全 ${nums[0]} 同數牌卡）`, 35];
    } else if (nums.length > 0 && nums.every((n) => n === 1 || n === 9)) {
      cat = ['Terminals 1 & 9（么九美麻牌卡）', 35];
    } else if (nums.length > 0 && nums.every((n) => n % 2 === 0) && idxs.every((i) => i < 27 || i === 34 || i >= 31)) {
      cat = ['2468 Evens（雙數美麻牌卡）', 30];
    } else if (nums.length > 0 && nums.every((n) => n % 2 === 1) && idxs.every((i) => i < 27 || i === 34 || i >= 31)) {
      cat = ['13579 Odds（單數美麻牌卡）', 30];
    } else if (nums.length > 0 && nums.every((n) => n % 3 === 0) && idxs.every((i) => i < 27 || i === 34 || i >= 31)) {
      cat = ['369 Multiples（三六九美麻牌卡）', 30];
    } else if (nums.length > 0 && Math.max(...nums) - Math.min(...nums) <= 3 && suits.size <= 2) {
      cat = ['Consecutive Run（連號刻槓牌卡）', 30];
    } else if (suits.size <= 1) {
      cat = ['One-Suit Pungs（清混一色美麻牌卡）', 25];
    }

    if (!cat) continue;
    const items = [{ name: cat[0], fan: cat[1] }];
    if (!hasOpen) items.push({ name: 'Concealed（門前清全暗胡）', fan: 10 });
    if (totalJokers === 0) items.push({ name: 'Jokerless（無百搭清胡獎勵）', fan: 15 });
    if (selfDraw) items.push({ name: 'Self-Drawn（自摸獎勵）', fan: 10 });
    if (flags.lastTile) items.push({ name: 'Sea Bottom（海底胡牌獎勵）', fan: 10 });
    const fan = items.reduce((s, it) => s + it.fan, 0);
    const res = { fan, limit: false, items, unit: fan };
    if (!best || res.fan > best.fan) best = res;
  }
  return best;
}

// ============================================================================
// 統一計分與聽牌待牌查詢入口
// ============================================================================
export function evaluateWin(ctx) {
  const v = ctx.rules?.variant || 'hk';
  if (v === 'riichi') return scoreRiichi(ctx);
  if (v === 'tw') return scoreTaiwan(ctx);
  if (v === 'us') return scoreAmerican(ctx);
  return scoreHK(ctx);
}

/**
 * 查詢 13 張（或台麻 16 張）手牌目前正在聽哪些牌（用於日麻立直判定、振聽判定、荒牌流局聽牌罰符）
 * 注意：日麻聽牌（形聽）只要求牌形完成（4面子+1雀頭 / 七對子 / 國士無雙），即使無役也算形聽（也會構成捨牌振聽！）
 */
export function getShapeWaits(handTiles, melds = []) {
  const waits = [];
  const baseCounts = counts(handTiles);
  for (let idx = 0; idx < 34; idx++) {
    if (baseCounts[idx] >= 4) continue;
    baseCounts[idx]++;
    const ok =
      (melds.length === 0 && (isThirteenOrphans(baseCounts) || isSevenPairs(baseCounts, false) || isLiguLigu(baseCounts))) ||
      decompositions(baseCounts).length > 0;
    baseCounts[idx]--;
    if (ok) waits.push(ALL_34[idx]);
  }
  return waits;
}
