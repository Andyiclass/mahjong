import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { sfx } from '../sound.js';
import Tile, { WIND, tileName } from './Tile.jsx';
import ResultModal from './ResultModal.jsx';

const EVENT_LABEL = { pong: '碰', kong: '槓', chow: '上', hu: '食糊', zimo: '自摸', flower: '補花' };

function Melds({ melds, size = 'sm' }) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {melds.map((m, i) => (
        <div key={i} className="flex bg-black/20 rounded p-0.5">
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
  return (
    <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1.5 px-2 py-1 rounded-lg bg-black/40 ${active ? 'animate-glow' : ''}`}>
      <span className={`w-6 h-6 text-sm rounded-full flex items-center justify-center font-black ${p.seat === g.dealer ? 'bg-red-600' : 'bg-emerald-800'}`}>
        {WIND[p.seatWind]}
      </span>
      <div className={`text-xs leading-tight ${vertical ? 'text-center' : ''}`}>
        <div className="font-bold truncate max-w-[90px]">
          {player?.isBot ? '🤖' : ''}{player?.name}{!player?.connected && !player?.isBot && <span className="text-red-300"> (離線)</span>}
        </div>
        <div className="text-yellow-300">{p.score >= 0 ? '+' : ''}{p.score}{p.seat === g.dealer && <span className="ml-1 text-red-300">莊</span>}</div>
      </div>
    </div>
  );
}

function Opponent({ p, player, g, pos }) {
  const active = (g.phase === 'discard' || g.phase === 'claim') && g.turn === p.seat;
  const backs = Array.from({ length: p.handCount });
  const vertical = pos !== 'top';
  return (
    <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-2`}>
      <SeatTag p={p} player={player} g={g} active={active && g.phase === 'discard'} vertical={vertical} />
      <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-1`}>
        <div className={`flex ${vertical ? 'flex-col -space-y-3' : 'flex-row -space-x-1'}`}>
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
  const playerAt = (s) => room.players.find((p) => p.seat === s);
  const rel = (k) => g.players[(seat + k) % 4];
  const [selected, setSelected] = useState(null);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [banner, setBanner] = useState(null);
  const deadlineRef = useRef(null);
  const lastEventId = useRef(null);

  useEffect(() => { deadlineRef.current = state.timeLeft != null ? Date.now() + state.timeLeft : null; }, [state]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  // 音效與動畫
  useEffect(() => {
    const e = g.lastEvent;
    if (!e || e.id === lastEventId.current) return;
    const first = lastEventId.current === null;
    lastEventId.current = e.id;
    if (first) return;
    if (e.type === 'discard') sfx.discard();
    else if (e.type === 'kong') sfx.kong();
    else if (e.type === 'pong' || e.type === 'chow' || e.type === 'flower') sfx.claim();
    else if (e.type === 'hu' || e.type === 'zimo') sfx.win();
    else if (e.type === 'draw') sfx.draw();
    if (EVENT_LABEL[e.type] && e.type !== 'flower') {
      setBanner({ text: EVENT_LABEL[e.type], name: playerAt(e.seat)?.name, id: e.id });
      setTimeout(() => setBanner((b) => (b && b.id === e.id ? null : b)), 1400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.lastEvent]);

  const myTurn = g.phase === 'discard' && g.turn === seat;
  const prevTurn = useRef(false);
  useEffect(() => { if ((myTurn || my.claim) && !prevTurn.current) sfx.turn(); prevTurn.current = !!(myTurn || my.claim); }, [myTurn, my.claim]);
  useEffect(() => setSelected(null), [g.turn, g.phase, me.handCount]);

  const act = async (a) => {
    const res = await emit('action', a);
    setErr(res.ok ? '' : res.error);
  };
  const clickTile = (t, key) => {
    if (!myTurn) return;
    // 手機：先點選再點一次出牌；桌機：單擊即出（雙擊確認亦可）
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

  return (
    <div className="felt h-full w-full overflow-hidden flex flex-col relative select-none">
      {/* 頂部資訊列 */}
      <div className="flex items-center justify-between px-2 py-1 text-xs bg-black/30">
        <div className="flex gap-3 items-center">
          <span className="font-bold text-yellow-300">房間 {room.id}</span>
          <span>{WIND[g.roundWind]}圈 · 第 {g.handNo} 局</span>
          <span>{room.rules.minFan}番起糊 · {room.rules.maxFan}番封頂</span>
        </div>
        <button onClick={onLeave} className="text-red-300 hover:underline">離開</button>
      </div>

      {/* 對家 */}
      <div className="flex justify-center pt-1"><Opponent p={rel(2)} player={playerAt(rel(2).seat)} g={g} pos="top" /></div>

      {/* 中段 */}
      <div className="flex-1 min-h-0 flex items-stretch px-1 gap-1">
        <div className="flex items-center"><Opponent p={rel(3)} player={playerAt(rel(3).seat)} g={g} pos="left" /></div>

        <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] grid-rows-[1fr_auto_1fr] gap-1 p-1">
          <div />
          <div className="max-w-[260px] min-h-[30px]"><River tiles={rel(2).discards} last={lastDiscardSeat === rel(2).seat} /></div>
          <div />
          <div className="flex justify-end items-center"><div className="max-w-[160px]"><River tiles={rel(3).discards} last={lastDiscardSeat === rel(3).seat} /></div></div>
          <div className="wood rounded-xl px-4 py-2 flex flex-col items-center justify-center text-center shadow-inner min-w-[110px]">
            <div className="text-2xl font-black text-yellow-300">{WIND[g.roundWind]}</div>
            <div className="text-[11px] text-amber-100">風圈</div>
            <div className="mt-1 text-sm">餘 <span className="font-bold text-lg">{g.wallCount}</span> 張</div>
            {secs != null && g.phase !== 'end' && <div className={`text-sm font-bold ${secs <= 5 ? 'text-red-400' : 'text-white'}`}>⏱ {secs}s</div>}
          </div>
          <div className="flex items-center"><div className="max-w-[160px]"><River tiles={rel(1).discards} last={lastDiscardSeat === rel(1).seat} /></div></div>
          <div />
          <div className="max-w-[260px] min-h-[30px]"><River tiles={me.discards} last={lastDiscardSeat === seat} /></div>
          <div />
        </div>

        <div className="flex items-center"><Opponent p={rel(1)} player={playerAt(rel(1).seat)} g={g} pos="right" /></div>
      </div>

      {/* 自己區域 */}
      <div className="px-2 pb-2 pt-1 bg-black/20">
        <div className="flex items-center gap-2 mb-1 min-h-[34px] flex-wrap">
          <SeatTag p={me} player={playerAt(seat)} g={g} active={myTurn} />
          <Melds melds={me.melds} size="sm" />
          <Flowers flowers={me.flowers} />
          <div className="flex-1" />
          {/* 操作按鈕 */}
          {claim && (
            <div className="flex items-center gap-2 bg-black/60 rounded-xl px-2 py-1 animate-pop">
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
            <div className="flex items-center gap-2 bg-black/60 rounded-xl px-2 py-1 animate-pop">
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

        <div className={`flex items-end justify-center gap-[2px] sm:gap-1 rounded-xl py-1 ${myTurn ? 'bg-yellow-400/10 ring-1 ring-yellow-400/60' : ''}`}>
          {handTiles.h.map((t, i) => (
            <Tile key={`${t}-${i}`} t={t} size="lg" raised={selected === `h${i}`} onClick={myTurn ? () => clickTile(t, `h${i}`) : undefined} />
          ))}
          {handTiles.drawn && (
            <Tile t={handTiles.drawn} size="lg" className="ml-2 sm:ml-4 animate-pop" raised={selected === 'd'} highlight onClick={myTurn ? () => clickTile(handTiles.drawn, 'd') : undefined} />
          )}
        </div>
        {err && <div className="text-center text-red-300 text-xs mt-1">{err}</div>}
      </div>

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
