// Hand decomposition: find all ways to split concealed tiles into melds + 1 pair.
export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export function isThirteenOrphans(c) {
  const total = c.reduce((a, b) => a + b, 0);
  if (total !== 14) return false;
  for (const i of ORPHANS) if (!c[i]) return false;
  return ORPHANS.reduce((s, i) => s + c[i], 0) === 14;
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
