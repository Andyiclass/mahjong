import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { sfx } from '../sound.js';
import Tile, { WIND, tileName } from './Tile.jsx';
import ResultModal from './ResultModal.jsx';
import { DiceCeremonyOverlay, WallDiceToast } from './WallAndDice.jsx';
import Board3D, { CAM_DEFAULT, clampCam } from './Board3D.jsx';

const EVENT_LABEL = { pong: '碰', kong: '槓', chow: '上', hu: '食糊', zimo: '自摸', flower: '補花' };

function SeatTag({ p, player, g, active, compact = false }) {
  const isDealer = g.dealerDecided && p.seat === g.dealer;
  return (
    <div className={`flex items-center gap-1.5 ${compact ? 'px-2 py-0.5' : 'px-2.5 py-1'} rounded-lg bg-black/55 backdrop-blur-sm border border-white/15 shadow-lg ${active ? 'animate-glow' : ''}`}>
      <span className={`w-5 h-5 sm:w-6 sm:h-6 text-xs sm:text-sm rounded-full flex items-center justify-center font-black ${isDealer ? 'bg-red-600 text-yellow-200 ring-1 ring-yellow-300' : 'bg-emerald-800'}`}>
        {g.dealerDecided ? WIND[p.seatWind] : '?'}
      </span>
      <div className="text-xs leading-tight">
        <div className="font-bold truncate max-w-[82px] sm:max-w-[96px]">
          {player?.isBot ? '🤖' : ''}{player?.name}
          {!player?.connected && !player?.isBot && <span className="text-red-300"> (離線)</span>}
        </div>
        <div className="text-yellow-300 text-[11px]">
          {p.score >= 0 ? '+' : ''}{p.score}
          {isDealer && <span className="ml-1 text-red-300 font-bold">莊</span>}
        </div>
      </div>
    </div>
  );
}

export default function Table({ state, onLeave }) {
  const { game: g, room, you } = state;
  const seat = you.seat;
  const me = g.players[seat];
  const my = g.my;
  const playerAt = (s) => room.players.find((p) => p.seat === s);
  const rel = (k) => g.players[(seat + k) % 4];
  const [selected, setSelected] = useState(null);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [banner, setBanner] = useState(null);
  const [diceToast, setDiceToast] = useState(null);
  const [cam, setCam] = useState(CAM_DEFAULT);
  const deadlineRef = useRef(null);
  const lastEventId = useRef(null);

  useEffect(() => { deadlineRef.current = state.timeLeft != null ? Date.now() + state.timeLeft : null; }, [state]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  // 音效與事件動畫
  useEffect(() => {
    const e = g.lastEvent;
    if (!e || e.id === lastEventId.current) return;
    const first = lastEventId.current === null;
    lastEventId.current = e.id;
    if (first) return;
    if (e.type === 'dice_dealer' || e.type === 'dice_wall') {
      sfx.dice();
      if (e.type === 'dice_wall') {
        const id = e.id;
        setDiceToast({ dice: e.dice, sum: e.sum, openWall: e.openWall, offset: e.offset, id });
        setTimeout(() => setDiceToast((cur) => (cur?.id === id ? null : cur)), 2000);
      }
      return;
    }
    if (e.type === 'discard') sfx.discard();
    else if (e.type === 'kong') sfx.kong();
    else if (e.type === 'pong' || e.type === 'chow' || e.type === 'flower') sfx.claim();
    else if (e.type === 'hu' || e.type === 'zimo') sfx.win();
    else if (e.type === 'draw') sfx.draw();
    if (EVENT_LABEL[e.type]) {
      setBanner({ text: EVENT_LABEL[e.type], name: playerAt(e.seat)?.name, id: e.id });
      setTimeout(() => setBanner((b) => (b && b.id === e.id ? null : b)), 1200);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.lastEvent]);

  const myTurn = g.phase === 'discard' && g.turn === seat;
  const prevPrompt = useRef(false);
  useEffect(() => {
    const prompt = myTurn || !!my.claim || !!my.canRoll;
    if (prompt && !prevPrompt.current) sfx.turn();
    prevPrompt.current = prompt;
  }, [myTurn, my.claim, my.canRoll]);
  useEffect(() => setSelected(null), [g.turn, g.phase, me.handCount]);

  const act = async (a) => {
    const res = await emit('action', a);
    setErr(res.ok ? '' : res.error);
  };
  const clickTile = (t, key) => {
    if (!myTurn) return;
    if (selected === key || window.matchMedia('(hover: hover)').matches) act({ type: 'discard', tile: t });
    else setSelected(key);
  };

  // 手牌：剛摸的牌放最右邊
  const handTiles = useMemo(() => {
    const h = [...(me.hand || [])];
    let drawn = null;
    if (my.lastDraw) {
      const i = h.lastIndexOf(my.lastDraw);
      if (i >= 0) { h.splice(i, 1); drawn = my.lastDraw; }
    }
    return { h, drawn };
  }, [me.hand, my.lastDraw]);

  const secs = deadlineRef.current ? Math.max(0, Math.ceil((deadlineRef.current - now) / 1000)) : null;
  const claim = my.claim;
  const self = my.self;
  const isDicePhase = g.phase === 'dice_dealer' || g.phase === 'dice_wall';
  const isActiveSeat = (s) => (g.phase === 'discard' || isDicePhase) && g.turn === s;

  return (
    <div className="h-full w-full overflow-hidden flex flex-col relative select-none">
      {/* 頂部資訊與 3D 視角控制列 */}
      <div className="flex items-center justify-between px-2.5 py-1 text-xs bg-black/50 border-b border-white/10 z-20 shrink-0">
        <div className="flex gap-2.5 items-center flex-wrap">
          <span className="font-bold text-yellow-300">房間 {room.id}</span>
          <span>{WIND[g.roundWind]}圈 · 第 {g.handNo} 局</span>
          <span className="hidden md:inline text-emerald-200">{room.rules.minFan}番起糊 · {room.rules.maxFan}番封頂</span>
        </div>

        {/* 有限角度 3D 視點切換與重置控制 */}
        <div className="flex items-center gap-1.5">
          <span className="hidden lg:inline text-[11px] text-emerald-200/80 mr-1">
            🎥 拖曳枱面可微調視角（限 ±28°）
          </span>
          <button
            onClick={() => setCam(clampCam({ pitch: 20, yaw: 0, zoom: 1 }))}
            className={`px-2 py-0.5 rounded text-[11px] border ${Math.abs(cam.pitch - 20) < 4 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            俯視
          </button>
          <button
            onClick={() => setCam(CAM_DEFAULT)}
            className={`px-2 py-0.5 rounded text-[11px] border ${Math.abs(cam.pitch - 35) < 4 && Math.abs(cam.yaw) < 3 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            標準 3D
          </button>
          <button
            onClick={() => setCam(clampCam({ pitch: 49, yaw: 0, zoom: 1.04 }))}
            className={`px-2 py-0.5 rounded text-[11px] border ${cam.pitch > 44 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            低視角
          </button>
          {(Math.abs(cam.yaw) >= 2 || Math.abs(cam.zoom - 1) > 0.03) && (
            <button
              onClick={() => setCam(CAM_DEFAULT)}
              className="px-2 py-0.5 rounded text-[11px] bg-emerald-700 hover:bg-emerald-600 font-bold"
            >
              置中
            </button>
          )}
          <button onClick={onLeave} className="ml-2 text-red-300 hover:underline">離開</button>
        </div>
      </div>

      {/* 主 3D 麻雀枱區域 + 三家懸浮名牌 */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 對家名牌（上） */}
        <div className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-10">
          <SeatTag p={rel(2)} player={playerAt(rel(2).seat)} g={g} active={isActiveSeat(rel(2).seat)} compact />
        </div>
        {/* 上家名牌（左） */}
        <div className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(3)} player={playerAt(rel(3).seat)} g={g} active={isActiveSeat(rel(3).seat)} compact />
        </div>
        {/* 下家名牌（右） */}
        <div className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(1)} player={playerAt(rel(1).seat)} g={g} active={isActiveSeat(rel(1).seat)} compact />
        </div>

        <Board3D g={g} room={room} seat={seat} secs={secs} cam={cam} onCamChange={setCam} />
      </div>

      {/* 前景：自己手牌與上/碰/槓/糊操作區 */}
      <div className="px-2 pb-2.5 pt-1 bg-gradient-to-t from-black/75 via-black/45 to-transparent shrink-0 z-20">
        <div className="flex items-center gap-2 mb-1 min-h-[34px] flex-wrap">
          <SeatTag p={me} player={playerAt(seat)} g={g} active={myTurn || my.canRoll} />
          <div className="flex-1" />

          {/* 上/碰/槓/糊 操作按鈕 */}
          {claim && (
            <div className="flex items-center gap-2 bg-black/80 rounded-xl px-2.5 py-1 border border-yellow-400/50 shadow-xl animate-pop">
              <span className="text-xs">對 <b>{tileName(claim.tile)}</b>：</span>
              <Tile t={claim.tile} size="sm" />
              {claim.actions.includes('hu') && <Btn color="bg-red-600" onClick={() => act({ type: 'respond', action: 'hu' })}>食糊</Btn>}
              {claim.actions.includes('kong') && <Btn color="bg-purple-600" onClick={() => act({ type: 'respond', action: 'kong' })}>槓</Btn>}
              {claim.actions.includes('pong') && <Btn color="bg-blue-600" onClick={() => act({ type: 'respond', action: 'pong' })}>碰</Btn>}
              {claim.actions.includes('chow') && claim.chows.map((ch) => (
                <Btn key={ch.join()} color="bg-emerald-600" onClick={() => act({ type: 'respond', action: 'chow', tiles: ch })}>
                  上 <span className="inline-flex ml-1 gap-0.5 align-middle">{[...ch, claim.tile].sort().map((t, i) => <Tile key={i} t={t} size="xs" />)}</span>
                </Btn>
              ))}
              <Btn color="bg-slate-600" onClick={() => act({ type: 'respond', action: 'pass' })}>過</Btn>
              {secs != null && <span className={`text-sm font-bold w-8 text-center ${secs <= 5 ? 'text-red-400' : ''}`}>{secs}</span>}
            </div>
          )}

          {myTurn && self && (self.zimo || self.kongs.length > 0) && (
            <div className="flex items-center gap-2 bg-black/80 rounded-xl px-2.5 py-1 border border-yellow-400/50 shadow-xl animate-pop">
              {self.zimo && <Btn color="bg-red-600" onClick={() => act({ type: 'zimo' })}>自摸</Btn>}
              {self.kongs.map((k) => (
                <Btn key={k.tile} color="bg-purple-600" onClick={() => act({ type: 'kong', tile: k.tile })}>
                  {k.kind === 'concealed' ? '暗槓' : '加槓'} {tileName(k.tile)}
                </Btn>
              ))}
            </div>
          )}
          {myTurn && !claim && <span className="text-yellow-300 text-sm font-bold animate-pulse">輪到你出牌{secs != null ? `（${secs}s）` : ''}</span>}
        </div>

        {/* 立體傾斜手牌架 */}
        <div
          style={{ perspective: '700px' }}
          className={`flex items-end justify-center gap-[3px] sm:gap-1.5 rounded-xl py-1.5 px-2 min-h-[56px] sm:min-h-[76px] ${
            myTurn ? 'bg-yellow-400/10 ring-1 ring-yellow-400/60 shadow-[0_0_20px_rgba(250,204,21,0.18)]' : ''
          }`}
        >
          {isDicePhase ? (
            <span className="text-xs sm:text-sm text-emerald-200/85 self-center">
              四疊立體牌山已砌好（共 {g.wallCount} 隻），等待打色子開牌…
            </span>
          ) : (
            <>
              {handTiles.h.map((t, i) => (
                <Tile
                  key={`${t}-${i}`}
                  t={t}
                  size="lg"
                  raised={selected === `h${i}`}
                  onClick={myTurn ? () => clickTile(t, `h${i}`) : undefined}
                />
              ))}
              {handTiles.drawn && (
                <Tile
                  t={handTiles.drawn}
                  size="lg"
                  className="ml-2.5 sm:ml-4 animate-pop"
                  raised={selected === 'd'}
                  highlight
                  onClick={myTurn ? () => clickTile(handTiles.drawn, 'd') : undefined}
                />
              )}
            </>
          )}
        </div>
        {err && <div className="text-center text-red-300 text-xs mt-1">{err}</div>}
      </div>

      {/* 打色子定莊 / 開牌互動視窗 */}
      {isDicePhase && (
        <DiceCeremonyOverlay g={g} my={my} playerAt={playerAt} secs={secs} onRoll={() => act({ type: 'roll' })} />
      )}

      {/* 開牌色子結果動畫提示 */}
      {diceToast && !isDicePhase && (
        <WallDiceToast wallDice={diceToast} dealer={g.dealer} playerAt={playerAt} />
      )}

      {banner && (
        <div key={banner.id} className="pointer-events-none absolute inset-0 flex items-center justify-center z-30">
          <div className="animate-banner text-center">
            <div className="text-6xl sm:text-8xl font-black text-yellow-300 drop-shadow-[0_4px_8px_rgba(0,0,0,.8)]">{banner.text}</div>
            <div className="text-lg font-bold drop-shadow">{banner.name}</div>
          </div>
        </div>
      )}

      {(g.phase === 'end' || room.status === 'ended') && (
        <ResultModal state={state} secs={secs} onReady={() => act({ type: 'ready' })} onLobby={() => emit('back_to_lobby')} />
      )}
    </div>
  );
}

function Btn({ color, onClick, children }) {
  return (
    <button onClick={onClick} className={`${color} px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg font-black text-sm sm:text-base shadow-lg hover:brightness-110 active:scale-95 whitespace-nowrap`}>
      {children}
    </button>
  );
}
