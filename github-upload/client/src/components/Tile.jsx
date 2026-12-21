const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const Z = ['東', '南', '西', '北', '中', '發', '白'];
const F = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
export const WIND = ['東', '南', '西', '北'];

const BLUE = '#16337e';
const GREEN = '#127838';
const RED = '#d01c1c';
const INK = '#0b1324';
const GOLD = '#d97706';
// 選用筆畫粗壯清晰的高對比黑體/圓體字型族，避免細明體/標楷體在小尺寸斷筆模糊
const CJK_BOLD = '"Microsoft JhengHei UI", "Microsoft JhengHei", "PingFang HK", "PingFang TC", "Noto Sans TC", "Heiti TC", system-ui, sans-serif';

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
  xs: 'w-[22px] h-[31px] rounded-[3px] sm:w-[26px] sm:h-[36px] sm:rounded-[4px]',
  sm: 'w-[28px] h-[39px] rounded-[4px] sm:w-[32px] sm:h-[45px] sm:rounded-[5px]',
  md: 'w-[34px] h-[48px] rounded-[5px] sm:w-[40px] sm:h-[56px] sm:rounded-[6px]',
  lg: 'w-[38px] h-[53px] rounded-[5px] sm:w-[48px] sm:h-[67px] sm:rounded-[7px] lg:w-[56px] lg:h-[78px]',
  // 手牌自適應尺寸：在任何手機橫直屏與電腦皆自動縮放填滿不裁切！
  hand: 'flex-1 min-w-0 max-w-[42px] sm:max-w-[50px] lg:max-w-[58px] aspect-[5/7] rounded-[5px] sm:rounded-[7px]',
  hand16: 'flex-1 min-w-0 max-w-[34px] sm:max-w-[42px] lg:max-w-[49px] aspect-[5/7] rounded-[4px] sm:rounded-[6px]',
};

// 高清筒子圓餅圖案（加粗內白環對比度）
function Pin({ cx, cy, r, color }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.58} fill="none" stroke="#ffffff" strokeWidth={Math.max(2.4, r * 0.23)} />
      <circle cx={cx} cy={cy} r={r * 0.19} fill="#ffffff" />
    </g>
  );
}

const PIN_LAYOUTS = {
  2: [[50, 36, 24, GREEN], [50, 104, 24, BLUE]],
  3: [[24, 27, 19, BLUE], [50, 70, 19, RED], [76, 113, 19, GREEN]],
  4: [[29, 36, 20, BLUE], [71, 36, 20, GREEN], [29, 104, 20, GREEN], [71, 104, 20, BLUE]],
  5: [[27, 32, 17.5, BLUE], [73, 32, 17.5, GREEN], [50, 70, 18, RED], [27, 108, 17.5, GREEN], [73, 108, 17.5, BLUE]],
  6: [
    [30, 29, 17, GREEN], [70, 29, 17, GREEN],
    [30, 78, 17, RED], [70, 78, 17, RED], [30, 113, 17, RED], [70, 113, 17, RED],
  ],
  7: [
    [21, 22, 14.8, GREEN], [50, 35, 14.8, GREEN], [79, 48, 14.8, GREEN],
    [30, 84, 15.5, RED], [70, 84, 15.5, RED], [30, 117, 15.5, RED], [70, 117, 15.5, RED],
  ],
  8: [
    [30, 22, 14.6, BLUE], [70, 22, 14.6, BLUE],
    [30, 54, 14.6, BLUE], [70, 54, 14.6, BLUE],
    [30, 86, 14.6, BLUE], [70, 86, 14.6, BLUE],
    [30, 118, 14.6, BLUE], [70, 118, 14.6, BLUE],
  ],
  9: [
    [21, 24, 14.5, BLUE], [50, 24, 14.5, BLUE], [79, 24, 14.5, BLUE],
    [21, 70, 14.5, RED], [50, 70, 14.5, RED], [79, 70, 14.5, RED],
    [21, 116, 14.5, GREEN], [50, 116, 14.5, GREEN], [79, 116, 14.5, GREEN],
  ],
};

function PinSuit({ n }) {
  if (n === 1) {
    return (
      <g>
        <circle cx={50} cy={70} r={41} fill={BLUE} />
        <circle cx={50} cy={70} r={33.5} fill="none" stroke="#ffffff" strokeWidth={4} strokeDasharray="6 3.5" />
        <circle cx={50} cy={70} r={26.5} fill={GREEN} />
        <circle cx={50} cy={70} r={18.5} fill={RED} />
        <circle cx={50} cy={70} r={11} fill="none" stroke="#ffffff" strokeWidth={3.5} />
        <circle cx={50} cy={70} r={5.5} fill={GOLD} />
      </g>
    );
  }
  return <g>{PIN_LAYOUTS[n].map(([cx, cy, r, c], i) => <Pin key={i} cx={cx} cy={cy} r={r} color={c} />)}</g>;
}

// 高清索子竹節圖案（加粗柱身與中段白節）
function Stick({ cx, cy, len, w, color, angle = 0 }) {
  const hw = w / 2;
  const hl = len / 2;
  return (
    <g transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined}>
      <rect x={cx - hw} y={cy - hl} width={w} height={len} rx={hw} fill={color} />
      <ellipse cx={cx} cy={cy - hl + hw * 0.65} rx={hw * 1.14} ry={hw * 0.58} fill={color} />
      <ellipse cx={cx} cy={cy + hl - hw * 0.65} rx={hw * 1.14} ry={hw * 0.58} fill={color} />
      <line x1={cx} y1={cy - hl + 4} x2={cx} y2={cy + hl - 4} stroke="#ffffff" strokeWidth={Math.max(2, w * 0.16)} strokeOpacity="0.72" strokeLinecap="round" />
      <line x1={cx - hw + 1} y1={cy} x2={cx + hw - 1} y2={cy} stroke="#ffffff" strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

function BirdOneSou() {
  return (
    <g>
      <path d="M44 96 L21 128 L35 128 L49 101 Z" fill={GREEN} />
      <path d="M50 97 L46 131 L58 131 L55 98 Z" fill={RED} />
      <path d="M55 96 L68 128 L80 126 L60 95 Z" fill={GREEN} />
      <rect x={15} y={96} width={70} height={7.5} rx={3.6} fill={GOLD} />
      <ellipse cx={50} cy={68} rx={23} ry={26} fill={GREEN} />
      <path d="M33 61 Q52 52 69 67 Q64 89 41 87 Z" fill={RED} />
      <path d="M38 65 Q52 59 64 70 Q60 84 44 82 Z" fill={GOLD} />
      <circle cx={45} cy={36} r={15.5} fill={GREEN} />
      <path d="M35 24 Q41 9 50 20 Q57 10 59 24 Z" fill={RED} />
      <polygon points="30,35 17,41 31,43" fill={GOLD} />
      <circle cx={42} cy={34} r={4.5} fill="#ffffff" />
      <circle cx={41.5} cy={34} r={2.3} fill={INK} />
    </g>
  );
}

const SOU_LAYOUTS = {
  2: [[50, 38, 48, 17.5, GREEN, 0], [50, 102, 48, 17.5, GREEN, 0]],
  3: [[50, 38, 46, 16.5, GREEN, 0], [29, 102, 46, 16.5, GREEN, 0], [71, 102, 46, 16.5, GREEN, 0]],
  4: [[30, 38, 48, 16, GREEN, 0], [70, 38, 48, 16, GREEN, 0], [30, 102, 48, 16, GREEN, 0], [70, 102, 48, 16, GREEN, 0]],
  5: [
    [22, 38, 46, 14.5, GREEN, 0], [78, 38, 46, 14.5, GREEN, 0],
    [50, 70, 50, 15, RED, 0],
    [22, 102, 46, 14.5, GREEN, 0], [78, 102, 46, 14.5, GREEN, 0],
  ],
  6: [
    [22, 38, 48, 14.8, GREEN, 0], [50, 38, 48, 14.8, GREEN, 0], [78, 38, 48, 14.8, GREEN, 0],
    [22, 102, 48, 14.8, GREEN, 0], [50, 102, 48, 14.8, GREEN, 0], [78, 102, 48, 14.8, GREEN, 0],
  ],
  7: [
    [50, 24, 34, 14.5, RED, 0],
    [22, 68, 36, 14.5, GREEN, 0], [50, 68, 36, 14.5, BLUE, 0], [78, 68, 36, 14.5, GREEN, 0],
    [22, 113, 36, 14.5, GREEN, 0], [50, 113, 36, 14.5, BLUE, 0], [78, 113, 36, 14.5, GREEN, 0],
  ],
  8: [
    [18, 38, 46, 13.5, GREEN, 0], [40, 38, 44, 13, GREEN, 20], [60, 38, 44, 13, GREEN, -20], [82, 38, 46, 13.5, GREEN, 0],
    [18, 102, 46, 13.5, GREEN, 0], [40, 102, 44, 13, GREEN, -20], [60, 102, 44, 13, GREEN, 20], [82, 102, 46, 13.5, GREEN, 0],
  ],
  9: [
    [22, 25, 36, 14.5, GREEN, 0], [50, 25, 36, 14.5, RED, 0], [78, 25, 36, 14.5, GREEN, 0],
    [22, 70, 36, 14.5, GREEN, 0], [50, 70, 36, 14.5, RED, 0], [78, 70, 36, 14.5, GREEN, 0],
    [22, 115, 36, 14.5, GREEN, 0], [50, 115, 36, 14.5, RED, 0], [78, 115, 36, 14.5, GREEN, 0],
  ],
};

function SouSuit({ n }) {
  if (n === 1) return <BirdOneSou />;
  return <g>{SOU_LAYOUTS[n].map(([cx, cy, len, w, c, a], i) => <Stick key={i} cx={cx} cy={cy} len={len} w={w} color={c} angle={a} />)}</g>;
}

// 高清萬子：放大高對比粗黑體數字與「萬」字，加白邊防糊並附左上角精緻阿拉伯數字輔助辨識
function ManSuit({ n }) {
  return (
    <g style={{ fontFamily: CJK_BOLD }}>
      <text
        x={50}
        y={58}
        textAnchor="middle"
        fontSize={58}
        fontWeight={900}
        fill={BLUE}
        stroke="#ffffff"
        strokeWidth={2.5}
        paintOrder="stroke fill"
      >
        {NUM[n - 1]}
      </text>
      <text
        x={50}
        y={122}
        textAnchor="middle"
        fontSize={54}
        fontWeight={900}
        fill={RED}
        stroke="#ffffff"
        strokeWidth={2.5}
        paintOrder="stroke fill"
      >
        萬
      </text>
    </g>
  );
}

function HonorSuit({ n }) {
  if (n === 7) {
    return (
      <g>
        <rect x={14} y={16} width={72} height={108} rx={9} fill="none" stroke={BLUE} strokeWidth={7.5} />
        <rect x={24} y={26} width={52} height={88} rx={4} fill="none" stroke={BLUE} strokeWidth={3.2} />
        <circle cx={24} cy={26} r={3.6} fill={BLUE} />
        <circle cx={76} cy={26} r={3.6} fill={BLUE} />
        <circle cx={24} cy={114} r={3.6} fill={BLUE} />
        <circle cx={76} cy={114} r={3.6} fill={BLUE} />
      </g>
    );
  }
  const color = n === 5 ? RED : n === 6 ? GREEN : INK;
  return (
    <text
      x={50}
      y={98}
      textAnchor="middle"
      fontSize={78}
      fontWeight={900}
      fill={color}
      stroke="#ffffff"
      strokeWidth={3}
      paintOrder="stroke fill"
      style={{ fontFamily: CJK_BOLD }}
    >
      {Z[n - 1]}
    </text>
  );
}

// 高清花牌：上方清晰顯示「1–4 編號 + 梅花小徽章」，主體以超大字號顯示「春夏秋冬/梅蘭菊竹」，遠看近看皆一目了然！
function FlowerSuit({ n }) {
  const isSeason = n <= 4;
  const idx = ((n - 1) % 4) + 1;
  const mainColor = isSeason ? RED : BLUE;
  const petalColor = isSeason ? '#ea580c' : '#db2777';
  return (
    <g style={{ fontFamily: CJK_BOLD }}>
      {/* 左上大號正花數字 */}
      <rect x={10} y={10} width={28} height={32} rx={6} fill={mainColor} />
      <text x={24} y={34} textAnchor="middle" fontSize={24} fontWeight={900} fill="#ffffff">
        {idx}
      </text>

      {/* 右上精緻五瓣花章（不遮擋主字） */}
      {[0, 72, 144, 216, 288].map((deg) => (
        <circle
          key={deg}
          cx={74 + 8.5 * Math.cos((deg * Math.PI) / 180)}
          cy={26 + 8.5 * Math.sin((deg * Math.PI) / 180)}
          r={5.8}
          fill={petalColor}
        />
      ))}
      <circle cx={74} cy={26} r={4} fill={GOLD} />

      {/* 中央超大高清花名主字 */}
      <text
        x={50}
        y={108}
        textAnchor="middle"
        fontSize={64}
        fontWeight={900}
        fill={mainColor}
        stroke="#ffffff"
        strokeWidth={3}
        paintOrder="stroke fill"
      >
        {F[n - 1]}
      </text>

      {/* 底部翠綠雙葉托底 */}
      <path d="M50 124 Q30 116 22 128 Q38 133 50 124 Z" fill={GREEN} />
      <path d="M50 124 Q70 116 78 128 Q62 133 50 124 Z" fill={GREEN} />
    </g>
  );
}

function JokerSuit() {
  return (
    <g style={{ fontFamily: CJK_BOLD }}>
      <rect x={9} y={9} width={82} height={122} rx={9} fill="none" stroke="#6d28d9" strokeWidth={4.5} />
      <text x={50} y={33} textAnchor="middle" fontSize={20} fontWeight={900} fill="#6d28d9">
        JOKER
      </text>
      <polygon
        points="50,39 57,56 75,56 60,67 66,84 50,73 34,84 40,67 25,56 43,56"
        fill={GOLD}
        stroke={RED}
        strokeWidth={2.5}
      />
      <text
        x={50}
        y={119}
        textAnchor="middle"
        fontSize={34}
        fontWeight={900}
        fill={RED}
        stroke="#ffffff"
        strokeWidth={2}
        paintOrder="stroke fill"
      >
        百搭
      </text>
    </g>
  );
}

export function FaceSvg({ t }) {
  if (t === '1j') {
    return (
      <svg
        viewBox="0 0 100 140"
        shapeRendering="geometricPrecision"
        textRendering="geometricPrecision"
        className="w-full h-full p-[0.5px] pointer-events-none"
      >
        <JokerSuit />
      </svg>
    );
  }
  const n = Number(t[0]);
  const s = t[1];
  return (
    <svg
      viewBox="0 0 100 140"
      shapeRendering="geometricPrecision"
      textRendering="geometricPrecision"
      className="w-full h-full p-[0.5px] pointer-events-none"
    >
      {s === 'p' && <PinSuit n={n} />}
      {s === 's' && <SouSuit n={n} />}
      {s === 'm' && <ManSuit n={n} />}
      {s === 'z' && <HonorSuit n={n} />}
      {s === 'f' && <FlowerSuit n={n} />}
    </svg>
  );
}

export default function Tile({ t, size = 'md', onClick, raised, highlight, dim, className = '', title }) {
  const isFluid = size === 'hand' || size === 'hand16';
  const base = `${SIZES[size] || SIZES.md} flex items-center justify-center select-none ${isFluid ? '' : 'shrink-0'} transition-transform duration-150 overflow-hidden`;
  if (t === 'back') return <div className={`${base} tile-back ${className}`} />;
  return (
    <div
      title={title || tileName(t)}
      onClick={onClick}
      className={`${base} tile-face ${onClick ? 'cursor-pointer hover:-translate-y-2 active:-translate-y-1' : ''} ${raised ? '-translate-y-2.5 ring-2 ring-amber-400 z-10' : ''} ${highlight ? 'ring-2 ring-yellow-400' : ''} ${dim ? 'opacity-45' : ''} ${className}`}
    >
      <FaceSvg t={t} />
    </div>
  );
}
