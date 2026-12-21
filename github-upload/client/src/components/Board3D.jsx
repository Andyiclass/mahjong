import { useEffect, useRef, useState } from 'react';
import { FaceSvg, WIND, tileName } from './Tile.jsx';
import { Die } from './WallAndDice.jsx';

export const CAM_DEFAULT = { pitch: 35, yaw: 0, zoom: 1 };
const CLAMP = (v, min, max) => Math.min(max, Math.max(min, v));
export const clampCam = (c) => ({
  pitch: CLAMP(c.pitch, 18, 55),
  yaw: CLAMP(c.yaw, -28, 28),
  zoom: CLAMP(c.zoom ?? 1, 0.86, 1.18),
});

/**
 * 高清 3D 六面體麻雀（內部以 960x960 超採樣座標渲染，徹底消除 CSS 3D 貼圖模糊）
 */
export function FlatTile3D({
  t,
  w = 32,
  h = 44,
  d = 15.5,
  z = 0,
  faceDown = false,
  highlight = false,
  shadow = true,
  rotateZ = 0,
  title,
}) {
  const isDown = faceDown || t === 'back';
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
      {shadow && z === 0 && (
        <div
          className="absolute inset-0 rounded-[3px] pointer-events-none"
          style={{
            background: 'rgba(0, 0, 0, 0.42)',
            filter: 'blur(3px)',
            transform: 'translate3d(2px, 3px, 0.3px)',
          }}
        />
      )}

      {/* 頂面 (z = d) */}
      <div
        className="absolute inset-0 rounded-[3.5px] overflow-hidden flex items-center justify-center"
        style={{
          transform: `translateZ(${d}px)`,
          background: isDown
            ? 'linear-gradient(155deg, #2cb97e 0%, #19895a 60%, #106340 100%)'
            : 'linear-gradient(180deg, #ffffff 0%, #faf3e0 86%, #eadbb8 100%)',
          border: highlight
            ? '2.2px solid #facc15'
            : isDown
              ? '1.2px solid rgba(134, 239, 190, 0.55)'
              : '1.2px solid #d5c49a',
          boxShadow: highlight ? '0 0 14px rgba(250, 204, 21, 0.92)' : 'inset 0 1px 1.5px rgba(255,255,255,0.9)',
        }}
      >
        {!isDown && <FaceSvg t={t} />}
      </div>

      <div
        className="absolute left-0 bottom-0 w-full rounded-b-[2px]"
        style={{ height: d, background: southBg, transformOrigin: 'bottom center', transform: 'rotateX(-90deg)' }}
      />
      <div
        className="absolute left-0 top-0 w-full rounded-t-[2px]"
        style={{ height: d, background: northBg, transformOrigin: 'top center', transform: 'rotateX(90deg)' }}
      />
      <div
        className="absolute right-0 top-0 h-full"
        style={{ width: d, background: eastBg, transformOrigin: 'right center', transform: 'rotateY(90deg)' }}
      />
      <div
        className="absolute left-0 top-0 h-full"
        style={{ width: d, background: westBg, transformOrigin: 'left center', transform: 'rotateY(-90deg)' }}
      />
    </div>
  );
}

function StandingTile3D({ w = 27.5, depth = 15, tall = 40 }) {
  return (
    <div className="p3d relative shrink-0" style={{ width: w, height: depth }}>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'rgba(0,0,0,0.45)',
          filter: 'blur(3.5px)',
          transform: 'translate3d(1.5px, -4px, 0.3px) scaleY(1.35)',
        }}
      />
      <div
        className="absolute inset-0 rounded-[2px]"
        style={{
          transform: `translateZ(${tall}px)`,
          background: 'linear-gradient(180deg, #27ae76 0%, #178054 38%, #f8f0dc 38%, #e2d3ae 100%)',
          border: '0.8px solid rgba(255,255,255,0.45)',
        }}
      />
      <div
        className="absolute left-0 top-0 w-full rounded-b-[2.5px]"
        style={{
          height: tall,
          background: 'linear-gradient(170deg, #2ab67c 0%, #178355 60%, #0e5938 100%)',
          border: '1px solid rgba(120, 235, 180, 0.5)',
          transformOrigin: 'top center',
          transform: 'rotateX(90deg)',
        }}
      />
      <div
        className="absolute left-0 bottom-0 w-full"
        style={{
          height: tall,
          background: 'linear-gradient(180deg, #f6eed8 0%, #dfd0ab 100%)',
          transformOrigin: 'bottom center',
          transform: 'rotateX(-90deg)',
        }}
      />
      <div
        className="absolute right-0 top-0 h-full"
        style={{
          width: tall,
          background: 'linear-gradient(180deg, #188255 0%, #116440 38%, #efe4c6 38%, #d4c39b 100%)',
          transformOrigin: 'right center',
          transform: 'rotateY(90deg)',
        }}
      />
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
 * 日麻風格高清牌河（每隻 32x44 高解析渲染，每行 6 隻、面向該玩家自己）
 */
function RiichiRiver3D({ tiles, isLastSeat, riichiIdx = -1, hasRiichiStick = false }) {
  const row1 = tiles.slice(0, 6);
  const row2 = tiles.slice(6, 12);
  const row3 = tiles.slice(12);
  const rows = [row1, row2, row3];

  return (
    <div
      className="p3d absolute flex flex-col gap-[3px]"
      style={{
        left: '50%',
        top: '50%',
        // 6 * 31.5 + 5 * 2.2 = 200px -> -100px
        transform: 'translate(-100px, 104px)',
      }}
    >
      {hasRiichiStick && (
        <div
          className="absolute left-1/2 -top-[9px] -translate-x-1/2 w-[82px] h-[7px] rounded-full bg-[#faf6eb] border border-slate-300 flex items-center justify-center shadow"
          style={{ transform: 'translate(-50%, 0) translateZ(3px)' }}
        >
          <span className="w-[6.5px] h-[6.5px] rounded-full bg-red-600 block" />
        </div>
      )}
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="p3d flex flex-row items-center gap-[2.2px] h-[44px]">
          {row.map((t, cIdx) => {
            const globalIdx = rIdx === 0 ? cIdx : rIdx === 1 ? 6 + cIdx : 12 + cIdx;
            const isLatest = isLastSeat && globalIdx === tiles.length - 1;
            const isRiichiTile = globalIdx === riichiIdx;
            return isRiichiTile ? (
              <div key={globalIdx} className="p3d flex items-center justify-center" style={{ width: 44, height: 44 }}>
                <FlatTile3D
                  t={t}
                  w={31.5}
                  h={44}
                  d={15.5}
                  z={isLatest ? 3 : 0}
                  rotateZ={90}
                  highlight={isLatest}
                />
              </div>
            ) : (
              <FlatTile3D
                key={globalIdx}
                t={t}
                w={31.5}
                h={44}
                d={15.5}
                z={isLatest ? 3 : 0}
                highlight={isLatest}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Wall3D({ wallSeat, wallState, quadrant }) {
  if (!wallState) return null;
  const { stacksPerWall: S, walls, startStack, frontStack, backStack, doraRevealed = [] } = wallState;
  const heights = walls[wallSeat] || [];
  const base = ((4 - wallSeat) % 4) * S;
  const doraMap = new Map(doraRevealed.map((d) => [d.stack, d.tile]));

  const tw = S >= 19 ? 24.3 : 25.8;
  const th = 35;
  const td = 14.2;

  return (
    <div
      className="p3d absolute flex flex-row-reverse items-center gap-[2px]"
      style={{
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, 268px)',
      }}
    >
      {heights.map((h, k) => {
        const ringIdx = base + k;
        const isBreak = startStack !== null && ringIdx === startStack;
        const isFront = frontStack === ringIdx;
        const isBack = backStack === ringIdx;

        return (
          <div key={k} className="p3d flex flex-row-reverse items-center">
            {isBreak && (
              <div className="p3d w-[10px] h-[35px] flex items-center justify-center">
                <div
                  className="w-[3px] h-[33px] rounded-full bg-yellow-400/90"
                  style={{ transform: 'translateZ(3px)', boxShadow: '0 0 8px rgba(250,204,21,0.9)' }}
                />
              </div>
            )}

            <div className="p3d relative" style={{ width: tw, height: th }}>
              <div
                className="absolute inset-0 rounded-[3px]"
                style={{
                  background: h === 0 ? 'rgba(0, 0, 0, 0.18)' : 'transparent',
                  border: isFront
                    ? '2px solid #fde047'
                    : isBack
                      ? '2px solid #e879f9'
                      : h === 0
                        ? '1.2px dashed rgba(255,255,255,0.12)'
                        : 'none',
                }}
              />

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

              {h === 2 && (
                <div className="p3d absolute inset-0">
                  <FlatTile3D
                    t={doraMap.get(ringIdx) || 'back'}
                    faceDown={!doraMap.has(ringIdx)}
                    w={tw}
                    h={th}
                    d={td}
                    z={td + 1}
                    shadow={false}
                    highlight={isFront || isBack || doraMap.has(ringIdx)}
                    title={doraMap.has(ringIdx) ? `寶牌指示牌：${tileName(doraMap.get(ringIdx))}` : undefined}
                  />
                </div>
              )}

              {isFront && (
                <div
                  className="absolute left-1/2 top-1/2 pointer-events-none"
                  style={{ transform: `translate(-50%, -50%) translateZ(${Math.max(1, h) * td + 17}px) rotateZ(${90 * quadrant}deg)` }}
                >
                  <span className="block bg-yellow-400 text-slate-950 text-[11px] font-black px-1.5 py-[1px] rounded shadow whitespace-nowrap">
                    摸
                  </span>
                </div>
              )}
              {isBack && !isFront && (
                <div
                  className="absolute left-1/2 top-1/2 pointer-events-none"
                  style={{ transform: `translate(-50%, -50%) translateZ(${Math.max(1, h) * td + 17}px) rotateZ(${90 * quadrant}deg)` }}
                >
                  <span className="block bg-fuchsia-500 text-white text-[11px] font-black px-1.5 py-[1px] rounded shadow whitespace-nowrap">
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

function PlayerMeldsAndHand3D({ p, ownerSeat, isMe, ended }) {
  return (
    <>
      {/* 左前方：高清 3D 花牌 (26x36) */}
      {p.flowers.length > 0 && (
        <div
          className="p3d absolute flex flex-row gap-[2.5px]"
          style={{ left: '50%', top: '50%', transform: 'translate(-258px, 316px)' }}
        >
          {p.flowers.map((f) => (
            <FlatTile3D key={f} t={f} w={26} h={36.5} d={12.5} />
          ))}
        </div>
      )}

      {/* 右前方：高清 3D 副露 (27x38) */}
      {p.melds.length > 0 && (
        <div
          className="p3d absolute flex flex-row-reverse items-end gap-[7px]"
          style={{ left: '50%', top: '50%', transform: 'translate(-96px, 368px)', width: 382 }}
        >
          {p.melds.map((m, mi) => {
            const relFrom = m.from != null ? (m.from - ownerSeat + 4) % 4 : 0;
            const sideIdx = relFrom === 3 ? 0 : relFrom === 2 ? 1 : relFrom === 1 ? m.tiles.length - 1 : -1;
            return (
              <div key={mi} className="p3d flex flex-row items-end gap-[2px]">
                {m.tiles.map((t, ti) => {
                  const sideways = !m.concealed && ti === sideIdx;
                  return sideways ? (
                    <div key={ti} className="p3d flex items-center justify-center" style={{ width: 37, height: 37 }}>
                      <FlatTile3D t={t} w={26.5} h={37} d={13.5} rotateZ={90} />
                    </div>
                  ) : (
                    <FlatTile3D key={ti} t={t} faceDown={t === 'back'} w={26.5} h={37} d={13.5} />
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* 對手手牌：對局中為 3D 直立暗牌，結算時高清平放攤牌 */}
      {!isMe && (
        <div
          className="p3d absolute flex flex-row items-center gap-[2px]"
          style={{ left: '50%', top: '50%', transform: `translate(${p.handCount >= 15 ? -248 : -232}px, 378px)` }}
        >
          {ended && p.hand
            ? p.hand.map((t, i) => <FlatTile3D key={i} t={t} w={p.hand.length >= 15 ? 24 : 28} h={p.hand.length >= 15 ? 33.5 : 39} d={14} />)
            : Array.from({ length: p.handCount }).map((_, i) => (
                <StandingTile3D key={i} w={p.handCount >= 15 ? 24 : 27.5} />
              ))}
        </div>
      )}
    </>
  );
}

function CenterConsole3D({ g, seat, ws, secs }) {
  const rel = (k) => g.players[(seat + k) % 4];

  return (
    <div
      className="p3d absolute"
      style={{
        width: 186,
        height: 186,
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
      }}
    >
      <div
        className="absolute inset-0 rounded-2xl"
        style={{
          transform: 'translateZ(9px)',
          background: 'linear-gradient(145deg, #2d1b10 0%, #170e08 100%)',
          border: '2px solid rgba(250, 204, 21, 0.48)',
          boxShadow: '0 9px 24px rgba(0,0,0,0.65), inset 0 0 18px rgba(0,0,0,0.8)',
        }}
      >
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
              <div className="absolute bottom-[6px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-[1.5px] rounded bg-black/55">
                <span className={`text-[14px] font-black px-1.5 rounded leading-tight ${isDealer ? 'bg-red-600 text-yellow-200' : 'text-emerald-300'}`}>
                  {g.dealerDecided ? WIND[pl.seatWind] : '·'}
                </span>
                <span className="text-[14px] font-bold text-yellow-300 leading-none">
                  {g.variant === 'riichi' ? pl.score : pl.score >= 0 ? `+${pl.score}` : pl.score}
                </span>
              </div>
              {isTurn && (
                <div
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 w-20 h-[4px] rounded-full bg-yellow-300"
                  style={{ boxShadow: '0 0 10px #fde047' }}
                />
              )}
            </div>
          );
        })}

        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-xl font-black text-yellow-300 tracking-wider leading-none">
            {WIND[g.roundWind]}風局
          </div>
          <div className="text-base text-emerald-200 font-bold mt-1 leading-none">
            餘 <span className="text-xl text-white font-black">{g.wallCount}</span>
          </div>
          {ws?.wallDice && (
            <div className="flex items-center gap-1 mt-1.5">
              {ws.wallDice.dice.map((v, i) => <Die key={i} value={v} size="sm" />)}
            </div>
          )}
          {secs != null && g.phase !== 'end' && (
            <div className={`text-sm font-black leading-none mt-1 ${secs <= 5 ? 'text-red-400' : 'text-amber-200'}`}>
              {secs}s
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Board3D({ g, room, seat, secs, cam, onCamChange }) {
  const wrapRef = useRef(null);
  const stageRef = useRef(null);
  const [scale, setScale] = useState(0.56);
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
      `scale(${(sc * c.zoom).toFixed(4)}) rotateX(${c.pitch.toFixed(2)}deg) rotateY(${tiltY}deg) rotateZ(${c.yaw.toFixed(2)}deg)`;
  }

  // 自動依螢幕可用空間縮放 960x960 超採樣高清 3D 麻雀枱（完美支援手機直向、手機橫向、平板與桌面）
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      const sx = (w - 8) / 990;
      const sy = (h - 6) / 780;
      setScale(CLAMP(Math.min(sx, sy), 0.24, 0.95));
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
      style={{ perspective: '1250px' }}
    >
      {/* 960x960 超採樣真 3D 實木邊框方形麻雀枱 */}
      <div
        ref={stageRef}
        className="p3d relative shrink-0 rounded-[34px] felt-board"
        style={{ width: 960, height: 960 }}
      >
        <div className="wood-rail absolute inset-x-0 top-0 h-[24px] rounded-t-[34px]" style={{ transform: 'translateZ(12px)' }} />
        <div className="wood-rail absolute inset-x-0 bottom-0 h-[24px] rounded-b-[34px]" style={{ transform: 'translateZ(12px)' }} />
        <div className="wood-rail absolute inset-y-0 left-0 w-[24px] rounded-l-[34px]" style={{ transform: 'translateZ(12px)' }} />
        <div className="wood-rail absolute inset-y-0 right-0 w-[24px] rounded-r-[34px]" style={{ transform: 'translateZ(12px)' }} />
        <div className="absolute inset-[24px] border border-yellow-400/20 rounded-[14px] pointer-events-none" />

        <CenterConsole3D g={g} seat={seat} ws={ws} secs={secs} />

        {[0, 1, 2, 3].map((k) => {
          const absSeat = (seat + k) % 4;
          const p = g.players[absSeat];
          return (
            <div
              key={k}
              className="p3d absolute inset-0 pointer-events-none"
              style={{ transform: `rotateZ(${-90 * k}deg)` }}
            >
              <RiichiRiver3D
                tiles={p.discards}
                isLastSeat={lastDiscardSeat === absSeat}
                riichiIdx={p.riichiDiscardIdx}
                hasRiichiStick={p.riichi}
              />
              <Wall3D wallSeat={absSeat} wallState={ws} quadrant={k} />
              <PlayerMeldsAndHand3D p={p} ownerSeat={absSeat} isMe={k === 0} ended={ended} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
