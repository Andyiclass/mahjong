import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { sfx } from '../sound.js';
import Tile, { WIND, tileName } from './Tile.jsx';
import ResultModal from './ResultModal.jsx';
import { DiceCeremonyOverlay, WallDiceToast } from './WallAndDice.jsx';
import Board3D, { CAM_DEFAULT, clampCam } from './Board3D.jsx';
import { VARIANT_INFO, US_SCORECARD_GUIDE } from '../../../server/src/variants.js';
import { suggestCharlestonTiles } from '../../../server/src/ai.js';
import { doraFromIndicator, isJoker } from '../../../server/src/tiles.js';

const EVENT_LABEL = {
  pong: '碰',
  kong: '槓',
  chow: '上',
  hu: '食糊',
  zimo: '自摸',
  flower: '補花',
  riichi: '立直',
  joker_swap: '換百搭',
  charleston_done: '換三張完成',
};

function SeatTag({ p, player, g, active, now, compact = false }) {
  const isDealer = g.dealerDecided && p.seat === g.dealer;
  const offlineSecs = !player?.connected && !player?.isBot && player?.reconnectDeadline
    ? Math.max(0, Math.ceil((player.reconnectDeadline - now) / 1000))
    : null;
  return (
    <div className={`flex items-center gap-1.5 ${compact ? 'px-2 py-0.5' : 'px-2.5 py-1'} rounded-lg bg-black/55 backdrop-blur-sm border border-white/15 shadow-lg ${active ? 'animate-glow' : ''}`}>
      <span className={`w-5 h-5 sm:w-6 sm:h-6 text-xs sm:text-sm rounded-full flex items-center justify-center font-black ${isDealer ? 'bg-red-600 text-yellow-200 ring-1 ring-yellow-300' : 'bg-emerald-800'}`}>
        {g.dealerDecided ? WIND[p.seatWind] : '?'}
      </span>
      <div className="text-xs leading-tight">
        <div className="font-bold truncate max-w-[105px] sm:max-w-[125px]">
          {player?.isBot ? '🤖' : ''}{player?.name}
          {p.riichi && <span className="ml-1 text-[10px] bg-orange-500 text-slate-950 px-1 rounded font-black">立直</span>}
        </div>
        <div className="text-yellow-300 text-[11px]">
          {g.variant === 'riichi' ? `${p.score}點` : `${p.score >= 0 ? '+' : ''}${p.score}`}
          {isDealer && (
            <span className="ml-1 text-red-300 font-bold">
              莊{g.dealerStreak > 0 ? `·連${g.dealerStreak}` : ''}
            </span>
          )}
          {offlineSecs != null && (
            <span className="ml-1 text-amber-300 font-normal">
              (AI代打 {offlineSecs}s)
            </span>
          )}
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
  const variant = g.variant || room.rules.variant || 'hk';
  const vInfo = VARIANT_INFO[variant] || VARIANT_INFO.hk;
  const playerAt = (s) => room.players.find((p) => p.seat === s);
  const rel = (k) => g.players[(seat + k) % 4];

  const [selected, setSelected] = useState(null);
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [charlestonSel, setCharlestonSel] = useState([]); // indices in handTiles.all
  const [showUsCard, setShowUsCard] = useState(false);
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
    else if (e.type === 'riichi') sfx.kong();
    else if (e.type === 'kong') sfx.kong();
    else if (e.type === 'pong' || e.type === 'chow' || e.type === 'flower' || e.type === 'joker_swap' || e.type === 'charleston_done') sfx.claim();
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
    const prompt = myTurn || !!my.claim || !!my.canRoll || !!my.canCharleston;
    if (prompt && !prevPrompt.current) sfx.turn();
    prevPrompt.current = prompt;
  }, [myTurn, my.claim, my.canRoll, my.canCharleston]);

  useEffect(() => {
    setSelected(null);
    setRiichiArmed(false);
  }, [g.turn, g.phase, me.handCount]);

  useEffect(() => {
    if (g.phase !== 'charleston') setCharlestonSel([]);
  }, [g.phase, g.handNo]);

  const act = async (a) => {
    const res = await emit('action', a);
    setErr(res.ok ? '' : res.error);
  };

  // 手牌：剛摸的牌放最右邊
  const handTiles = useMemo(() => {
    const all = [...(me.hand || [])];
    const h = [...all];
    let drawn = null;
    if (my.lastDraw && g.phase === 'discard') {
      const i = h.lastIndexOf(my.lastDraw);
      if (i >= 0) { h.splice(i, 1); drawn = my.lastDraw; }
    }
    return { all, h, drawn };
  }, [me.hand, my.lastDraw, g.phase]);

  const self = my.self;
  const riichiSet = useMemo(() => new Set(self?.riichiTiles || []), [self]);

  const clickTile = (t, key) => {
    if (!myTurn) return;
    if (self?.lockedDiscard && t !== self.lockedDiscard) return;
    if (riichiArmed && !riichiSet.has(t)) return;
    if (selected === key || window.matchMedia('(hover: hover)').matches) {
      act({ type: 'discard', tile: t, riichi: riichiArmed });
      setRiichiArmed(false);
    } else {
      setSelected(key);
    }
  };

  const toggleCharlestonIdx = (idx, tile) => {
    if (!my.canCharleston || isJoker(tile)) return;
    setCharlestonSel((prev) => {
      if (prev.includes(idx)) return prev.filter((x) => x !== idx);
      if (prev.length >= 3) return [...prev.slice(1), idx];
      return [...prev, idx];
    });
  };

  const autoPickCharleston = () => {
    const rec = suggestCharlestonTiles(handTiles.all);
    const used = new Set();
    const idxs = [];
    for (const rt of rec) {
      const found = handTiles.all.findIndex((t, i) => t === rt && !used.has(i));
      if (found >= 0) { used.add(found); idxs.push(found); }
    }
    setCharlestonSel(idxs);
  };

  const submitCharleston = () => {
    if (charlestonSel.length !== 3) return;
    act({ type: 'charleston', tiles: charlestonSel.map((i) => handTiles.all[i]) });
  };

  const secs = deadlineRef.current ? Math.max(0, Math.ceil((deadlineRef.current - now) / 1000)) : null;
  const claim = my.claim;
  const isDicePhase = g.phase === 'dice_dealer' || g.phase === 'dice_wall';
  const isCharleston = g.phase === 'charleston';
  const isActiveSeat = (s) => (g.phase === 'discard' || isDicePhase) && g.turn === s;
  const handTileSize = (me.hand?.length || 13) >= 15 ? 'md' : 'lg';

  return (
    <div className="h-full w-full overflow-hidden flex flex-col relative select-none">
      {/* 頂部資訊與 3D 視角控制列 */}
      <div className="flex items-center justify-between px-2.5 py-1 text-xs bg-black/50 border-b border-white/10 z-20 shrink-0">
        <div className="flex gap-2.5 items-center flex-wrap">
          <span className="font-bold text-yellow-300">房間 {room.id}</span>
          <span className="bg-white/10 px-1.5 py-0.5 rounded text-[11px] font-bold">{vInfo.short}</span>
          <span>
            {WIND[g.roundWind]}圈 · 第 {g.handNo} 局
            {g.dealerStreak > 0 && ` · ${variant === 'riichi' ? `${g.dealerStreak}本場` : `連${g.dealerStreak}`}`}
          </span>
          {variant === 'hk' && (
            <span className="hidden md:inline text-emerald-200">{room.rules.minFan}番起糊 · {room.rules.maxFan}番封頂</span>
          )}
          {variant === 'riichi' && g.doraIndicators?.length > 0 && (
            <span className="inline-flex items-center gap-1 bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 rounded">
              <span className="text-amber-200 font-bold">寶牌:</span>
              {g.doraIndicators.map((ind, i) => (
                <span key={i} className="text-yellow-300 font-black">{tileName(doraFromIndicator(ind))}</span>
              ))}
              {g.riichiPool > 0 && <span className="ml-1 text-orange-300">· 供託 {g.riichiPool * 1000}</span>}
            </span>
          )}
          {variant === 'us' && (
            <button
              onClick={() => setShowUsCard((v) => !v)}
              className="px-2 py-0.5 rounded bg-purple-600/80 hover:bg-purple-500 font-bold text-[11px]"
            >
              📜 美麻牌型卡
            </button>
          )}
        </div>

        {/* 有限角度 3D 視點切換與重置控制 */}
        <div className="flex items-center gap-1.5">
          <span className="hidden xl:inline text-[11px] text-emerald-200/80 mr-1">
            🎥 拖曳枱面調整視角（限 ±28°）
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
        <div className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 z-10">
          <SeatTag p={rel(2)} player={playerAt(rel(2).seat)} g={g} active={isActiveSeat(rel(2).seat)} now={now} compact />
        </div>
        <div className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(3)} player={playerAt(rel(3).seat)} g={g} active={isActiveSeat(rel(3).seat)} now={now} compact />
        </div>
        <div className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(1)} player={playerAt(rel(1).seat)} g={g} active={isActiveSeat(rel(1).seat)} now={now} compact />
        </div>

        <Board3D g={g} room={room} seat={seat} secs={secs} cam={cam} onCamChange={setCam} />
      </div>

      {/* 前景：自己手牌與上/碰/槓/立直/換百搭/糊操作區 */}
      <div className="px-2 pb-2.5 pt-1 bg-gradient-to-t from-black/75 via-black/45 to-transparent shrink-0 z-20">
        <div className="flex items-center gap-2 mb-1 min-h-[34px] flex-wrap">
          <SeatTag p={me} player={playerAt(seat)} g={g} active={myTurn || my.canRoll || my.canCharleston} now={now} />

          {/* 日麻振聽與聽牌提示 */}
          {variant === 'riichi' && my.furiten && (
            <span className="px-2 py-0.5 rounded-md bg-red-600/90 text-white text-xs font-black shadow">
              振聽（不可榮和，僅可自摸）
            </span>
          )}
          {variant === 'riichi' && !my.furiten && my.waits?.length > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-700/80 text-emerald-100 text-xs font-bold">
              聽牌：{my.waits.map(tileName).join('、')}
            </span>
          )}

          <div className="flex-1" />

          {/* 美國麻將 Charleston 換三張操作列 */}
          {isCharleston && (
            <div className="flex items-center gap-2 bg-purple-950/90 rounded-xl px-3 py-1.5 border border-purple-400/60 shadow-xl animate-pop">
              {my.canCharleston ? (
                <>
                  <span className="text-xs font-bold text-purple-100">
                    🇺🇸 Charleston 換三張：請點選 3 張非百搭牌傳給下家（已選 {charlestonSel.length}/3）
                  </span>
                  <button onClick={autoPickCharleston} className="px-2.5 py-1 rounded bg-purple-700 hover:bg-purple-600 text-xs font-bold">
                    智能推薦
                  </button>
                  <Btn color="bg-yellow-400 text-slate-950" onClick={submitCharleston}>
                    {charlestonSel.length === 3 ? `確認換牌 ${secs != null ? `(${secs}s)` : ''}` : '請選滿 3 張'}
                  </Btn>
                </>
              ) : (
                <span className="text-xs text-purple-200 font-bold">✓ 已提交換三張，等待其他玩家完成…</span>
              )}
            </div>
          )}

          {/* 上/碰/槓/糊 操作按鈕 */}
          {claim && (
            <div className="flex items-center gap-2 bg-black/80 rounded-xl px-2.5 py-1 border border-yellow-400/50 shadow-xl animate-pop">
              <span className="text-xs">對 <b>{tileName(claim.tile)}</b>：</span>
              <Tile t={claim.tile} size="sm" />
              {claim.actions.includes('hu') && <Btn color="bg-red-600" onClick={() => act({ type: 'respond', action: 'hu' })}>{variant === 'riichi' ? '榮和' : '食糊'}</Btn>}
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

          {/* 自摸 / 立直 / 暗槓加槓 / 美麻換百搭 */}
          {myTurn && self && (self.zimo || self.kongs.length > 0 || self.riichiTiles?.length > 0 || self.jokerSwaps?.length > 0) && (
            <div className="flex items-center gap-2 bg-black/80 rounded-xl px-2.5 py-1 border border-yellow-400/50 shadow-xl animate-pop flex-wrap">
              {self.zimo && <Btn color="bg-red-600" onClick={() => act({ type: 'zimo' })}>自摸</Btn>}
              {self.riichiTiles?.length > 0 && (
                <Btn
                  color={riichiArmed ? 'bg-yellow-400 text-slate-950 ring-2 ring-orange-400' : 'bg-orange-600'}
                  onClick={() => setRiichiArmed((v) => !v)}
                >
                  {riichiArmed ? '取消立直（請點高亮牌打出）' : '立直 (1000點)'}
                </Btn>
              )}
              {self.jokerSwaps?.map((sw, idx) => (
                <Btn
                  key={idx}
                  color="bg-amber-600"
                  onClick={() => act({ type: 'swap_joker', targetSeat: sw.targetSeat, meldIdx: sw.meldIdx })}
                >
                  🃏 用 {tileName(sw.tile)} 換取百搭
                </Btn>
              ))}
              {self.kongs.map((k) => (
                <Btn key={k.tile} color="bg-purple-600" onClick={() => act({ type: 'kong', tile: k.tile })}>
                  {k.kind === 'concealed' ? '暗槓' : '加槓'} {tileName(k.tile)}
                </Btn>
              ))}
            </div>
          )}
          {myTurn && !claim && (
            <span className="text-yellow-300 text-sm font-bold animate-pulse">
              {riichiArmed ? '請點選發光手牌宣告立直！' : `輪到你出牌${secs != null ? `（${secs}s）` : ''}`}
            </span>
          )}
        </div>

        {/* 立體傾斜手牌架 */}
        <div
          style={{ perspective: '700px' }}
          className={`flex items-end justify-center gap-[2px] sm:gap-1.5 rounded-xl py-1.5 px-2 min-h-[56px] sm:min-h-[76px] ${
            myTurn || my.canCharleston ? 'bg-yellow-400/10 ring-1 ring-yellow-400/60 shadow-[0_0_20px_rgba(250,204,21,0.18)]' : ''
          }`}
        >
          {isDicePhase ? (
            <span className="text-xs sm:text-sm text-emerald-200/85 self-center">
              四疊立體牌山已砌好（共 {g.rawWallCount || g.wallCount} 隻），等待打色子開牌…
            </span>
          ) : isCharleston ? (
            handTiles.all.map((t, i) => (
              <Tile
                key={`ch-${t}-${i}`}
                t={t}
                size={handTileSize}
                raised={charlestonSel.includes(i)}
                dim={isJoker(t) || !my.canCharleston}
                onClick={my.canCharleston && !isJoker(t) ? () => toggleCharlestonIdx(i, t) : undefined}
              />
            ))
          ) : (
            <>
              {handTiles.h.map((t, i) => {
                const lockedOut = (self?.lockedDiscard && true) || (riichiArmed && !riichiSet.has(t));
                return (
                  <Tile
                    key={`${t}-${i}`}
                    t={t}
                    size={handTileSize}
                    raised={selected === `h${i}`}
                    highlight={riichiArmed && riichiSet.has(t)}
                    dim={myTurn && lockedOut}
                    onClick={myTurn && !lockedOut ? () => clickTile(t, `h${i}`) : undefined}
                  />
                );
              })}
              {handTiles.drawn && (
                <Tile
                  t={handTiles.drawn}
                  size={handTileSize}
                  className="ml-2 sm:ml-4 animate-pop"
                  raised={selected === 'd'}
                  highlight={!riichiArmed || riichiSet.has(handTiles.drawn)}
                  dim={myTurn && riichiArmed && !riichiSet.has(handTiles.drawn)}
                  onClick={myTurn && (!riichiArmed || riichiSet.has(handTiles.drawn)) ? () => clickTile(handTiles.drawn, 'd') : undefined}
                />
              )}
            </>
          )}
        </div>
        {err && <div className="text-center text-red-300 text-xs mt-1">{err}</div>}
      </div>

      {/* 美麻牌型卡參考彈窗 */}
      {showUsCard && (
        <div className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-3" onClick={() => setShowUsCard(false)}>
          <div className="bg-slate-900 border border-purple-400/60 rounded-2xl p-4 max-w-lg w-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-lg font-black text-yellow-300">🇺🇸 美國麻將 (NMJL) 牌型計分卡</h3>
              <button onClick={() => setShowUsCard(false)} className="text-sm text-white/70 hover:text-white">關閉 ✕</button>
            </div>
            <p className="text-xs text-purple-200 mb-3">
              規則要點：無順子（不可上牌）· 花牌留在手牌湊對/刻/槓 · Joker 百搭可替代任何 3 張以上刻/槓，但<b>不可</b>替代對子！無百搭清胡另加 +15 分。
            </p>
            <div className="space-y-1.5 text-xs">
              {US_SCORECARD_GUIDE.map((row, idx) => (
                <div key={idx} className="flex justify-between gap-2 bg-white/5 rounded-lg px-2.5 py-1.5">
                  <div>
                    <div className="font-bold text-amber-200">{row.cat}</div>
                    <div className="text-white/70">{row.desc}</div>
                  </div>
                  <div className="font-black text-yellow-300 shrink-0 self-center">{row.pts} 分</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {isDicePhase && (
        <DiceCeremonyOverlay g={g} my={my} playerAt={playerAt} secs={secs} onRoll={() => act({ type: 'roll' })} />
      )}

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
        <ResultModal
          state={state}
          secs={secs}
          onReady={() => act({ type: 'ready' })}
          onLeave={onLeave}
          onLobby={() => emit('back_to_lobby')}
        />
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
