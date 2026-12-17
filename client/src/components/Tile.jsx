const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const Z = ['東', '南', '西', '北', '中', '發', '白'];
const F = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
export const WIND = ['東', '南', '西', '北'];

export function tileName(t) {
  if (!t || t === 'back') return '';
  const n = Number(t[0]);
  switch (t[1]) {
    case 'm': return NUM[n - 1] + '萬';
    case 'p': return n + '筒';
    case 's': return n + '索';
    case 'z': return Z[n - 1];
    case 'f': return F[n - 1];
    default: return t;
  }
}

const SIZES = {
  xs: 'w-[18px] h-[25px] text-[9px] rounded-[3px]',
  sm: 'w-[24px] h-[33px] text-[11px] rounded-[4px] sm:w-[28px] sm:h-[38px] sm:text-[12px]',
  md: 'w-[30px] h-[42px] text-[13px] rounded-[5px] sm:w-[36px] sm:h-[50px] sm:text-[15px]',
  lg: 'w-[34px] h-[48px] text-[14px] rounded-[5px] sm:w-[46px] sm:h-[64px] sm:text-[19px] lg:w-[52px] lg:h-[72px] lg:text-[22px]',
};

function Face({ t }) {
  const n = Number(t[0]);
  const s = t[1];
  if (s === 'm') return (<><span className="text-slate-900 font-bold leading-none">{NUM[n - 1]}</span><span className="text-red-700 font-bold leading-none">萬</span></>);
  if (s === 'p') return (<><span className="text-blue-800 font-black leading-none">{n}</span><span className="text-blue-700 leading-none text-[0.8em]">筒</span></>);
  if (s === 's') return (<><span className="text-emerald-700 font-black leading-none">{n}</span><span className="text-emerald-700 leading-none text-[0.8em]">索</span></>);
  if (s === 'z') {
    const color = n === 5 ? 'text-red-600' : n === 6 ? 'text-green-700' : n === 7 ? 'text-sky-700' : 'text-slate-900';
    if (n === 7) return <span className={`${color} font-black leading-none border-2 border-sky-700 rounded px-[2px]`}>白</span>;
    return <span className={`${color} font-black text-[1.35em] leading-none`}>{Z[n - 1]}</span>;
  }
  if (s === 'f') return (<><span className={`${n <= 4 ? 'text-orange-600' : 'text-fuchsia-700'} font-black leading-none`}>{F[n - 1]}</span><span className="text-slate-500 leading-none text-[0.7em]">{(n - 1) % 4 + 1}</span></>);
  return t;
}

export default function Tile({ t, size = 'md', onClick, raised, highlight, dim, className = '', title }) {
  const base = `${SIZES[size]} flex flex-col items-center justify-center select-none shrink-0 transition-transform duration-150`;
  if (t === 'back') return <div className={`${base} tile-back ${className}`} />;
  return (
    <div
      title={title || tileName(t)}
      onClick={onClick}
      className={`${base} tile-face ${onClick ? 'cursor-pointer hover:-translate-y-2' : ''} ${raised ? '-translate-y-2' : ''} ${highlight ? 'ring-2 ring-yellow-400' : ''} ${dim ? 'opacity-50' : ''} ${className}`}
    >
      <Face t={t} />
    </div>
  );
}
