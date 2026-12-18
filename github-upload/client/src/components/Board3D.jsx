import { useEffect, useRef, useState } from 'react';
import { FaceSvg, WIND, tileName } from './Tile.jsx';
import { Die } from './WallAndDice.jsx';

export const CAM_DEFAULT = { pitch: 35, yaw: 0, zoom: 1 };
const CLAMP = (v, min, max) => Math.min(max, Math.max(min, v));
export const clampCam = (c) => ({
  pitch: CLAMP(c.pitch, 18, 55), // 俯仰限制：不可低於桌面或翻轉
  yaw: CLAMP(c.yaw, -28, 28),    // 左右限制：永遠留在自己座位後方，絕不繞到對手牌面後
  zoom: CLAMP(c.zoom ?? 1, 0.86, 1.16),
});

/**
 * 平放於枱面的真 3D 六面體麻雀（用於日麻四向牌河、四疊牌山、副露、花牌、攤牌）
 * faceDown=true 時牌背翠玉朝上、象牙白朝下；faceDown=false 時雕刻牌面朝上、翠玉朝下。
 */
export function FlatTile3D({
  t,
  w = 21,
  h = 29,
  d = 10.5,
  z = 0,
  faceDown = false,
  highlight = false,
  shadow = true,
  rotateZ = 0,
  title,
}) {
  const isDown = faceDown || t === 'back';
  // 側面雙色漸層：確保象牙白層緊貼牌面、翠玉層緊貼牌背
  const southBg = isDown
    ? 'linear-gradient(180deg, #1d9462 0%, #126944 40%, #efe3c2 40%, #d4c39a 100%)'
    : 'linear-gradient(180deg, #f7efda 0%, #ddd0ad 62%, #167a50 62%, #0d4e32 100%)';
  const northBg = isDown
    ? 'linear-gradient(0deg, #1d9462 0%, #126944 40%, #efe3c2 40%, #d4c39a 100%)'
    : 'linear-gradient(0deg, #f7efda 0%, #ddd0ad 62%, #167a50 62%, #0d4e32 100%)';
  const eastBg = isDown
    ? 'linear-gradient(90deg, #188054 0%, #0f5a3a 40%, #e4d6b3 40%, #c8b68d 100%)'
    : 'linear-gradient(90deg, #ede2c6 0%, #cfc09a 62%, #136b46 62%, #0b432b 100%)';
  const westBg = isDown
    ? 'linear-gradient(270deg, #188054 0%, #0f5a3a 40%, #e4d6b3 40%, #c8b68d 100%)'
    : 'linear-gradient(270deg, #ede2c6 0%, #cfc09a 62%, #136b46 62%, #0b432b 100%)';

  return (
    <div
      title={title || (!isDown ? tileName(t) : undefined)}
      className="p3d relative shrink-0 select-none"
      style={{
        width: w,
        height: h,
        transform: `translateZ(${z}px)${rotateZ ? ` rotateZ(${rotateZ}deg)` : ''}`,
      }}
    >
      {/* 桌面投影 */}
      {shadow && z === 0 && (
        <div
          className="absolute inset-0 rounded-[2px] pointer-events-none"
          style={{
            background: 'rgba(0, 0, 0, 0.42)',
            filter: 'blur(2px)',
            transform: 'translate3d(1.5px, 2px, 0.2px)',
          }}
        />
      )}

      {/* 頂面 (z = d) */}
      <div
        className="absolute inset-0 rounded-[2.5px] overflow-hidden flex items-center justify-center"
        style={{
          transform: `translateZ(${d}px)`,
          background: isDown
            ? 'linear-gradient(155deg, #2cb97e 0%, #19895a 60%, #106340 100%)'
            : 'linear-gradient(180deg, #fffefb 0%, #f8f0da 85%, #e7d8b4 100%)',
          border: highlight
            ? '1.6px solid #facc15'
            : isDown
              ? '1px solid rgba(134, 239, 190, 0.55)'
              : '1px solid #d8c8a0',
          boxShadow: highlight ? '0 0 10px rgba(250, 204, 21, 0.9)' : 'inset 0 0.5px 1px rgba(255,255,255,0.8)',
        }}
      >
        {!isDown && <FaceSvg t={t} />}
      </div>

      {/* 南側面 (+Y) */}
      <div
        className="absolute left-0 bottom-0 w-full rounded-b-[1.5px]"
        style={{ height: d, background: southBg, transformOrigin: 'bottom center', transform: 'rotateX(-90deg)' }}
      />
      {/* 北側面 (-Y) */}
      <div
        className="absolute left-0 top-0 w-full rounded-t-[1.5px]"
        style={{ height: d, background: northBg, transformOrigin: 'top center', transform: 'rotateX(90deg)' }}
      />
      {/* 東側面 (+X) */}
      <div
        className="absolute right-0 top-0 h-full"
        style={{ width: d, background: eastBg, transformOrigin: 'right center', transform: 'rotateY(90deg)' }}
      />
      {/* 西側面 (-X) */}
      <div
        className="absolute left-0 top-0 h-full"
        style={{ width: d, background: westBg, transformOrigin: 'left center', transform: 'rotateY(-90deg)' }}
      />
    </div>
  );
}

/**
 * 對手直立暗牌（立牌）：
 * 朝向牌桌中心（-Y）為翠玉牌背，頂部與左右為雙色立體厚度，背向中心（+Y）為純象牙空白面（絕無牌面資料，任何角度皆不可偷看）
 */
function StandingTile3D({ w = 18.5, depth = 10, tall = 27 }) {
  return (
    <div className="p3d relative shrink-0" style={{ width: w, height: depth }}>
      {/* 桌面立牌陰影 */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'rgba(0,0,0,0.45)',
          filter: 'blur(2.5px)',
          transform: 'translate3d(1px, -3px, 0.2px) scaleY(1.35)',
        }}
      />
      {/* 頂端厚度面 (z = tall)：北側翠玉 + 南側象牙白 */}
      <div
        className="absolute inset-0 rounded-[1.5px]"
        style={{
          transform: `translateZ(${tall}px)`,
          background: 'linear-gradient(180deg, #27ae76 0%, #178054 38%, #f8f0dc 38%, #e2d3ae 100%)',
          border: '0.6px solid rgba(255,255,255,0.45)',
        }}
      />
      {/* 朝向中心面 (-Y, 北面)：翠玉牌背 */}
      <div
        className="absolute left-0 top-0 w-full rounded-b-[2px]"
        style={{
          height: tall,
          background: 'linear-gradient(170deg, #2ab67c 0%, #178355 60%, #0e5938 100%)',
          border: '0.8px solid rgba(120, 235, 180, 0.5)',
          transformOrigin: 'top center',
          transform: 'rotateX(90deg)',
        }}
      />
      {/* 背向中心面 (+Y, 南面)：純空白象牙色，不含任何牌面資訊 */}
      <div
        className="absolute left-0 bottom-0 w-full"
        style={{
          height: tall,
          background: 'linear-gradient(180deg, #f6eed8 0%, #dfd0ab 100%)',
          transformOrigin: 'bottom center',
          transform: 'rotateX(-90deg)',
        }}
      />
      {/* 右側面 (+X) */}
      <div
        className="absolute right-0 top-0 h-full"
        style={{
          width: tall,
          background: 'linear-gradient(180deg, #188255 0%, #116440 38%, #efe4c6 38%, #d4c39b 100%)',
          transformOrigin: 'right center',
          transform: 'rotateY(90deg)',
        }}
      />
      {/* 左側面 (-X) */}
      <div
        className="absolute left-0 top-0 h-full"
        style={{
          width: tall,
          background: 'linear-gradient(180deg, #188255 0%, #116440 38%, #efe4c6 38%, #d4c39b 100%)',
          transformOrigin: 'left center',
          transform: 'rotateY(-90deg)',
        }}
      />
    </div>
  );
}

/**
 * 日麻風格牌河（河 / 捨牌）：
 * - 每行固定 6 隻，由該玩家視角的「左至右」排列
 * - 第 1 行最貼近中央風圈盤，第 2、3 行依序向該玩家座位方向外推
 * - 每隻牌皆正立面向打出該牌的玩家自己；日麻「立直宣言牌」會依實規橫放 90°！
 */
function RiichiRiver3D({ tiles, isLastSeat, riichiIdx = -1, hasRiichiStick = false }) {
  const row1 = tiles.slice(0, 6);
  const row2 = tiles.slice(6, 12);
  const row3 = tiles.slice(12);
  const rows = [row1, row2, row3];

  return (
    <div
      className="p3d absolute flex flex-col gap-[2px]"
      style={{
        left: '50%',
        top: '50%',
        transform: 'translate(-66.75px, 69px)',
      }}
    >
      {/* 日麻 1000 點立直棒（置於中央風圈盤與第 1 列牌河之間） */}
      {hasRiichiStick && (
        <div
          className="absolute left-1/2 -top-[6px] -translate-x-1/2 w-[54px] h-[5px] rounded-full bg-[#faf6eb] border border-slate-300 flex items-center justify-center shadow"
          style={{ transform: 'translate(-50%, 0) translateZ(2px)' }}
        >
          <span className="w-[4.5px] h-[4.5px] rounded-full bg-red-600 block" />
        </div>
      )}
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="p3d flex flex-row items-center gap-[1.5px] h-[29px]">
          {row.map((t, cIdx) => {
            const globalIdx = rIdx === 0 ? cIdx : rIdx === 1 ? 6 + cIdx : 12 + cIdx;
            const isLatest = isLastSeat && globalIdx === tiles.length - 1;
            const isRiichiTile = globalIdx === riichiIdx;
            return isRiichiTile ? (
              <div key={globalIdx} className="p3d flex items-center justify-center" style={{ width: 29, height: 29 }}>
                <FlatTile3D
                  t={t}
                  w={21}
                  h={29}
                  d={10.5}
                  z={isLatest ? 2 : 0}
                  rotateZ={90}
                  highlight={isLatest}
                />
              </div>
            ) : (
              <FlatTile3D
                key={globalIdx}
                t={t}
                w={21}
                h={29}
                d={10.5}
                z={isLatest ? 2 : 0}
                highlight={isLatest}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * 單邊 3D 雙層牌牆（每棟上下疊放兩層真 3D 麻雀：h=2 為雙層，h=1 為單層，h=0 為空位）
 * 在該家局部座標中：右手邊 (+X) 為 k=0，順時針向左 (-X) 遞增至 k=S-1
 */
function Wall3D({ wallSeat, wallState, quadrant }) {
  if (!wallState) return null;
  const { stacksPerWall: S, walls, startStack, frontStack, backStack, doraRevealed = [] } = wallState;
  const heights = walls[wallSeat] || [];
  const base = ((4 - wallSeat) % 4) * S;
  const doraMap = new Map(doraRevealed.map((d) => [d.stack, d.tile]));

  // 美麻每牆 19 棟略縮寬度確保四角完美貼合
  const tw = S >= 19 ? 16.2 : 17.2;
  const th = 23.5;
  const td = 9.5;

  return (
    <div
      className="p3d absolute flex flex-row-reverse items-center gap-[1.4px]"
      style={{
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, 179px)',
      }}
    >
      {heights.map((h, k) => {
        const ringIdx = base + k;
        const isBreak = startStack !== null && ringIdx === startStack;
        const isFront = frontStack === ringIdx;
        const isBack = backStack === ringIdx;

        return (
          <div key={k} className="p3d flex flex-row-reverse items-center">
            {/* 開門物理切口（分隔順序摸牌端與另一邊槓尾補牌端） */}
            {isBreak && (
              <div className="p3d w-[7px] h-[24px] flex items-center justify-center">
                <div
                  className="w-[2px] h-[22px] rounded-full bg-yellow-400/85"
                  style={{ transform: 'translateZ(2px)', boxShadow: '0 0 6px rgba(250,204,21,0.9)' }}
                />
              </div>
            )}

            <div className="p3d relative" style={{ width: tw, height: th }}>
              {/* 牌牆底座槽印 */}
              <div
                className="absolute inset-0 rounded-[2px]"
                style={{
                  background: h === 0 ? 'rgba(0, 0, 0, 0.18)' : 'transparent',
                  border: isFront
                    ? '1.5px solid #fde047'
                    : isBack
                      ? '1.5px solid #e879f9'
                      : h === 0
                        ? '1px dashed rgba(255,255,255,0.1)'
                        : 'none',
                }}
              />

              {/* 下層麻雀 (第 1 層, z = 0 .. td) */}
              {h >= 1 && (
                <div className="p3d absolute inset-0">
                  <FlatTile3D
                    t="back"
                    faceDown
                    w={tw}
                    h={th}
                    d={td}
                    z={0}
                    highlight={h === 1 && (isFront || isBack)}
                  />
                </div>
              )}

              {/* 上層麻雀 (第 2 層, 日麻王牌寶牌指示牌直接翻開朝上！) */}
              {h === 2 && (
                <div className="p3d absolute inset-0">
                  <FlatTile3D
                    t={doraMap.get(ringIdx) || 'back'}
                    faceDown={!doraMap.has(ringIdx)}
                    w={tw}
                    h={th}
                    d={td}
                    z={td + 0.8}
                    shadow={false}
                    highlight={isFront || isBack || doraMap.has(ringIdx)}
                    title={doraMap.has(ringIdx) ? `寶牌指示牌：${tileName(doraMap.get(ringIdx))}` : undefined}
                  />
                </div>
              )}

              {/* 浮空 3D 牌頭「摸」與另一邊「槓尾」指示牌（反向旋轉保持文字永遠正向易讀） */}
              {isFront && (
                <div
                  className="absolute left-1/2 top-1/2 pointer-events-none"
                  style={{ transform: `translate(-50%, -50%) translateZ(${Math.max(1, h) * td + 12}px) rotateZ(${90 * quadrant}deg)` }}
                >
                  <span className="block bg-yellow-400 text-slate-950 text-[8px] font-black px-1 py-[0.5px] rounded shadow whitespace-nowrap">
                    摸
                  </span>
                </div>
              )}
              {isBack && !isFront && (
                <div
                  className="absolute left-1/2 top-1/2 pointer-events-none"
                  style={{ transform: `translate(-50%, -50%) translateZ(${Math.max(1, h) * td + 12}px) rotateZ(${90 * quadrant}deg)` }}
                >
                  <span className="block bg-fuchsia-500 text-white text-[8px] font-black px-1 py-[0.5px] rounded shadow whitespace-nowrap">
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

/**
 * 3D 副露（上/碰/槓）與花牌：依日麻/港麻慣例置於該家右前方，牌面朝向該家；
 * 吃碰明槓會將被鳴之牌橫放以示來源（上家=左、對家=中、下家=右）
 */
function PlayerMeldsAndHand3D({ p, ownerSeat, isMe, ended }) {
  return (
    <>
      {/* 左前方（緊貼自己牌牆左端）：3D 花牌，避免與鄰家副露重疊 */}
      {p.flowers.length > 0 && (
        <div
          className="p3d absolute flex flex-row gap-[1.5px]"
          style={{ left: '50%', top: '50%', transform: 'translate(-172px, 212px)' }}
        >
          {p.flowers.map((f) => (
            <FlatTile3D key={f} t={f} w={16} h={22.5} d={8.5} />
          ))}
        </div>
      )}

      {/* 右前方：3D 副露（上/碰/槓） */}
      {p.melds.length > 0 && (
        <div
          className="p3d absolute flex flex-row-reverse items-end gap-[5px]"
          style={{ left: '50%', top: '50%', transform: 'translate(-65px, 246px)', width: 255 }}
        >
          {p.melds.map((m, mi) => {
            const relFrom = m.from != null ? (m.from - ownerSeat + 4) % 4 : 0;
            // relFrom: 1=下家(最右牌橫放), 2=對家(中間牌橫放), 3=上家(最左牌橫放)
            const sideIdx = relFrom === 3 ? 0 : relFrom === 2 ? 1 : relFrom === 1 ? m.tiles.length - 1 : -1;
            return (
              <div key={mi} className="p3d flex flex-row items-end gap-[1.2px]">
                {m.tiles.map((t, ti) => {
                  const sideways = !m.concealed && ti === sideIdx;
                  return sideways ? (
                    <div key={ti} className="p3d flex items-center justify-center" style={{ width: 24, height: 24 }}>
                      <FlatTile3D t={t} w={17.5} h={24} d={9} rotateZ={90} />
                    </div>
                  ) : (
                    <FlatTile3D key={ti} t={t} faceDown={t === 'back'} w={17.5} h={24} d={9} />
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* 對手手牌：對局中為 3D 直立暗牌（立牌，自動適配 13 張或台麻 16 張），結算時平放攤牌 */}
      {!isMe && (
        <div
          className="p3d absolute flex flex-row items-center gap-[1.3px]"
          style={{ left: '50%', top: '50%', transform: `translate(${p.handCount >= 15 ? -166 : -155}px, 252px)` }}
        >
          {ended && p.hand
            ? p.hand.map((t, i) => <FlatTile3D key={i} t={t} w={p.hand.length >= 15 ? 16 : 18.5} h={p.hand.length >= 15 ? 22.5 : 25.5} d={9.5} />)
            : Array.from({ length: p.handCount }).map((_, i) => (
                <StandingTile3D key={i} w={p.handCount >= 15 ? 16 : 18.5} />
              ))}
        </div>
      )}
    </>
  );
}

/**
 * 中央立體電動麻雀枱顯示盤（四邊東/南/西/北與分數各自面向該方位玩家）
 */
function CenterConsole3D({ g, seat, ws, secs }) {
  const rel = (k) => g.players[(seat + k) % 4];

  return (
    <div
      className="p3d absolute"
      style={{
        width: 124,
        height: 124,
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
      }}
    >
      {/* 顯示盤立體底座側面 */}
      <div
        className="absolute inset-0 rounded-xl"
        style={{
          transform: 'translateZ(6px)',
          background: 'linear-gradient(145deg, #2d1b10 0%, #170e08 100%)',
          border: '1.5px solid rgba(250, 204, 21, 0.45)',
          boxShadow: '0 6px 16px rgba(0,0,0,0.65), inset 0 0 12px rgba(0,0,0,0.8)',
        }}
      >
        {/* 四邊玩家門風、分數與出牌呼吸燈（各自面向該座位玩家！） */}
        {[0, 1, 2, 3].map((k) => {
          const pl = rel(k);
          const isTurn = (g.phase === 'discard' || g.phase === 'dice_dealer' || g.phase === 'dice_wall') && g.turn === pl.seat;
          const isDealer = g.dealerDecided && pl.seat === g.dealer;
          return (
            <div
              key={k}
              className="absolute inset-0 pointer-events-none"
              style={{ transform: `rotate(${-90 * k}deg)` }}
            >
              <div className="absolute bottom-[4px] left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-[1px] rounded bg-black/55">
                <span className={`text-[10px] font-black px-1 rounded leading-tight ${isDealer ? 'bg-red-600 text-yellow-200' : 'text-emerald-300'}`}>
                  {g.dealerDecided ? WIND[pl.seatWind] : '·'}
                </span>
                <span className="text-[10px] font-bold text-yellow-300 leading-none">
                  {pl.score >= 0 ? `+${pl.score}` : pl.score}
                </span>
              </div>
              {isTurn && (
                <div
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-[3px] rounded-full bg-yellow-300"
                  style={{ boxShadow: '0 0 8px #fde047' }}
                />
              )}
            </div>
          );
        })}

        {/* 正中央圈風、餘牌、色子與計時 */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-sm font-black text-yellow-300 tracking-wider leading-none">
            {WIND[g.roundWind]}風局
          </div>
          <div className="text-[11px] text-emerald-200 font-bold mt-0.5 leading-none">
            餘 <span className="text-sm text-white font-black">{g.wallCount}</span>
          </div>
          {ws?.wallDice && (
            <div className="flex items-center gap-0.5 mt-1 scale-[0.78]">
              {ws.wallDice.dice.map((v, i) => <Die key={i} value={v} size="sm" />)}
            </div>
          )}
          {secs != null && g.phase !== 'end' && (
            <div className={`text-[10px] font-black leading-none mt-0.5 ${secs <= 5 ? 'text-red-400' : 'text-amber-200'}`}>
              {secs}s
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 完整 3D 麻雀枱場景（支援滑鼠/觸控有限角度拖曳移動視點，嚴格限制俯仰與水平角防止穿模或偷看）
 */
export default function Board3D({ g, room, seat, secs, cam, onCamChange }) {
  const wrapRef = useRef(null);
  const stageRef = useRef(null);
  const [scale, setScale] = useState(0.85);
  const liveCam = useRef(cam);
  const dragRef = useRef(null);

  useEffect(() => {
    liveCam.current = cam;
    applyTransform(cam, scale);
  }, [cam, scale]);

  function applyTransform(c, sc) {
    if (!stageRef.current) return;
    const tiltY = (-c.yaw * 0.14).toFixed(2);
    stageRef.current.style.transform =
      `scale(${(sc * c.zoom).toFixed(3)}) rotateX(${c.pitch.toFixed(2)}deg) rotateY(${tiltY}deg) rotateZ(${c.yaw.toFixed(2)}deg)`;
  }

  // 自動依螢幕可用空間縮放 640x640 3D 方形麻雀枱（適配桌機與手機橫向）
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      const sx = (w - 16) / 670;
      const sy = (h - 8) / 535;
      setScale(CLAMP(Math.min(sx, sy), 0.36, 1.22));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startPitch: liveCam.current.pitch,
      startYaw: liveCam.current.yaw,
    };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const next = clampCam({
      ...liveCam.current,
      yaw: d.startYaw + dx * 0.22,
      pitch: d.startPitch - dy * 0.2,
    });
    liveCam.current = next;
    applyTransform(next, scale);
  };

  const onPointerUp = (e) => {
    if (!dragRef.current || dragRef.current.id !== e.pointerId) return;
    dragRef.current = null;
    onCamChange(liveCam.current);
  };

  const onWheel = (e) => {
    const next = clampCam({
      ...liveCam.current,
      zoom: liveCam.current.zoom - e.deltaY * 0.0005,
    });
    liveCam.current = next;
    applyTransform(next, scale);
    onCamChange(next);
  };

  const ws = g.wallState;
  const ended = g.phase === 'end';
  const lastDiscardSeat = g.lastDiscard?.seat;

  return (
    <div
      ref={wrapRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing touch-none"
      style={{ perspective: '1150px' }}
    >
      {/* 640x640 真 3D 實木邊框方形麻雀枱 */}
      <div
        ref={stageRef}
        className="p3d relative shrink-0 rounded-[24px] felt-board"
        style={{ width: 640, height: 640 }}
      >
        {/* 四邊立體實木枱框 (高出絨布枱面) */}
        <div className="wood-rail absolute inset-x-0 top-0 h-[16px] rounded-t-[24px]" style={{ transform: 'translateZ(8px)' }} />
        <div className="wood-rail absolute inset-x-0 bottom-0 h-[16px] rounded-b-[24px]" style={{ transform: 'translateZ(8px)' }} />
        <div className="wood-rail absolute inset-y-0 left-0 w-[16px] rounded-l-[24px]" style={{ transform: 'translateZ(8px)' }} />
        <div className="wood-rail absolute inset-y-0 right-0 w-[16px] rounded-r-[24px]" style={{ transform: 'translateZ(8px)' }} />
        {/* 內框金線裝飾 */}
        <div className="absolute inset-[16px] border border-yellow-400/20 rounded-[10px] pointer-events-none" />

        {/* 中央立體電動風圈顯示盤 */}
        <CenterConsole3D g={g} seat={seat} ws={ws} secs={secs} />

        {/* 四家方位象限：k=0(自己/下, 0°), k=1(下家/右, -90°), k=2(對家/上, -180°), k=3(上家/左, -270°) */}
        {[0, 1, 2, 3].map((k) => {
          const absSeat = (seat + k) % 4;
          const p = g.players[absSeat];
          return (
            <div
              key={k}
              className="p3d absolute inset-0 pointer-events-none"
              style={{ transform: `rotateZ(${-90 * k}deg)` }}
            >
              {/* 日麻四向牌河：每行 6 隻、面向該位玩家自己（支援立直橫牌與立直棒） */}
              <RiichiRiver3D
                tiles={p.discards}
                isLastSeat={lastDiscardSeat === absSeat}
                riichiIdx={p.riichiDiscardIdx}
                hasRiichiStick={p.riichi}
              />

              {/* 該家門前雙層 3D 牌牆 */}
              <Wall3D wallSeat={absSeat} wallState={ws} quadrant={k} />

              {/* 該家 3D 花牌、副露與對手 3D 立牌 */}
              <PlayerMeldsAndHand3D p={p} ownerSeat={absSeat} isMe={k === 0} ended={ended} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
