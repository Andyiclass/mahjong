import { toIdx, counts, doraFromIndicator, isFlower, isJoker } from './tiles.js';
import { getShapeWaits } from './variants.js';

const suitOfTile = (t) => (t[1] === 'p' ? 0 : t[1] === 's' ? 1 : t[1] === 'm' ? 2 : -1);

// 統計場上所有已現身之牌（自家手牌 + 四家牌河 + 四家副露 + 寶牌指示牌），計算每種牌剩餘活牌數以防「對死」
function buildLiveRemaining(h, mySeat) {
  const vis = new Array(34).fill(0);
  const add = (t) => {
    if (!t || t === 'back' || isFlower(t) || isJoker(t)) return;
    const idx = toIdx(t);
    if (idx >= 0) vis[idx]++;
  };
  for (const t of h.p[mySeat].hand) add(t);
  for (let s = 0; s < 4; s++) {
    for (const t of h.p[s].discards) add(t);
    for (const m of h.p[s].melds) for (const t of m.tiles) add(t);
  }
  for (const ind of h.activeDoraIndicators?.() || []) add(ind);
  return vis.map((v) => Math.max(0, 4 - v));
}

function isValuedHonorIdx(idx, h, s) {
  return idx >= 31 || idx === 27 + h.seatWind(s) || idx === 27 + h.roundWind;
}

function honorFanValue(idx, h, s) {
  let f = 0;
  if (idx >= 31) f += 1;
  if (idx === 27 + h.seatWind(s)) f += 1;
  if (idx === 27 + h.roundWind) f += 1;
  return f;
}

function countHKFlowerFan(h, s) {
  if (!h.rules.flowers) return 0;
  const fl = h.p[s].flowers;
  if (fl.length === 0) return 1; // 無花 1 番
  const sw = h.seatWind(s);
  const nums = fl.map((f) => Number(f[0]));
  let fan = nums.filter((n) => (n - 1) % 4 === sw).length;
  if ([1, 2, 3, 4].every((n) => nums.includes(n))) fan += 2;
  if ([5, 6, 7, 8].every((n) => nums.includes(n))) fan += 2;
  return fan;
}

/**
 * 香港廣東牌（3番起糊或高番起糊）路線規劃器：
 * 決定本手應走：
 * 1. { mode: 'flush', suit: 0|1|2 } -> 清一色(7番) / 混一色(3番) + 番子
 * 2. { mode: 'toitoi' } -> 對對糊(3番) + 番子
 * 3. { mode: 'fan_fast' } -> 已有足夠番子/正花保底（>= minFan），可快速組順刻食糊
 */
function chooseHKPlan(h, s, c, rem) {
  const minFan = h.rules.minFan;
  if (minFan <= 1) return { mode: 'fast', suit: -1 };

  const pl = h.p[s];
  const openSuits = new Set();
  let hasOpenChow = false;
  let openPungs = 0;
  let lockedFan = countHKFlowerFan(h, s);

  for (const m of pl.melds) {
    if (m.type === 'chow') hasOpenChow = true;
    else openPungs++;
    const idx = toIdx(m.tiles[0]);
    if (idx >= 0 && idx < 27) openSuits.add(Math.floor(idx / 9));
    if (idx >= 27) lockedFan += honorFanValue(idx, h, s);
  }

  let potentialHonorFan = 0;
  for (let idx = 27; idx < 34; idx++) {
    const fv = honorFanValue(idx, h, s);
    if (!fv) continue;
    if (c[idx] >= 3) lockedFan += fv;
    else if (c[idx] === 2 && rem[idx] >= 1) potentialHonorFan += fv;
  }

  // 若已有足夠番數保底（例如雙番東+正花、大/小三元材料、兩組番子+正花），允許快速推進
  if (lockedFan >= minFan || (lockedFan + potentialHonorFan >= minFan && potentialHonorFan >= 2)) {
    return { mode: 'fan_fast', suit: -1 };
  }

  // 評估混一色 / 清一色（單一花色 + 字牌）
  let bestFlushSuit = -1;
  let bestFlushScore = -999;
  const honorWeight = [27, 28, 29, 30, 31, 32, 33].reduce((acc, idx) => {
    if (c[idx] >= 3) return acc + 3.5;
    if (c[idx] === 2 && rem[idx] > 0) return acc + (isValuedHonorIdx(idx, h, s) ? 2.8 : 2.0);
    if (c[idx] === 2) return acc + 1.2; // 可做混一色雀頭
    return acc;
  }, 0);

  for (let su = 0; su < 3; su++) {
    if ([...openSuits].some((os) => os !== su)) continue; // 已開其他花色副露則不可做此色混一色
    let suitTiles = 0;
    for (let i = su * 9; i < su * 9 + 9; i++) suitTiles += c[i];
    for (const m of pl.melds) {
      const idx = toIdx(m.tiles[0]);
      if (idx >= 0 && idx < 27 && Math.floor(idx / 9) === su) suitTiles += 3;
    }
    const score = suitTiles * 2.4 + honorWeight + (openSuits.has(su) ? 10 : 0);
    if (score > bestFlushScore) {
      bestFlushScore = score;
      bestFlushSuit = su;
    }
  }

  // 評估對對糊（無順子副露時）
  let toitoiScore = -999;
  if (!hasOpenChow) {
    let trips = openPungs, livePairs = 0, deadPairs = 0;
    for (let i = 0; i < 34; i++) {
      if (c[i] >= 3) trips++;
      else if (c[i] === 2) {
        if (rem[i] >= 1) livePairs++;
        else deadPairs++;
      }
    }
    if (trips + livePairs >= 4 || openSuits.size >= 2) {
      toitoiScore = trips * 7.5 + livePairs * 4.8 + deadPairs * 1.2 + (openSuits.size >= 2 ? 12 : 0);
    }
  }

  if (toitoiScore > bestFlushScore && toitoiScore >= 18) {
    return { mode: 'toitoi', suit: -1 };
  }
  if (bestFlushSuit >= 0) {
    return { mode: 'flush', suit: bestFlushSuit };
  }
  return { mode: 'toitoi', suit: -1 };
}

// 評估單張牌在手牌中的保留價值（分數越低越優先打出）
function evaluateTileKeepValue(t, hand, h, s, plan, c, rem) {
  if (isJoker(t)) return 9999; // 美麻絕不打百搭

  // 美國麻將牌值評估（無順子，重刻對、花牌與目標牌卡分類）
  if (h.variant === 'us') {
    if (isFlower(t)) {
      const fCnt = hand.filter(isFlower).length;
      return fCnt * 5 + 3;
    }
    const i = toIdx(t);
    if (i < 0) return 0;
    let v = (c[i] - 1) * 6 + Math.min(2, rem[i]) * 1.2;
    if (c[i] === 2 && rem[i] === 0) v -= 2.5; // 死對降權
    if (plan.usFilter && !plan.usFilter(i)) v -= 14;
    return v;
  }

  const i = toIdx(t);
  if (i < 0) return -50;
  const isHon = i >= 27;
  const suit = isHon ? -1 : Math.floor(i / 9);
  const pos = isHon ? -1 : i % 9;

  // 基礎刻/對評估（考慮場上剩餘活牌 rem[i]，防止死對卡死手牌！）
  let v = 0;
  if (c[i] >= 3) {
    v += 16; // 已成暗刻極高保留值
  } else if (c[i] === 2) {
    if (rem[i] >= 2) v += 8.5;
    else if (rem[i] === 1) v += 6.2;
    else {
      // 場上已無第 3 張（死對）：若手上已有其他對子當眼，大幅降低保留值以免對死！
      const otherPairs = c.filter((cnt, idx) => idx !== i && cnt === 2).length;
      v += otherPairs >= 1 ? 1.5 : 4.5;
    }
  } else {
    // 單張：若場上剩餘 0 張同牌，成對機率為 0
    v += Math.min(2, rem[i]) * 0.35;
  }

  // 字牌價值
  if (isHon) {
    const fv = honorFanValue(i, h, s);
    if (fv > 0) {
      if (c[i] >= 2) v += 6 * fv;
      else if (rem[i] >= 2) v += 2.2 * fv; // 活役牌單張稍作保留
      else v -= 1.5; // 場上已現 2 張以上的孤立番子果斷打出
    } else {
      // 客風（無番風牌）
      if (c[i] === 1) v -= rem[i] <= 2 ? 3.5 : 2.2;
    }
  } else {
    // 數牌順子搭子連接度（以實際剩餘可進張活牌數加權！）
    if (plan.mode !== 'toitoi') {
      const hasL1 = pos >= 1 && c[i - 1] > 0;
      const hasR1 = pos <= 7 && c[i + 1] > 0;
      const hasL2 = pos >= 2 && c[i - 2] > 0;
      const hasR2 = pos <= 6 && c[i + 2] > 0;

      // 已成順子保護
      if ((hasL2 && hasL1) || (hasL1 && hasR1) || (hasR1 && hasR2)) {
        v += 11;
      } else {
        if (hasL1) {
          const waitLeft = pos >= 2 ? rem[i - 2] : 0;
          const waitRight = pos <= 7 ? rem[i + 1] : 0;
          v += (waitLeft + waitRight) > 0 ? 2.2 + (waitLeft + waitRight) * 0.55 : -1.0;
        }
        if (hasR1) {
          const waitLeft = pos >= 1 ? rem[i - 1] : 0;
          const waitRight = pos <= 6 ? rem[i + 2] : 0;
          v += (waitLeft + waitRight) > 0 ? 2.2 + (waitLeft + waitRight) * 0.55 : -1.0;
        }
        if (!hasL1 && hasL2) {
          const kalWait = rem[i - 1];
          v += kalWait > 0 ? 1.1 + kalWait * 0.45 : -1.2;
        }
        if (!hasR1 && hasR2) {
          const kalWait = rem[i + 1];
          v += kalWait > 0 ? 1.1 + kalWait * 0.45 : -1.2;
        }
      }
      if (pos >= 2 && pos <= 6) v += 0.6; // 中張進張較廣
    }
  }

  // 依路線計畫大幅調整權重
  if (plan.mode === 'flush') {
    if (!isHon && suit !== plan.suit) {
      // 非目標花色：優先清走雜色（孤張最先走，連對子/搭子也果斷拆走做混一色/清一色！）
      v -= 26;
    } else if (suit === plan.suit) {
      v += 5;
    } else if (isHon) {
      // 混一色中的字牌：有對/刻極佳，單張有番活牌也可留，死客風單張先走
      if (c[i] >= 2) v += 4;
      else if (isValuedHonorIdx(i, h, s) && rem[i] >= 2) v += 1.5;
    }
  } else if (plan.mode === 'toitoi') {
    if (c[i] === 1) v -= 12; // 對對糊果斷切單張，不留順子幻想
    if (c[i] === 2 && rem[i] >= 1) v += 5;
  }

  // 對場上已明顯做大牌/聽牌之對手的危險牌保留警戒（避免三家電腦互餵秒胡）
  const myMelds = h.p[s].melds.length;
  if (myMelds < 3 && c[i] < 3) {
    for (let opp = 0; opp < 4; opp++) {
      if (opp === s) continue;
      const om = h.p[opp].melds;
      if (om.length >= 2) {
        const oppSuits = om.map((m) => suitOfTile(m.tiles[0])).filter((x) => x >= 0);
        // 對手兩組以上同色副露（疑似混一色/清一色）或三組副露聽牌警戒：若該牌未現過且自己手牌尚遠，避免隨意銃出生張
        if (oppSuits.length >= 2 && new Set(oppSuits).size === 1 && suit === oppSuits[0] && rem[i] >= 2 && v < 7) {
          v += 2.8;
        }
      }
    }
  }

  // 日麻專屬策略：寶牌加權、斷么傾向與對立直者現物防守
  if (h.variant === 'riichi') {
    const doras = (h.activeDoraIndicators?.() || []).map(doraFromIndicator);
    for (const dt of doras) if (dt === t) v += 4.2;

    // 若場上有對手已立直且自己未聽牌，對立直家打過的現物（100%安全牌）降低保留值以優先打出避銃
    const riichiSeats = [0, 1, 2, 3].filter((seat) => seat !== s && h.p[seat].riichi);
    if (riichiSeats.length > 0 && !h.p[s].riichi && c[i] < 3) {
      const safeForAll = riichiSeats.every((rs) => h.p[rs].allDiscarded.includes(t));
      if (safeForAll && v < 10) v -= 6.5;
    }
  }

  return v;
}

// 美國麻將路線選擇（雙數 2468 / 單數 13579 / 369 / 風三元 / 單一花色）
function chooseUSPlan(hand) {
  const c = counts(hand);
  const scoreFilter = (fn) => {
    let pts = 0;
    for (const t of hand) {
      if (isJoker(t) || isFlower(t)) { pts += 2; continue; }
      const idx = toIdx(t);
      if (idx >= 0 && fn(idx)) pts += c[idx] >= 2 ? 3 : 1.4;
    }
    return pts;
  };
  const candidates = [
    { name: 'evens', fn: (i) => (i < 27 && ((i % 9) + 1) % 2 === 0) || i >= 31 },
    { name: 'odds', fn: (i) => (i < 27 && ((i % 9) + 1) % 2 === 1) || i >= 31 },
    { name: '369', fn: (i) => (i < 27 && ((i % 9) + 1) % 3 === 0) || i >= 31 },
    { name: 'honors', fn: (i) => i >= 27 },
    { name: 'suit0', fn: (i) => (i >= 0 && i < 9) || i >= 27 },
    { name: 'suit1', fn: (i) => (i >= 9 && i < 18) || i >= 27 },
    { name: 'suit2', fn: (i) => (i >= 18 && i < 27) || i >= 27 },
  ];
  let best = candidates[0], bestPts = -1;
  for (const cand of candidates) {
    const p = scoreFilter(cand.fn);
    if (p > bestPts) { bestPts = p; best = cand; }
  }
  return { mode: 'us', usName: best.name, usFilter: best.fn };
}

function getPlan(h, s, c, rem) {
  if (h.variant === 'us') return chooseUSPlan([...h.p[s].hand, ...h.p[s].melds.flatMap((m) => m.tiles)]);
  if (h.variant === 'hk') return chooseHKPlan(h, s, c, rem);
  if (h.variant === 'riichi') {
    // 日麻若某花色極多 (>= 9 張含字牌且無他色副露) 亦可走混一色
    const pl = h.p[s];
    for (let su = 0; su < 3; su++) {
      if (pl.melds.some((m) => suitOfTile(m.tiles[0]) >= 0 && suitOfTile(m.tiles[0]) !== su)) continue;
      const cnt = pl.hand.filter((t) => suitOfTile(t) === su || t[1] === 'z').length + pl.melds.length * 3;
      if (cnt >= 11) return { mode: 'flush', suit: su };
    }
    return { mode: 'riichi_menzen', suit: -1 };
  }
  // 台灣 16 張麻將：任意牌型皆可胡，但若單一花色極集中亦可做混一色
  const pl = h.p[s];
  for (let su = 0; su < 3; su++) {
    if (pl.melds.some((m) => suitOfTile(m.tiles[0]) >= 0 && suitOfTile(m.tiles[0]) !== su)) continue;
    const cnt = pl.hand.filter((t) => suitOfTile(t) === su || t[1] === 'z').length + pl.melds.length * 3;
    if (cnt >= 14) return { mode: 'flush', suit: su };
  }
  return { mode: 'fast', suit: -1 };
}

// 美國麻將 Charleston 推薦換出的 3 張非百搭牌（亦供逾時代選）
export function suggestCharlestonTiles(hand) {
  const plan = chooseUSPlan(hand);
  const c = counts(hand);
  const nonJokers = hand.filter((t) => !isJoker(t));
  const scored = nonJokers.map((t, idx) => {
    let v = 0;
    if (isFlower(t)) v = 12;
    else {
      const i = toIdx(t);
      v = (c[i] - 1) * 5 + (plan.usFilter(i) ? 8 : -8);
    }
    return { t, idx, v };
  });
  scored.sort((a, b) => a.v - b.v);
  return scored.slice(0, 3).map((x) => x.t);
}

export function chooseDiscard(h, s) {
  const pl = h.p[s];
  if (pl.riichi && h.lastDraw && pl.hand.includes(h.lastDraw)) {
    return h.lastDraw;
  }
  const hand = pl.hand;
  const c = counts(hand);
  const rem = buildLiveRemaining(h, s);
  const plan = getPlan(h, s, c, rem);

  // 若已近聽牌（13/16 張），優先檢查打出哪張可直接進入有效聽牌且活待牌最多！
  if (h.variant !== 'us' && hand.length <= 17) {
    let bestTenpaiTile = null;
    let bestWaitCount = -1;
    for (const t of new Set(hand)) {
      const rest = [...hand];
      rest.splice(rest.indexOf(t), 1);
      const waits = getShapeWaits(rest, pl.melds);
      if (!waits.length) continue;
      // 確認至少有一張活待牌能滿足起糊番數（例如廣東 3 番 / 日麻 1 役）
      let liveWinTiles = 0;
      for (const w of waits) {
        const wIdx = toIdx(w);
        if (wIdx < 0) continue;
        const sc = h.scoreFor(s, [...rest, w], w, true);
        if (sc && sc.fan >= h.rules.minFan) {
          liveWinTiles += Math.max(0.2, rem[wIdx]); // 即使明面剩 0 亦勝過不聽牌
        }
      }
      if (liveWinTiles > bestWaitCount) {
        bestWaitCount = liveWinTiles;
        bestTenpaiTile = t;
      }
    }
    if (bestTenpaiTile && bestWaitCount > 0) return bestTenpaiTile;
  }

  let best = hand[0], bv = Infinity;
  for (const t of new Set(hand)) {
    const v = evaluateTileKeepValue(t, hand, h, s, plan, c, rem) + Math.random() * 0.04;
    if (v < bv) { bv = v; best = t; }
  }
  return best;
}

// 計算手牌目前已成面子（刻/順）與搭子/對子進度，確保鳴牌真的推進向聽（絕不拆現成面子亂上亂碰跳過玩家回合！）
function calcMeldProgress(cArr) {
  const c = [...cArr];
  let melds = 0;
  for (let i = 0; i < 34; i++) {
    while (c[i] >= 3) { c[i] -= 3; melds++; }
    while (i < 27 && i % 9 <= 6 && c[i] > 0 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--; melds++;
    }
  }
  let pairs = 0, taatsu = 0;
  for (let i = 0; i < 34; i++) {
    if (c[i] >= 2) { c[i] -= 2; pairs++; }
  }
  for (let i = 0; i < 27; i++) {
    const pos = i % 9;
    if (c[i] > 0 && pos <= 7 && c[i + 1] > 0) { c[i]--; c[i + 1]--; taatsu++; }
    else if (c[i] > 0 && pos <= 6 && c[i + 2] > 0) { c[i]--; c[i + 2]--; taatsu++; }
  }
  return { melds, pairs, taatsu, score: melds * 10 + Math.min(4, pairs + taatsu) * 3 + (pairs > 0 ? 2 : 0) };
}

function pickSmartChow(chows, hand, plan, c, h, s) {
  const pl = h.p[s];
  const targetMelds = h.variant === 'tw' ? 5 : 4;
  const before = calcMeldProgress(c);

  // 開局前兩巡（discardCount < 8）若未開副露且離聽牌尚遠，保持門前清摸牌，不亂上牌搶巡
  if (pl.melds.length === 0 && h.discardCount < 8 && before.melds + pl.melds.length < targetMelds - 2) {
    return null;
  }

  let best = null;
  let bestGain = 0;
  for (const [a, b] of chows) {
    const ia = toIdx(a), ib = toIdx(b);
    if (ia < 0 || ib < 0) continue;
    if (plan.mode === 'flush' && Math.floor(ia / 9) !== plan.suit) continue;
    if (c[ia] >= 3 || c[ib] >= 3) continue; // 不拆暗刻

    const afterC = [...c];
    afterC[ia]--;
    afterC[ib]--;
    const after = calcMeldProgress(afterC);
    // 新副露算 +1 組完成面子 (melds + 1)：必須實質增加完成面子數，絕不拆東牆補西牆！
    if (after.melds + 1 <= before.melds) continue;
    const gain = (after.score + 10) - before.score;
    if (gain >= 5 && gain > bestGain) {
      bestGain = gain;
      best = [a, b];
    }
  }
  return best;
}

function shouldSmartPong(tileIdx, c, h, s, valued) {
  if (valued) return true; // 有番役牌/番子必碰
  const pl = h.p[s];
  const before = calcMeldProgress(c);
  const afterC = [...c];
  afterC[tileIdx] -= 2;
  const after = calcMeldProgress(afterC);
  // 若這對牌原本被夾在兩組順子裡，碰了反而沒增加完成面子則不碰
  if (after.melds + 1 <= before.melds) return false;
  // 若碰完後手上將失去唯一雀頭且離聽牌尚早，開局前兩巡先忍耐保留門清彈性
  if (pl.melds.length === 0 && h.discardCount < 6 && after.pairs === 0 && after.melds + 1 < (h.variant === 'tw' ? 4 : 3)) {
    return false;
  }
  return true;
}

/** Perform one bot step for seat s. Returns true if acted. */
export function botAct(h, s) {
  if ((h.phase === 'dice_dealer' || h.phase === 'dice_wall') && h.turn === s) {
    h.rollDice(s);
    return true;
  }

  if (h.phase === 'charleston' && !h.charlestonPicks[s]) {
    h.submitCharleston(s, suggestCharlestonTiles(h.p[s].hand));
    return true;
  }

  if (h.phase === 'claim' && h.claim?.opts[s] && !h.claim.responses[s]) {
    const o = h.claim.opts[s];
    if (o.actions.includes('hu')) {
      h.respond(s, 'hu');
      return true;
    }

    const pl = h.p[s];
    const t = h.claim.tile;
    const i = toIdx(t);
    const c = counts(pl.hand);
    const rem = buildLiveRemaining(h, s);
    const plan = getPlan(h, s, c, rem);
    const valued = i >= 27 && isValuedHonorIdx(i, h, s);
    const tSuit = i >= 0 && i < 27 ? Math.floor(i / 9) : -1;

    // 美國麻將副露決策（需符合目標牌卡且不濫用唯一百搭於過早副露）
    if (h.variant === 'us') {
      const fitsUs = isFlower(t) || (i >= 0 && plan.usFilter?.(i));
      const natCount = isFlower(t) ? pl.hand.filter(isFlower).length : pl.hand.filter((x) => x === t).length;
      // 開局前兩巡若需貼出百搭才夠碰，先保留百搭在手牌維持彈性
      if (natCount < 2 && h.discardCount < 10 && pl.melds.length < 2) {
        h.respond(s, 'pass');
        return true;
      }
      if (o.actions.includes('kong') && fitsUs) return h.respond(s, 'kong'), true;
      if (o.actions.includes('pong') && fitsUs) return h.respond(s, 'pong'), true;
      h.respond(s, 'pass');
      return true;
    }

    // 日本立直麻雀副露決策：嚴禁無役亂鳴！只鳴役牌、或已確認斷么九/混一色/已有役牌副露
    if (h.variant === 'riichi') {
      const hasOpenYakuhai = pl.melds.some((m) => {
        const mi = toIdx(m.tiles[0]);
        return mi >= 27 && isValuedHonorIdx(mi, h, s);
      });
      const allSimples = [...pl.hand, t, ...pl.melds.flatMap((m) => m.tiles)].every((x) => {
        const xi = toIdx(x);
        return xi >= 0 && xi < 27 && xi % 9 >= 1 && xi % 9 <= 7;
      });
      if (o.actions.includes('pong') && valued) return h.respond(s, 'pong'), true;
      if (plan.mode === 'flush' && (tSuit === plan.suit || i >= 27)) {
        if (o.actions.includes('pong') && shouldSmartPong(i, c, h, s, valued)) return h.respond(s, 'pong'), true;
        if (o.actions.includes('chow')) {
          const ch = pickSmartChow(o.chows, pl.hand, plan, c, h, s);
          if (ch) return h.respond(s, 'chow', ch), true;
        }
      }
      if ((hasOpenYakuhai || allSimples) && pl.melds.length > 0) {
        if (o.actions.includes('pong') && c[i] === 2 && shouldSmartPong(i, c, h, s, valued)) return h.respond(s, 'pong'), true;
        if (o.actions.includes('chow')) {
          const ch = pickSmartChow(o.chows, pl.hand, plan, c, h, s);
          if (ch) return h.respond(s, 'chow', ch), true;
        }
      }
      h.respond(s, 'pass');
      return true;
    }

    // 香港廣東牌（3番起糊）精準副露決策
    if (h.variant === 'hk' && h.rules.minFan >= 3) {
      if (plan.mode === 'flush') {
        const inFlush = tSuit === plan.suit || i >= 27;
        if (inFlush) {
          if (o.actions.includes('kong') && (valued || tSuit === plan.suit)) return h.respond(s, 'kong'), true;
          if (o.actions.includes('pong') && (valued || (c[i] === 2 && shouldSmartPong(i, c, h, s, valued)))) {
            return h.respond(s, 'pong'), true;
          }
          const offSuitLeft = pl.hand.filter((x) => suitOfTile(x) >= 0 && suitOfTile(x) !== plan.suit).length;
          if (o.actions.includes('chow') && tSuit === plan.suit && offSuitLeft <= 3) {
            const ch = pickSmartChow(o.chows, pl.hand, plan, c, h, s);
            if (ch) return h.respond(s, 'chow', ch), true;
          }
        }
        h.respond(s, 'pass');
        return true;
      }

      if (plan.mode === 'toitoi') {
        if (o.actions.includes('kong')) return h.respond(s, 'kong'), true;
        if (o.actions.includes('pong')) return h.respond(s, 'pong'), true;
        h.respond(s, 'pass');
        return true;
      }
    }

    // 夠番快糊 / 0番雞糊 / 台灣 16 張麻將：僅在實質推進向聽時鳴牌
    if (o.actions.includes('kong') && (valued || c[i] === 3)) return h.respond(s, 'kong'), true;
    if (o.actions.includes('pong') && shouldSmartPong(i, c, h, s, valued)) return h.respond(s, 'pong'), true;
    if (o.actions.includes('chow')) {
      const ch = pickSmartChow(o.chows, pl.hand, plan, c, h, s);
      if (ch) return h.respond(s, 'chow', ch), true;
    }
    h.respond(s, 'pass');
    return true;
  }

  if (h.phase === 'discard' && h.turn === s) {
    const sa = h.selfActions(s);
    if (sa.zimo) {
      h.zimo(s);
      return true;
    }
    // 美麻優先換取場上公開副露的 Joker 百搭
    if (sa.jokerSwaps?.length > 0) {
      const sw = sa.jokerSwaps[0];
      h.swapJoker(s, sw.targetSeat, sw.meldIdx);
      return true;
    }
    // 日麻門清聽牌時積極宣告立直！選擇活待牌最多的立直宣言牌
    if (sa.riichiTiles?.length > 0) {
      const rem = buildLiveRemaining(h, s);
      let bestTile = sa.riichiTiles[0], bestW = -1;
      for (const rt of sa.riichiTiles) {
        const rest = [...h.p[s].hand];
        rest.splice(rest.indexOf(rt), 1);
        const wScore = getShapeWaits(rest, h.p[s].melds).reduce((sum, w) => sum + (rem[toIdx(w)] || 0), 0);
        if (wScore > bestW) { bestW = wScore; bestTile = rt; }
      }
      h.discard(s, bestTile, true);
      return true;
    }
    // 暗槓 / 加槓（混一色時不槓雜色）
    if (sa.kongs.length > 0) {
      const c = counts(h.p[s].hand);
      const rem = buildLiveRemaining(h, s);
      const plan = getPlan(h, s, c, rem);
      const k = sa.kongs.find((kg) => plan.mode !== 'flush' || toIdx(kg.tile) >= 27 || suitOfTile(kg.tile) === plan.suit);
      if (k) {
        h.declareKong(s, k.tile);
        return true;
      }
    }
    h.discard(s, chooseDiscard(h, s));
    return true;
  }
  return false;
}
