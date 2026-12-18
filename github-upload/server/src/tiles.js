// 前後端通用（Node.js 19+ 與現代瀏覽器皆內建 Web Crypto CSPRNG）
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

// Tile codes: 1p-9p 筒, 1s-9s 索, 1m-9m 萬, 1z-7z 東南西北中發白, 1f-8f 春夏秋冬梅蘭菊竹, 1j 美麻百搭(Joker)
export const SUIT_ORDER = { p: 0, s: 1, m: 2, z: 3, f: 4, j: 5 };

export function buildWall(withFlowers, withJokers = false) {
  const w = [];
  // 先以 4 套完整單張交錯排列，避免初始 4 張同牌緊鄰，再經多重密碼學洗牌
  for (let k = 0; k < 4; k++) {
    for (const s of ['p', 's', 'm']) for (let n = 1; n <= 9; n++) w.push(`${n}${s}`);
    for (let n = 1; n <= 7; n++) w.push(`${n}z`);
  }
  if (withFlowers) for (let n = 1; n <= 8; n++) w.push(`${n}f`);
  if (withJokers) for (let k = 0; k < 8; k++) w.push('1j');
  return w;
}

// 三重獨立 CSPRNG Fisher-Yates 洗牌 + 隨機切牌位移，徹底消除牌塊聚集
export function shuffle(a) {
  for (let pass = 0; pass < 3; pass++) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = randBelow(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.length > 2) {
      const cut = randBelow(a.length);
      if (cut > 0) {
        const moved = a.splice(0, cut);
        a.push(...moved);
      }
    }
  }
  return a;
}

export const isFlower = (t) => t?.[1] === 'f';
export const isJoker = (t) => t === '1j';
export const tileKey = (t) => (SUIT_ORDER[t[1]] ?? 9) * 10 + Number(t[0]);
export const sortTiles = (a) => [...a].sort((x, y) => tileKey(x) - tileKey(y));

// 34-index: 0-8 p, 9-17 s, 18-26 m, 27-33 z
export function toIdx(t) {
  if (!t || t.length < 2) return -1;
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

export const ALL_34 = Array.from({ length: 34 }, (_, i) => fromIdx(i));

export function counts(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) { const i = toIdx(t); if (i >= 0) c[i]++; }
  return c;
}

// 日麻寶牌指示牌 -> 實際寶牌
export function doraFromIndicator(ind) {
  if (!ind) return null;
  const n = Number(ind[0]);
  const s = ind[1];
  if (s === 'p' || s === 's' || s === 'm') return `${(n % 9) + 1}${s}`;
  if (s === 'z') {
    if (n <= 4) return `${(n % 4) + 1}z`;
    return `${((n - 5 + 1) % 3) + 5}z`;
  }
  return null;
}
