import { WIND } from './Tile.jsx';

// 傳統中式色子（一點、四點為朱紅色，其餘墨黑色）
const PIP_POS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function Die({ value = 1, size = 'md', animate = false }) {
  const dim = size === 'sm' ? 'w-5 h-5 rounded-[4px]' : size === 'lg' ? 'w-11 h-11 sm:w-13 sm:h-13 rounded-xl' : 'w-8 h-8 rounded-lg';
  const isRed = value === 1 || value === 4;
  const r = value === 1 ? 15 : 9.5;
  return (
    <div className={`${dim} bg-gradient-to-br from-[#fffef9] via-[#f5eedc] to-[#dfd1b0] shadow-[0_3px_0_#b6a47b,0_5px_8px_rgba(0,0,0,0.45)] border border-[#e7dac0] inline-flex items-center justify-center shrink-0 ${animate ? 'animate-dice' : ''}`}>
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {(PIP_POS[value] || PIP_POS[1]).map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={isRed ? '#dc2626' : '#0f172a'} />
        ))}
      </svg>
    </div>
  );
}

// 單道牌牆（每棟 2 隻上下疊放；摸牌由牌頭順序減一，槓/花補牌由另一邊槓尾減一）
export function WallBar({ pos, wallSeat, wallState }) {
  if (!wallState) return null;
  const { stacksPerWall: S, walls, startStack, frontStack, backStack, lastDraw } = wallState;
  const heights = walls[wallSeat] || [];
  const base = ((4 - wallSeat) % 4) * S;
  const horiz = pos === 'top' || pos === 'bottom';

  // 確保順時針環在螢幕四邊完全連續：
  // 下(自己): 右 -> 左 | 左(上家): 下 -> 上 | 上(對家): 左 -> 右 | 右(下家): 上 -> 下
  const dirClass =
    pos === 'bottom' ? 'flex-row-reverse' :
    pos === 'top' ? 'flex-row' :
    pos === 'left' ? 'flex-col-reverse' :
    'flex-col';

  const slotSize = horiz
    ? 'w-[11px] h-[16px] sm:w-[15px] sm:h-[22px] lg:w-[17px] lg:h-[24px]'
    : 'w-[16px] h-[9px] sm:w-[22px] sm:h-[12px] lg:w-[24px] lg:h-[13.5px]';

  return (
    <div className={`flex ${dirClass} items-center justify-center gap-[1.5px] sm:gap-[2px] select-none`}>
      {heights.map((h, k) => {
        const ringIdx = base + k;
        const isBreak = startStack !== null && ringIdx === startStack;
        const isFront = frontStack === ringIdx;
        const isBack = backStack === ringIdx;
        const justDrawn = lastDraw?.stack === ringIdx;

        return (
          <div key={k} className={`flex ${dirClass} items-center`}>
            {/* 開門切口分隔線：一邊是順序摸牌牌頭，另一邊是槓尾補牌 */}
            {isBreak && (
              <div
                title="開門位置（一側順序摸牌，另一側槓/花補牌）"
                className={horiz
                  ? 'w-[5px] sm:w-[8px] h-[18px] sm:h-[24px] flex items-center justify-center'
                  : 'h-[5px] sm:h-[8px] w-[18px] sm:w-[24px] flex items-center justify-center'}
              >
                <div className={horiz ? 'w-[2px] h-full bg-yellow-400/80 rounded-full' : 'h-[2px] w-full bg-yellow-400/80 rounded-full'} />
              </div>
            )}

            <div
              title={
                isFront ? `摸牌牌頭（此棟剩 ${h} 隻）` :
                isBack ? `槓/花補牌端（此棟剩 ${h} 隻）` :
                `牌牆（剩 ${h} 隻）`
              }
              className={`${slotSize} relative shrink-0`}
            >
              {/* 空位底座 */}
              {h === 0 && (
                <div className={`w-full h-full rounded-[2px] border border-white/10 bg-black/20 ${justDrawn ? 'ring-1 ring-yellow-300/70 animate-pulse' : ''}`} />
              )}

              {/* 下層麻雀（第 1 隻） */}
              {h >= 1 && (
                <div
                  className={`absolute inset-0 translate-y-[1.5px] rounded-[2px] bg-gradient-to-b from-[#136c46] to-[#0b452c] border ${
                    h === 1
                      ? 'border-amber-200/70 shadow-[0_1px_0_#d8caa8,0_2px_3px_rgba(0,0,0,0.45)]'
                      : 'border-[#dfd2b0]/75'
                  }`}
                />
              )}

              {/* 上層麻雀（第 2 隻，疊高露出雙層立體邊） */}
              {h === 2 && (
                <div
                  className="absolute inset-0 -translate-y-[2px] sm:-translate-y-[3px] rounded-[2px] bg-gradient-to-br from-[#29b87d] via-[#1b8f5f] to-[#126844] border border-[#7ce8b8]/75 shadow-[0_2px_0_#efe3c4,0_3px_3px_rgba(0,0,0,0.5)]"
                />
              )}

              {/* 單層提示小點（讓 2 隻變 1 隻一目了然） */}
              {h === 1 && (
                <span className="absolute inset-0 flex items-center justify-center text-[7px] sm:text-[8px] font-black text-amber-200/90 leading-none pointer-events-none">
                  1
                </span>
              )}

              {/* 牌頭（順序摸牌處）與槓尾（補牌處）標記 */}
              {isFront && (
                <div className="absolute inset-0 -top-[2px] rounded-[2px] ring-2 ring-yellow-300 pointer-events-none z-10">
                  <span className="hidden sm:inline-block absolute -top-4 left-1/2 -translate-x-1/2 bg-yellow-400 text-slate-950 text-[8px] font-black px-1 rounded leading-tight shadow whitespace-nowrap">
                    摸
                  </span>
                </div>
              )}
              {isBack && !isFront && (
                <div className="absolute inset-0 -top-[2px] rounded-[2px] ring-2 ring-fuchsia-400 pointer-events-none z-10">
                  <span className="hidden sm:inline-block absolute -top-4 left-1/2 -translate-x-1/2 bg-fuchsia-500 text-white text-[8px] font-black px-1 rounded leading-tight shadow whitespace-nowrap">
                    槓尾
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const REL_WALL_LABEL = ['莊家自己', '下家', '對家', '上家'];

// 打色子互動面板（定莊 + 開牌）
export function DiceCeremonyOverlay({ g, my, playerAt, secs, onRoll }) {
  const ws = g.wallState;
  const isDealerRoll = g.phase === 'dice_dealer';
  const roller = playerAt(g.turn);
  const dd = ws?.dealerDice;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none p-2">
      <div className="pointer-events-auto wood rounded-2xl px-5 py-4 shadow-2xl border-2 border-yellow-400/60 max-w-sm w-full text-center animate-pop">
        {/* 若剛完成第一擲定莊，先展示定莊色子結果 */}
        {!isDealerRoll && dd && g.handNo === 1 && (
          <div className="mb-3 pb-2.5 border-b border-white/15">
            <div className="text-[11px] text-amber-200/90 mb-1">定莊結果（{playerAt(dd.roller)?.name} 擲出 {dd.sum} 點）</div>
            <div className="flex justify-center gap-2 mb-1">
              {dd.dice.map((v, i) => <Die key={`dd-${i}-${v}`} value={v} size="md" animate />)}
            </div>
            <div className="text-sm font-black text-yellow-300">
              🎯 {playerAt(dd.dealer)?.name} 坐起莊（東位）
            </div>
          </div>
        )}

        <div className="text-lg sm:text-xl font-black text-yellow-300 tracking-wide mb-1">
          {isDealerRoll ? '🎲 第一步：打色子定莊' : '🎲 莊家打色子開牌'}
        </div>
        <p className="text-xs text-amber-100/90 mb-3 leading-relaxed">
          {isDealerRoll
            ? '擲三粒色子，由東位逆時針數點決定誰做莊家'
            : `由莊家 ${roller?.name || ''} 擲三粒色子，決定哪一疊開門及摸牌位置`}
        </p>

        <div className="flex justify-center gap-3 mb-3 py-1">
          <Die value={1} size="lg" />
          <Die value={4} size="lg" />
          <Die value={6} size="lg" />
        </div>

        {my.canRoll ? (
          <button
            onClick={onRoll}
            className="w-full py-2.5 rounded-xl bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 font-black text-base shadow-lg hover:brightness-110 active:scale-95 animate-glow"
          >
            🎲 {isDealerRoll ? '點擊打色子定莊' : '點擊打色子開牌'} {secs != null ? `(${secs}s)` : ''}
          </button>
        ) : (
          <div className="text-sm text-emerald-200 font-bold py-1.5 bg-black/30 rounded-lg">
            等待 {roller?.isBot ? '🤖 ' : ''}{roller?.name} 擲色子… {secs != null ? `(${secs}s)` : ''}
          </div>
        )}
      </div>
    </div>
  );
}

// 莊家擲完開牌色子後的動畫提示卡
export function WallDiceToast({ wallDice, dealer, playerAt }) {
  if (!wallDice) return null;
  const relIdx = (wallDice.openWall - dealer + 4) % 4;
  const wallOwner = playerAt(wallDice.openWall)?.name || WIND[relIdx];
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-2">
      <div className="wood rounded-2xl px-5 py-3.5 shadow-2xl border-2 border-yellow-400/80 text-center animate-pop">
        <div className="text-xs text-amber-200 mb-1">莊家 {playerAt(dealer)?.name} 擲出</div>
        <div className="flex justify-center gap-2.5 my-1.5">
          {wallDice.dice.map((v, i) => <Die key={i} value={v} size="lg" animate />)}
        </div>
        <div className="text-xl font-black text-yellow-300">{wallDice.sum} 點！</div>
        <div className="text-xs text-emerald-200 mt-0.5 font-bold">
          {REL_WALL_LABEL[relIdx]}（{wallOwner}）門前 · 右數留 {wallDice.offset} 棟開牌
        </div>
      </div>
    </div>
  );
}
