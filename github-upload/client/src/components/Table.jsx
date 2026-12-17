import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { sfx } from '../sound.js';
import Tile, { WIND, tileName } from './Tile.jsx';
import ResultModal from './ResultModal.jsx';
import { Die, WallBar, DiceCeremonyOverlay, WallDiceToast } from './WallAndDice.jsx';

const EVENT_LABEL = { pong: '碰', kong: '槓', chow: '上', hu: '食糊', zimo: '自摸', flower: '補花' };

function Melds({ melds, size = 'sm' }) {
  if (!melds.length) return null;
  return (
    <div className="flex gap-1 flex-wrap">
      {melds.map((m, i) => (
        <div key={i} className="flex bg-black/25 rounded p-0.5 gap-[1px]">
          {m.tiles.map((t, k) => <Tile key={k} t={t} size={size} />)}
        </div>
      ))}
    </div>
  );
}

function Flowers({ flowers }) {
  if (!flowers.length) return null;
  return <div className="flex gap-0.5">{flowers.map((f) => <Tile key={f} t={f} size="xs" />)}</div>;
}

function River({ tiles, last }) {
  return (
    <div className="flex flex-wrap gap-[2px] content-start">
      {tiles.map((t, i) => (
        <Tile key={i} t={t} size="xs" className={last && i === tiles.length - 1 ? 'ring-2 ring-yellow-400 animate-pop' : ''} />
      ))}
    </div>
  );
}

function SeatTag({ p, player, g, active, vertical }) {
  const isDealer = g.dealerDecided && p.seat === g.dealer;
  return (
    <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1.5 px-2 py-1 rounded-lg bg-black/45 border border-white/10 ${active ? 'animate-glow' : ''}`}>
      <span className={`w-6 h-6 text-xs sm:text-sm rounded-full flex items-center justify-center font-black ${isDealer ? 'bg-red-600 text-yellow-200 ring-1 ring-yellow-300' : 'bg-emerald-800'}`}>
        {g.dealerDecided ? WIND[p.seatWind] : '?'}
      </span>
      <div className={`text-xs leading-tight ${vertical ? 'text-center' : ''}`}>
        <div className="font-bold truncate max-w-[84px]">
          {player?.isBot ? '🤖' : ''}{player?.name}{!player?.connected && !player?.isBot && <span className="text-red-300"> (離線)</span>}
        </div>
        <div className="text-yellow-300">
          {p.score >= 0 ? '+' : ''}{p.score}
          {isDealer && <span className="ml-1 text-red-300 font-bold">莊</span>}
        </div>
      </div>
    </div>
  );
}

function Opponent({ p, player, g, pos }) {
  const active = (g.phase === 'discard' || g.phase === 'claim' || g.phase === 'dice_dealer' || g.phase === 'dice_wall') && g.turn === p.seat;
  const backs = Array.from({ length: p.handCount });
  const vertical = pos !== 'top';
  return (
    <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1.5`}>
      <SeatTag p={p} player={player} g={g} active={active && g.phase !== 'claim'} vertical={vertical} />
      <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1`}>
        <div className={`flex ${vertical ? 'flex-col -space-y-3.5' : 'flex-row -space-x-1.5'}`}>
          {p.hand ? p.hand.map((t, i) => <Tile key={i} t={t} size="xs" />) : backs.map((_, i) => <Tile key={i} t="back" size="xs" />)}
        </div>
        <Melds melds={p.melds} size="xs" />
        <Flowers flowers={p.flowers} />
      </div>
    </div>
  );
}

export default function Table({ state, onLeave }) {
  const { game: g, room, you } = state;
  const seat = you.seat;
  const me = g.players[seat];
  const my = g.my;
  const ws = g.wallState;
  const playerAt = (s) => room.players.find((p) => p.seat === s);
  const rel = (k) => g.players[(seat + k) % 4];
  const [selected, setSelected] = useState(null);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [banner, setBanner] = useState(null);
  const [diceToast, setDiceToast] = useState(null);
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
  const lastDiscardSeat = g.lastDiscard?.seat;
  const isDicePhase = g.phase === 'dice_dealer' || g.phase === 'dice_wall';

  return (
    <div className="felt h-full w-full overflow-hidden flex flex-col relative select-none">
      {/* 頂部資訊列 */}
      <div className="flex items-center justify-between px-2.5 py-1 text-xs bg-black/35 border-b border-white/10">
        <div className="flex gap-3 items-center flex-wrap">
          <span className="font-bold text-yellow-300">房間 {room.id}</span>
          <span>{WIND[g.roundWind]}圈 · 第 {g.handNo} 局</span>
          <span className="hidden sm:inline text-emerald-200">{room.rules.minFan}番起糊 · {room.rules.maxFan}番封頂</span>
          <span className="hidden md:inline text-[11px] text-white/70">
            <span className="inline-block w-2 h-2 rounded-sm bg-yellow-400 mr-1 align-middle" />牌頭順序摸牌
            <span className="inline-block w-2 h-2 rounded-sm bg-fuchsia-500 ml-2.5 mr-1 align-middle" />另一邊槓/花補牌
          </span>
        </div>
        <button onClick={onLeave} className="text-red-300 hover:underline">離開</button>
      </div>

      {/* 對家手牌與資訊 */}
      <div className="flex justify-center pt-1 shrink-0">
        <Opponent p={rel(2)} player={playerAt(rel(2).seat)} g={g} pos="top" />
      </div>

      {/* 中央牌桌：左右兩家 + 四疊牌牆圍成方城 + 中央牌海與風圈色盤 */}
      <div className="flex-1 min-h-0 flex items-center justify-between px-1 sm:px-2 gap-1 overflow-hidden">
        {/* 上家（左） */}
        <div className="shrink-0 flex items-center">
          <Opponent p={rel(3)} player={playerAt(rel(3).seat)} g={g} pos="left" />
        </div>

        {/* 四疊牌牆（方城）與中央牌海 */}
        <div className="flex-1 min-w-0 h-full flex flex-col items-center justify-between py-1 overflow-hidden">
          {/* 對家門前牌牆 */}
          <div className="shrink-0 py-0.5">
            <WallBar pos="top" wallSeat={rel(2).seat} wallState={ws} />
          </div>

          {/* 左右兩道牌牆 + 中央牌海 */}
          <div className="flex-1 min-h-0 w-full flex items-center justify-center gap-1 sm:gap-2 overflow-hidden">
            {/* 上家門前牌牆（左） */}
            <div className="shrink-0 px-0.5">
              <WallBar pos="left" wallSeat={rel(3).seat} wallState={ws} />
            </div>

            {/* 牌海（四家牌河 + 中央風圈色子盒） */}
            <div className="flex-1 max-w-[540px] h-full min-h-0 grid grid-cols-[1fr_auto_1fr] grid-rows-[1fr_auto_1fr] gap-1 place-items-center overflow-hidden">
              <div />
              <div className="max-w-[230px] min-h-[28px] self-end">
                <River tiles={rel(2).discards} last={lastDiscardSeat === rel(2).seat} />
              </div>
              <div />

              <div className="justify-self-end max-w-[150px]">
                <River tiles={rel(3).discards} last={lastDiscardSeat === rel(3).seat} />
              </div>

              {/* 中央風圈・剩餘牌數・色子顯示盤 */}
              <div className="wood rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 flex flex-col items-center justify-center text-center shadow-xl min-w-[104px] sm:min-w-[122px]">
                <div className="flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-black text-yellow-300 leading-none">{WIND[g.roundWind]}</span>
                  <span className="text-[11px] text-amber-100">風圈</span>
                </div>
                <div className="text-xs sm:text-sm mt-0.5">
                  餘 <span className="font-black text-base sm:text-lg text-emerald-200">{g.wallCount}</span> 張
                </div>
                {ws?.wallDice && (
                  <div className="flex items-center gap-1 mt-1" title={`開牌色子：${ws.wallDice.sum} 點`}>
                    {ws.wallDice.dice.map((v, i) => <Die key={i} value={v} size="sm" />)}
                    <span className="text-[10px] text-amber-200 font-bold ml-0.5">{ws.wallDice.sum}點</span>
                  </div>
                )}
                {secs != null && g.phase !== 'end' && (
                  <div className={`text-xs sm:text-sm font-bold mt-0.5 ${secs <= 5 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                    ⏱ {secs}s
                  </div>
                )}
              </div>

              <div className="justify-self-start max-w-[150px]">
                <River tiles={rel(1).discards} last={lastDiscardSeat === rel(1).seat} />
              </div>

              <div />
              <div className="max-w-[230px] min-h-[28px] self-start">
                <River tiles={me.discards} last={lastDiscardSeat === seat} />
              </div>
              <div />
            </div>

            {/* 下家門前牌牆（右） */}
            <div className="shrink-0 px-0.5">
              <WallBar pos="right" wallSeat={rel(1).seat} wallState={ws} />
            </div>
          </div>

          {/* 自己門前牌牆 */}
          <div className="shrink-0 py-0.5">
            <WallBar pos="bottom" wallSeat={seat} wallState={ws} />
          </div>
        </div>

        {/* 下家（右） */}
        <div className="shrink-0 flex items-center">
          <Opponent p={rel(1)} player={playerAt(rel(1).seat)} g={g} pos="right" />
        </div>
      </div>

      {/* 自己手牌與操作區 */}
      <div className="px-2 pb-2 pt-1 bg-black/25 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-2 mb-1 min-h-[34px] flex-wrap">
          <SeatTag p={me} player={playerAt(seat)} g={g} active={myTurn || my.canRoll} />
          <Melds melds={me.melds} size="sm" />
          <Flowers flowers={me.flowers} />
          <div className="flex-1" />

          {/* 上/碰/槓/糊 操作按鈕 */}
          {claim && (
            <div className="flex items-center gap-2 bg-black/70 rounded-xl px-2.5 py-1 border border-yellow-400/40 animate-pop">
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
            <div className="flex items-center gap-2 bg-black/70 rounded-xl px-2.5 py-1 border border-yellow-400/40 animate-pop">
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

        <div className={`flex items-end justify-center gap-[2px] sm:gap-1 rounded-xl py-1 min-h-[54px] sm:min-h-[68px] ${myTurn ? 'bg-yellow-400/10 ring-1 ring-yellow-400/60' : ''}`}>
          {isDicePhase ? (
            <span className="text-xs sm:text-sm text-emerald-200/80 self-center">
              四疊牌牆已砌好（共 {g.wallCount} 隻），等待打色子開牌…
            </span>
          ) : (
            <>
              {handTiles.h.map((t, i) => (
                <Tile key={`${t}-${i}`} t={t} size="lg" raised={selected === `h${i}`} onClick={myTurn ? () => clickTile(t, `h${i}`) : undefined} />
              ))}
              {handTiles.drawn && (
                <Tile t={handTiles.drawn} size="lg" className="ml-2 sm:ml-4 animate-pop" raised={selected === 'd'} highlight onClick={myTurn ? () => clickTile(handTiles.drawn, 'd') : undefined} />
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
