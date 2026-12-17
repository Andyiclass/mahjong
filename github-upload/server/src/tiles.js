// 前後端通用（Node.js 19+ 與現代瀏覽器皆內建 Web Crypto）
export function randBelow(n) {
  if (n <= 1) return 0;
  const cr = globalThis.crypto;
  if (cr?.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;
    let v;
    do {
      cr.getRandomValues(buf);
      v = buf[0];
    } while (v >= limit);
    return v % n;
  }
  return Math.floor(Math.random() * n);
}

export function randInt(min, maxExclusive) {
  return min + randBelow(maxExclusive - min);
}

// Tile codes: 1p-9p 筒, 1s-9s 索, 1m-9m 萬, 1z-7z 東南西北中發白, 1f-8f 春夏秋冬梅蘭菊竹
export const SUIT_ORDER = { p: 0, s: 1, m: 2, z: 3, f: 4 };

export function buildWall(withFlowers) {
  const w = [];
  for (const s of ['p', 's', 'm']) for (let n = 1; n <= 9; n++) for (let k = 0; k < 4; k++) w.push(`${n}${s}`);
  for (let n = 1; n <= 7; n++) for (let k = 0; k < 4; k++) w.push(`${n}z`);
  if (withFlowers) for (let n = 1; n <= 8; n++) w.push(`${n}f`);
  return w;
}

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const isFlower = (t) => t[1] === 'f';
export const tileKey = (t) => SUIT_ORDER[t[1]] * 10 + Number(t[0]);
export const sortTiles = (a) => [...a].sort((x, y) => tileKey(x) - tileKey(y));

// 34-index: 0-8 p, 9-17 s, 18-26 m, 27-33 z
export function toIdx(t) {
  const n = Number(t[0]);
  switch (t[1]) {
    case 'p': return n - 1;
    case 's': return 8 + n;
    case 'm': return 17 + n;
    case 'z': return 26 + n;
    default: return -1;
  }
}
export function fromIdx(i) {
  if (i < 27) return `${(i % 9) + 1}${'psm'[Math.floor(i / 9)]}`;
  return `${i - 26}z`;
}
export function counts(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) { const i = toIdx(t); if (i >= 0) c[i]++; }
  return c;
}
