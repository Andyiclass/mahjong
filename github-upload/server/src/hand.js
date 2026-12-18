// Hand decomposition: supports both 14-tile (4 melds + 1 pair) and 17-tile Taiwanese (5 melds + 1 pair) hands.
export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export function isThirteenOrphans(c) {
  const total = c.reduce((a, b) => a + b, 0);
  if (total !== 14) return false;
  for (const i of ORPHANS) if (!c[i]) return false;
  return ORPHANS.reduce((s, i) => s + c[i], 0) === 14;
}

// 日麻七對子（7 組不同對子，不可用 4 張同牌算兩對）
export function isSevenPairs(c, allowFourAsTwo = false) {
  const total = c.reduce((a, b) => a + b, 0);
  if (total !== 14) return false;
  let pairs = 0;
  for (let i = 0; i < 34; i++) {
    if (c[i] === 2) pairs++;
    else if (allowFourAsTwo && c[i] === 4) pairs += 2;
    else if (c[i] !== 0) return false;
  }
  return pairs === 7;
}

// 台灣 16 張麻將「嚦咕嚦咕」（八對半：7 對子 + 1 刻子 = 17 張）
export function isLiguLigu(c) {
  const total = c.reduce((a, b) => a + b, 0);
  if (total !== 17) return false;
  let pairs = 0, trips = 0;
  for (let i = 0; i < 34; i++) {
    if (c[i] === 2) pairs++;
    else if (c[i] === 3) trips++;
    else if (c[i] === 4) pairs += 2;
    else if (c[i] !== 0) return false;
  }
  return trips === 1 && pairs === 7;
}

function findMelds(c, acc, out) {
  let i = 0;
  while (i < 34 && c[i] === 0) i++;
  if (i === 34) { out.push([...acc]); return; }
  if (c[i] >= 3) {
    c[i] -= 3; acc.push({ type: 'pung', idx: i });
    findMelds(c, acc, out);
    acc.pop(); c[i] += 3;
  }
  if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
    c[i]--; c[i + 1]--; c[i + 2]--; acc.push({ type: 'chow', idx: i });
    findMelds(c, acc, out);
    acc.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
  }
}

export function decompositions(counts) {
  const c = [...counts];
  const total = c.reduce((a, b) => a + b, 0);
  if (total % 3 !== 2) return [];
  const res = [];
  for (let i = 0; i < 34; i++) {
    if (c[i] >= 2) {
      c[i] -= 2;
      const out = [];
      findMelds(c, [], out);
      for (const melds of out) res.push({ pair: i, melds });
      c[i] += 2;
    }
  }
  return res;
}

export function isWinningShape(c) {
  return isThirteenOrphans(c) || decompositions(c).length > 0;
}
