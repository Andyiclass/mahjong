const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const Z = ['東', '南', '西', '北', '中', '發', '白'];
const F = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
export const WIND = ['東', '南', '西', '北'];

const BLUE = '#1e3a8a';
const GREEN = '#15803d';
const RED = '#dc2626';
const INK = '#0f172a';
const GOLD = '#d97706';
const SERIF = '"KaiTi", "BiauKai", "DFKai-SB", "STKaiti", "Noto Serif TC", "PMingLiU", Georgia, serif';

export function tileName(t) {
  if (!t || t === 'back') return '';
  if (t === '1j') return '百搭(Joker)';
  const n = Number(t[0]);
  switch (t[1]) {
    case 'm': return NUM[n - 1] + '萬';
    case 'p': return n + '筒';
    case 's': return n + '索';
    case 'z': return n === 7 ? '白板' : n === 5 ? '紅中' : n === 6 ? '發財' : Z[n - 1];
    case 'f': return F[n - 1];
    default: return t;
  }
}

const SIZES = {
  xs: 'w-[20px] h-[28px] rounded-[3px] sm:w-[24px] sm:h-[33px] sm:rounded-[4px]',
  sm: 'w-[26px] h-[36px] rounded-[4px] sm:w-[30px] sm:h-[42px] sm:rounded-[5px]',
  md: 'w-[32px] h-[44px] rounded-[5px] sm:w-[38px] sm:h-[53px] sm:rounded-[6px]',
  lg: 'w-[36px] h-[50px] rounded-[5px] sm:w-[46px] sm:h-[64px] sm:rounded-[7px] lg:w-[54px] lg:h-[75px]',
};

// 筒子圓餅圖案
function Pin({ cx, cy, r, color }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.62} fill="none" stroke="#fffdf7" strokeWidth={Math.max(1.8, r * 0.2)} />
      <circle cx={cx} cy={cy} r={r * 0.17} fill="#fffdf7" />
    </g>
  );
}

const PIN_LAYOUTS = {
  2: [[50, 38, 22, GREEN], [50, 102, 22, BLUE]],
  3: [[26, 29, 17.5, BLUE], [50, 70, 17.5, RED], [74, 111, 17.5, GREEN]],
  4: [[30, 38, 18.5, BLUE], [70, 38, 18.5, GREEN], [30, 102, 18.5, GREEN], [70, 102, 18.5, BLUE]],
  5: [[28, 34, 16, BLUE], [72, 34, 16, GREEN], [50, 70, 16.5, RED], [28, 106, 16, GREEN], [72, 106, 16, BLUE]],
  6: [
    [31, 31, 15.5, GREEN], [69, 31, 15.5, GREEN],
    [31, 79, 15.5, RED], [69, 79, 15.5, RED], [31, 111, 15.5, RED], [69, 111, 15.5, RED],
  ],
  7: [
    [23, 24, 13.5, GREEN], [50, 36, 13.5, GREEN], [77, 48, 13.5, GREEN],
    [31, 83, 14, RED], [69, 83, 14, RED], [31, 114, 14, RED], [69, 114, 14, RED],
  ],
  8: [
    [32, 24, 13.2, BLUE], [68, 24, 13.2, BLUE],
    [32, 55, 13.2, BLUE], [68, 55, 13.2, BLUE],
    [32, 85, 13.2, BLUE], [68, 85, 13.2, BLUE],
    [32, 116, 13.2, BLUE], [68, 116, 13.2, BLUE],
  ],
  9: [
    [23, 27, 13, BLUE], [50, 27, 13, BLUE], [77, 27, 13, BLUE],
    [23, 70, 13, RED], [50, 70, 13, RED], [77, 70, 13, RED],
    [23, 113, 13, GREEN], [50, 113, 13, GREEN], [77, 113, 13, GREEN],
  ],
};

function PinSuit({ n }) {
  if (n === 1) {
    // 一筒（大餅）：多層雕花圓盤
    return (
      <g>
        <circle cx={50} cy={70} r={39} fill={BLUE} />
        <circle cx={50} cy={70} r={32} fill="none" stroke="#fffdf7" strokeWidth={3.5} strokeDasharray="5 3.5" />
        <circle cx={50} cy={70} r={25.5} fill={GREEN} />
        <circle cx={50} cy={70} r={17.5} fill={RED} />
        <circle cx={50} cy={70} r={10.5} fill="none" stroke="#fffdf7" strokeWidth={3} />
        <circle cx={50} cy={70} r={5} fill={GOLD} />
      </g>
    );
  }
  return <g>{PIN_LAYOUTS[n].map(([cx, cy, r, c], i) => <Pin key={i} cx={cx} cy={cy} r={r} color={c} />)}</g>;
}

// 索子竹節條形圖案
function Stick({ cx, cy, len, w, color, angle = 0 }) {
  const hw = w / 2;
  const hl = len / 2;
  return (
    <g transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined}>
      <rect x={cx - hw} y={cy - hl} width={w} height={len} rx={hw} fill={color} />
      {/* 兩端竹節加粗頭 */}
      <ellipse cx={cx} cy={cy - hl + hw * 0.65} rx={hw * 1.12} ry={hw * 0.55} fill={color} />
      <ellipse cx={cx} cy={cy + hl - hw * 0.65} rx={hw * 1.12} ry={hw * 0.55} fill={color} />
      {/* 中線雕槽與竹節橫紋 */}
      <line x1={cx} y1={cy - hl + 4} x2={cx} y2={cy + hl - 4} stroke="#fffdf7" strokeWidth={Math.max(1.5, w * 0.14)} strokeOpacity="0.65" strokeLinecap="round" />
      <line x1={cx - hw + 1.5} y1={cy} x2={cx + hw - 1.5} y2={cy} stroke="#fffdf7" strokeWidth={2.2} strokeLinecap="round" />
    </g>
  );
}

// 一索（么雞 / 雀鳥）
function BirdOneSou() {
  return (
    <g>
      {/* 尾羽 */}
      <path d="M44 96 L24 126 L36 126 L49 101 Z" fill={GREEN} />
      <path d="M50 97 L47 129 L57 129 L55 98 Z" fill={RED} />
      <path d="M55 96 L67 126 L78 124 L60 95 Z" fill={GREEN} />
      {/* 棲枝 */}
      <rect x={18} y={96} width={64} height={6.5} rx={3.2} fill={GOLD} />
      {/* 身體與胸腹 */}
      <ellipse cx={50} cy={69} rx={21} ry={25} fill={GREEN} />
      <path d="M35 62 Q52 54 67 68 Q62 88 42 86 Z" fill={RED} />
      <path d="M39 66 Q52 60 63 71 Q59 83 45 81 Z" fill={GOLD} />
      {/* 頸與頭 */}
      <circle cx={46} cy={38} r={14.5} fill={GREEN} />
      {/* 紅冠 */}
      <path d="M37 26 Q42 12 50 22 Q56 13 58 26 Z" fill={RED} />
      {/* 鳥喙 */}
      <polygon points="32,37 20,42 33,44" fill={GOLD} />
      {/* 眼睛 */}
      <circle cx={43} cy={36} r={4} fill="#fffdf7" />
      <circle cx={42.5} cy={36} r={2} fill={INK} />
    </g>
  );
}

const SOU_LAYOUTS = {
  2: [[50, 39, 44, 15.5, GREEN, 0], [50, 101, 44, 15.5, GREEN, 0]],
  3: [[50, 39, 43, 15, GREEN, 0], [31, 101, 43, 15, GREEN, 0], [69, 101, 43, 15, GREEN, 0]],
  4: [[32, 39, 44, 14.5, GREEN, 0], [68, 39, 44, 14.5, GREEN, 0], [32, 101, 44, 14.5, GREEN, 0], [68, 101, 44, 14.5, GREEN, 0]],
  5: [
    [24, 39, 43, 13, GREEN, 0], [76, 39, 43, 13, GREEN, 0],
    [50, 70, 46, 13.5, RED, 0],
    [24, 101, 43, 13, GREEN, 0], [76, 101, 43, 13, GREEN, 0],
  ],
  6: [
    [24, 39, 44, 13, GREEN, 0], [50, 39, 44, 13, GREEN, 0], [76, 39, 44, 13, GREEN, 0],
    [24, 101, 44, 13, GREEN, 0], [50, 101, 44, 13, GREEN, 0], [76, 101, 44, 13, GREEN, 0],
  ],
  7: [
    [50, 26, 32, 13, RED, 0],
    [24, 68, 33, 13, GREEN, 0], [50, 68, 33, 13, BLUE, 0], [76, 68, 33, 13, GREEN, 0],
    [24, 111, 33, 13, GREEN, 0], [50, 111, 33, 13, BLUE, 0], [76, 111, 33, 13, GREEN, 0],
  ],
  8: [
    [20, 39, 42, 12, GREEN, 0], [41, 39, 41, 11.5, GREEN, 20], [59, 39, 41, 11.5, GREEN, -20], [80, 39, 42, 12, GREEN, 0],
    [20, 101, 42, 12, GREEN, 0], [41, 101, 41, 11.5, GREEN, -20], [59, 101, 41, 11.5, GREEN, 20], [80, 101, 42, 12, GREEN, 0],
  ],
  9: [
    [24, 27, 33, 12.8, GREEN, 0], [50, 27, 33, 12.8, RED, 0], [76, 27, 33, 12.8, GREEN, 0],
    [24, 70, 33, 12.8, GREEN, 0], [50, 70, 33, 12.8, RED, 0], [76, 70, 33, 12.8, GREEN, 0],
    [24, 113, 33, 12.8, GREEN, 0], [50, 113, 33, 12.8, RED, 0], [76, 113, 33, 12.8, GREEN, 0],
  ],
};

function SouSuit({ n }) {
  if (n === 1) return <BirdOneSou />;
  return <g>{SOU_LAYOUTS[n].map(([cx, cy, len, w, c, a], i) => <Stick key={i} cx={cx} cy={cy} len={len} w={w} color={c} angle={a} />)}</g>;
}

function ManSuit({ n }) {
  return (
    <g style={{ fontFamily: SERIF }}>
      <text x={50} y={54} textAnchor="middle" fontSize={48} fontWeight={900} fill={BLUE}>{NUM[n - 1]}</text>
      <text x={50} y={114} textAnchor="middle" fontSize={50} fontWeight={900} fill={RED}>萬</text>
    </g>
  );
}

function HonorSuit({ n }) {
  if (n === 7) {
    // 香港麻雀白板：雙線深藍雕花方框
    return (
      <g>
        <rect x={16} y={18} width={68} height={104} rx={8} fill="none" stroke={BLUE} strokeWidth={6} />
        <rect x={25} y={27} width={50} height={86} rx={4} fill="none" stroke={BLUE} strokeWidth={2.5} />
        <circle cx={25} cy={27} r={3} fill={BLUE} />
        <circle cx={75} cy={27} r={3} fill={BLUE} />
        <circle cx={25} cy={113} r={3} fill={BLUE} />
        <circle cx={75} cy={113} r={3} fill={BLUE} />
      </g>
    );
  }
  const color = n === 5 ? RED : n === 6 ? GREEN : INK;
  return (
    <text x={50} y={94} textAnchor="middle" fontSize={74} fontWeight={900} fill={color} style={{ fontFamily: SERIF }}>
      {Z[n - 1]}
    </text>
  );
}

function FlowerSuit({ n }) {
  const isSeason = n <= 4;
  const idx = ((n - 1) % 4) + 1;
  const mainColor = isSeason ? RED : BLUE;
  const petalColor = isSeason ? '#ea580c' : '#be185d';
  return (
    <g style={{ fontFamily: SERIF }}>
      <text x={22} y={36} textAnchor="middle" fontSize={26} fontWeight={900} fill={mainColor}>{idx}</text>
      <text x={66} y={50} textAnchor="middle" fontSize={42} fontWeight={900} fill={mainColor}>{F[n - 1]}</text>
      {/* 花卉葉片圖騰 */}
      <path d="M50 100 Q32 88 28 108 Q42 114 50 100 Z" fill={GREEN} />
      <path d="M50 100 Q68 88 72 108 Q58 114 50 100 Z" fill={GREEN} />
      {[0, 72, 144, 216, 288].map((deg) => (
        <circle
          key={deg}
          cx={50 + 13 * Math.cos((deg * Math.PI) / 180)}
          cy={94 + 13 * Math.sin((deg * Math.PI) / 180)}
          r={8.5}
          fill={petalColor}
        />
      ))}
      <circle cx={50} cy={94} r={6} fill={GOLD} />
    </g>
  );
}

function JokerSuit() {
  return (
    <g style={{ fontFamily: SERIF }}>
      <rect x={10} y={10} width={80} height={120} rx={8} fill="none" stroke="#7c3aed" strokeWidth={3.5} strokeDasharray="6 3" />
      <text x={50} y={32} textAnchor="middle" fontSize={18} fontWeight={900} fill="#7c3aed" style={{ fontFamily: 'system-ui, sans-serif' }}>
        JOKER
      </text>
      {/* 五角星與百搭字樣 */}
      <polygon
        points="50,40 56,56 73,56 59,66 64,82 50,72 36,82 41,66 27,56 44,56"
        fill={GOLD}
        stroke={RED}
        strokeWidth={2}
      />
      <text x={50} y={115} textAnchor="middle" fontSize={28} fontWeight={900} fill={RED}>百搭</text>
    </g>
  );
}

export function FaceSvg({ t }) {
  if (t === '1j') {
    return (
      <svg viewBox="0 0 100 140" className="w-full h-full p-[1px] pointer-events-none">
        <JokerSuit />
      </svg>
    );
  }
  const n = Number(t[0]);
  const s = t[1];
  return (
    <svg viewBox="0 0 100 140" className="w-full h-full p-[1px] pointer-events-none">
      {s === 'p' && <PinSuit n={n} />}
      {s === 's' && <SouSuit n={n} />}
      {s === 'm' && <ManSuit n={n} />}
      {s === 'z' && <HonorSuit n={n} />}
      {s === 'f' && <FlowerSuit n={n} />}
    </svg>
  );
}

export default function Tile({ t, size = 'md', onClick, raised, highlight, dim, className = '', title }) {
  const base = `${SIZES[size]} flex items-center justify-center select-none shrink-0 transition-transform duration-150 overflow-hidden`;
  if (t === 'back') return <div className={`${base} tile-back ${className}`} />;
  return (
    <div
      title={title || tileName(t)}
      onClick={onClick}
      className={`${base} tile-face ${onClick ? 'cursor-pointer hover:-translate-y-2' : ''} ${raised ? '-translate-y-2 ring-2 ring-amber-400' : ''} ${highlight ? 'ring-2 ring-yellow-400' : ''} ${dim ? 'opacity-50' : ''} ${className}`}
    >
      <FaceSvg t={t} />
    </div>
  );
}
