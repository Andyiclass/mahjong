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
    <div className={`flex items-center gap-1 sm:gap-1.5 ${compact ? 'px-1.5 py-0.5' : 'px-2 py-0.5 sm:px-2.5 sm:py-1'} rounded-lg bg-black/60 backdrop-blur-sm border border-white/15 shadow-lg ${active ? 'animate-glow' : ''}`}>
      <span className={`w-5 h-5 sm:w-6 sm:h-6 text-[11px] sm:text-sm rounded-full flex items-center justify-center font-black shrink-0 ${isDealer ? 'bg-red-600 text-yellow-200 ring-1 ring-yellow-300' : 'bg-emerald-800'}`}>
        {g.dealerDecided ? WIND[p.seatWind] : '?'}
      </span>
      <div className="text-[11px] sm:text-xs leading-tight min-w-0">
        <div className="font-bold truncate max-w-[78px] sm:max-w-[125px]">
          {player?.isBot ? '🤖' : ''}{player?.name}
          {p.riichi && <span className="ml-1 text-[10px] bg-orange-500 text-slate-950 px-1 rounded font-black">立直</span>}
        </div>
        <div className="text-yellow-300 text-[10px] sm:text-[11px] truncate">
          {g.variant === 'riichi' ? `${p.score}點` : `${p.score >= 0 ? '+' : ''}${p.score}`}
          {isDealer && (
            <span className="ml-1 text-red-300 font-bold">
              莊{g.dealerStreak > 0 ? `·連${g.dealerStreak}` : ''}
            </span>
          )}
          {offlineSecs != null && (
            <span className="ml-1 text-amber-300 font-normal">
              (AI {offlineSecs}s)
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

  const [selected, setSelected] = useState(null); // { key, tile }
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [charlestonSel, setCharlestonSel] = useState([]);
  const [showUsCard, setShowUsCard] = useState(false);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [banner, setBanner] = useState(null);
  const [diceToast, setDiceToast] = useState(null);
  const [cam, setCam] = useState(CAM_DEFAULT);
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1024));
  const deadlineRef = useRef(null);
  const lastEventId = useRef(null);

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
    else if (e.type === 'riichi' || e.type === 'kong') sfx.kong();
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

  // 手牌：剛摸的牌獨立分離並標示「新摸」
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

  const doDiscard = (t) => {
    act({ type: 'discard', tile: t, riichi: riichiArmed });
    setSelected(null);
    setRiichiArmed(false);
  };

  const clickTile = (t, key) => {
    if (!myTurn) return;
    if (self?.lockedDiscard && t !== self.lockedDiscard) return;
    if (riichiArmed && !riichiSet.has(t)) return;
    // 桌機滑鼠單擊直出；觸控螢幕點第一下升起並顯示大型確認鍵，點第二下即打出
    const hasHover = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (selected?.key === key || hasHover) {
      doDiscard(t);
    } else {
      setSelected({ key, tile: t });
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

  // 多裝置響應式手牌排版：
  // 1) 窄直屏手機 (< 540px)：自動分為上下兩列大尺寸高清手牌，新摸牌固定於右下角並帶「新摸」金章，單手大拇指極易看清與點擊！
  // 2) 手機橫屏 / 平板 / 電腦 (>= 540px)：單列流體自適應寬度 (flex-1 aspect-[5/7])，配合安全邊距絕不超出螢幕或裁切新摸牌！
  const isNarrowPortrait = vw < 540;
  const is16Tile = (me.hand?.length || 13) >= 15;
  const fluidSize = is16Tile ? 'hand16' : 'hand';

  const renderPlayTile = (t, key, isDrawn = false) => {
    const lockedOut = (self?.lockedDiscard && !isDrawn) || (riichiArmed && !riichiSet.has(t));
    const isSel = selected?.key === key;
    return (
      <div
        key={key}
        className={
          isNarrowPortrait
            ? `relative flex flex-col items-center ${isDrawn ? 'ml-2.5 pl-2 border-l-2 border-yellow-400/70' : ''}`
            : `relative flex-1 min-w-0 flex flex-col items-center ${is16Tile ? 'max-w-[34px] sm:max-w-[42px] lg:max-w-[49px]' : 'max-w-[42px] sm:max-w-[51px] lg:max-w-[58px]'} ${isDrawn ? 'ml-1.5 sm:ml-3.5' : ''}`
        }
      >
        {isDrawn && (
          <span className="mb-0.5 px-1.5 py-[0.5px] rounded-full bg-yellow-400 text-slate-950 text-[9px] sm:text-[10px] font-black leading-tight shadow whitespace-nowrap">
            新摸
          </span>
        )}
        <Tile
          t={t}
          size={isNarrowPortrait ? 'md' : fluidSize}
          className={isNarrowPortrait ? '' : 'w-full !max-w-none'}
          raised={isSel}
          highlight={(isDrawn && !riichiArmed) || (riichiArmed && riichiSet.has(t))}
          dim={myTurn && lockedOut}
          onClick={myTurn && !lockedOut ? () => clickTile(t, key) : undefined}
        />
      </div>
    );
  };

  const splitIdx = Math.ceil(handTiles.h.length / 2);

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col relative select-none">
      {/* 頂部資訊與 3D 視角控制列（含劉海安全邊距） */}
      <div className="safe-top-pad flex items-center justify-between py-1 text-[11px] sm:text-xs bg-black/55 border-b border-white/10 z-20 shrink-0 gap-1">
        <div className="flex gap-1.5 sm:gap-2.5 items-center flex-wrap min-w-0">
          <span className="font-bold text-yellow-300">房 {room.id}</span>
          <span className="bg-white/10 px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-bold">{vInfo.short}</span>
          <span>
            {WIND[g.roundWind]}圈·{g.handNo}局
            {g.dealerStreak > 0 && `·${variant === 'riichi' ? `${g.dealerStreak}本場` : `連${g.dealerStreak}`}`}
          </span>
          {variant === 'hk' && (
            <span className="hidden md:inline text-emerald-200">
              {room.rules.minFan}番起·{room.rules.maxFan}番頂{room.rules.hkNewStyle ? '·新章' : ''}
            </span>
          )}
          {variant === 'riichi' && g.doraIndicators?.length > 0 && (
            <span className="inline-flex items-center gap-1 bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 rounded">
              <span className="text-amber-200 font-bold">寶牌:</span>
              {g.doraIndicators.map((ind, i) => (
                <span key={i} className="text-yellow-300 font-black">{tileName(doraFromIndicator(ind))}</span>
              ))}
              {g.riichiPool > 0 && <span className="ml-1 text-orange-300">·供託{g.riichiPool * 1000}</span>}
            </span>
          )}
          {variant === 'us' && (
            <button
              onClick={() => setShowUsCard((v) => !v)}
              className="px-2 py-0.5 rounded bg-purple-600/85 hover:bg-purple-500 font-bold text-[10px] sm:text-[11px]"
            >
              📜 牌型卡
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="hidden xl:inline text-[11px] text-emerald-200/80 mr-1">
            🎥 拖曳枱面調整視角（限 ±28°）
          </span>
          <button
            onClick={() => setCam(clampCam({ pitch: 20, yaw: 0, zoom: 1 }))}
            className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] border ${Math.abs(cam.pitch - 20) < 4 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            俯視
          </button>
          <button
            onClick={() => setCam(CAM_DEFAULT)}
            className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] border ${Math.abs(cam.pitch - 35) < 4 && Math.abs(cam.yaw) < 3 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            3D
          </button>
          <button
            onClick={() => setCam(clampCam({ pitch: 49, yaw: 0, zoom: 1.04 }))}
            className={`hidden sm:inline-block px-2 py-0.5 rounded text-[11px] border ${cam.pitch > 44 ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/25 hover:bg-white/10'}`}
          >
            低視角
          </button>
          {(Math.abs(cam.yaw) >= 2 || Math.abs(cam.zoom - 1) > 0.03) && (
            <button
              onClick={() => setCam(CAM_DEFAULT)}
              className="px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] bg-emerald-700 hover:bg-emerald-600 font-bold"
            >
              置中
            </button>
          )}
          <button onClick={onLeave} className="ml-1 sm:ml-2 text-red-300 hover:underline">離開</button>
        </div>
      </div>

      {/* 主 3D 麻雀枱區域 + 三家懸浮名牌 */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-10">
          <SeatTag p={rel(2)} player={playerAt(rel(2).seat)} g={g} active={isActiveSeat(rel(2).seat)} now={now} compact />
        </div>
        <div className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(3)} player={playerAt(rel(3).seat)} g={g} active={isActiveSeat(rel(3).seat)} now={now} compact />
        </div>
        <div className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 z-10">
          <SeatTag p={rel(1)} player={playerAt(rel(1).seat)} g={g} active={isActiveSeat(rel(1).seat)} now={now} compact />
        </div>

        <Board3D g={g} room={room} seat={seat} secs={secs} cam={cam} onCamChange={setCam} />
      </div>

      {/* 前景：自己手牌與上/碰/槓/立直/換百搭/糊操作區（含手機左右劉海與底部手勢條安全邊距） */}
      <div className="safe-hand-pad pt-1 bg-gradient-to-t from-black/85 via-black/55 to-transparent shrink-0 z-20">
        <div className="flex items-center gap-1.5 sm:gap-2 mb-1 min-h-[30px] flex-wrap">
          <SeatTag p={me} player={playerAt(seat)} g={g} active={myTurn || my.canRoll || my.canCharleston} now={now} compact={isNarrowPortrait} />

          {variant === 'riichi' && my.furiten && (
            <span className="px-2 py-0.5 rounded-md bg-red-600/90 text-white text-[11px] font-black shadow">
              振聽（僅限自摸）
            </span>
          )}
          {variant === 'riichi' && !my.furiten && my.waits?.length > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-700/80 text-emerald-100 text-[11px] font-bold">
              聽：{my.waits.map(tileName).join('、')}
            </span>
          )}

          <div className="flex-1" />

          {/* 手機觸控選牌後的一鍵「打出」大按鈕（亦支援直接再點一次該牌打出） */}
          {myTurn && selected && !claim && (
            <button
              onClick={() => doDiscard(selected.tile)}
              className="px-3.5 py-1.5 rounded-xl bg-yellow-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg animate-pop"
            >
              打出「{tileName(selected.tile)}」
            </button>
          )}

          {/* 美國麻將 Charleston 換三張操作列 */}
          {isCharleston && (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-purple-950/90 rounded-xl px-2.5 py-1 border border-purple-400/60 shadow-xl animate-pop flex-wrap">
              {my.canCharleston ? (
                <>
                  <span className="text-[11px] sm:text-xs font-bold text-purple-100">
                    換三張（{charlestonSel.length}/3）
                  </span>
                  <button onClick={autoPickCharleston} className="px-2 py-1 rounded bg-purple-700 hover:bg-purple-600 text-xs font-bold">
                    推薦
                  </button>
                  <Btn color="bg-yellow-400 text-slate-950" onClick={submitCharleston}>
                    {charlestonSel.length === 3 ? `確認換牌 ${secs != null ? `(${secs}s)` : ''}` : '選 3 張'}
                  </Btn>
                </>
              ) : (
                <span className="text-xs text-purple-200 font-bold">✓ 已提交，等待其他玩家…</span>
              )}
            </div>
          )}

          {/* 上/碰/槓/糊 操作按鈕 */}
          {claim && (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-black/85 rounded-xl px-2 py-1 border border-yellow-400/50 shadow-xl animate-pop flex-wrap">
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
              {secs != null && <span className={`text-xs sm:text-sm font-bold w-7 text-center ${secs <= 5 ? 'text-red-400' : ''}`}>{secs}</span>}
            </div>
          )}

          {/* 自摸 / 立直 / 暗槓加槓 / 美麻換百搭 */}
          {myTurn && self && (self.zimo || self.kongs.length > 0 || self.riichiTiles?.length > 0 || self.jokerSwaps?.length > 0) && (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-black/85 rounded-xl px-2 py-1 border border-yellow-400/50 shadow-xl animate-pop flex-wrap">
              {self.zimo && <Btn color="bg-red-600" onClick={() => act({ type: 'zimo' })}>自摸</Btn>}
              {self.riichiTiles?.length > 0 && (
                <Btn
                  color={riichiArmed ? 'bg-yellow-400 text-slate-950 ring-2 ring-orange-400' : 'bg-orange-600'}
                  onClick={() => setRiichiArmed((v) => !v)}
                >
                  {riichiArmed ? '取消立直' : '立直'}
                </Btn>
              )}
              {self.jokerSwaps?.map((sw, idx) => (
                <Btn
                  key={idx}
                  color="bg-amber-600"
                  onClick={() => act({ type: 'swap_joker', targetSeat: sw.targetSeat, meldIdx: sw.meldIdx })}
                >
                  🃏 換百搭({tileName(sw.tile)})
                </Btn>
              ))}
              {self.kongs.map((k) => (
                <Btn key={k.tile} color="bg-purple-600" onClick={() => act({ type: 'kong', tile: k.tile })}>
                  {k.kind === 'concealed' ? '暗槓' : '加槓'} {tileName(k.tile)}
                </Btn>
              ))}
            </div>
          )}
          {myTurn && !claim && !selected && (
            <span className="text-yellow-300 text-xs sm:text-sm font-bold animate-pulse">
              {riichiArmed ? '點選發光牌立直！' : `輪到你出牌${secs != null ? `（${secs}s）` : ''}`}
            </span>
          )}
        </div>

        {/* 響應式手牌架：永不溢出裁切，新摸牌清晰標示「新摸」 */}
        <div
          className={`w-full max-w-5xl mx-auto rounded-xl py-1 px-1.5 sm:px-2.5 ${
            myTurn || my.canCharleston ? 'bg-yellow-400/10 ring-1 ring-yellow-400/65 shadow-[0_0_20px_rgba(250,204,21,0.18)]' : ''
          }`}
        >
          {isDicePhase ? (
            <div className="min-h-[48px] sm:min-h-[64px] flex items-center justify-center text-xs sm:text-sm text-emerald-200/85">
              四疊立體牌山已砌好（共 {g.rawWallCount || g.wallCount} 隻），等待打色子開牌…
            </div>
          ) : isCharleston ? (
            <div className="flex flex-wrap items-end justify-center gap-1 py-0.5">
              {handTiles.all.map((t, i) => (
                <Tile
                  key={`ch-${t}-${i}`}
                  t={t}
                  size={isNarrowPortrait ? 'md' : fluidSize}
                  raised={charlestonSel.includes(i)}
                  dim={isJoker(t) || !my.canCharleston}
                  onClick={my.canCharleston && !isJoker(t) ? () => toggleCharlestonIdx(i, t) : undefined}
                />
              ))}
            </div>
          ) : isNarrowPortrait ? (
            /* 手機直向：自動雙列大牌面排版，新摸牌獨立置於第二列最右方 */
            <div className="flex flex-col items-center gap-1.5 pt-0.5">
              <div className="flex items-end justify-center gap-1">
                {handTiles.h.slice(0, splitIdx).map((t, i) => renderPlayTile(t, `h${i}`, false))}
              </div>
              <div className="flex items-end justify-center gap-1">
                {handTiles.h.slice(splitIdx).map((t, i) => renderPlayTile(t, `h${splitIdx + i}`, false))}
                {handTiles.drawn && renderPlayTile(handTiles.drawn, 'd', true)}
              </div>
            </div>
          ) : (
            /* 手機橫向 / 平板 / 電腦：單列流體自適應，確保 14 或 17 張牌連同新摸牌 100% 完整顯示於螢幕內 */
            <div className="w-full flex items-end justify-center gap-[2px] sm:gap-1.5">
              {handTiles.h.map((t, i) => renderPlayTile(t, `h${i}`, false))}
              {handTiles.drawn && renderPlayTile(handTiles.drawn, 'd', true)}
            </div>
          )}
        </div>
        {err && <div className="text-center text-red-300 text-xs mt-1">{err}</div>}
      </div>

      {showUsCard && (
        <div className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-3" onClick={() => setShowUsCard(false)}>
          <div className="bg-slate-900 border border-purple-400/60 rounded-2xl p-4 max-w-lg w-full max-h-[90dvh] overflow-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-lg font-black text-yellow-300">🇺🇸 美國麻將 (NMJL) 牌型計分卡</h3>
              <button onClick={() => setShowUsCard(false)} className="text-sm text-white/70 hover:text-white">關閉 ✕</button>
            </div>
            <p className="text-xs text-purple-200 mb-3">
              規則要點：無順子（不可上牌）· 花牌留在手牌湊對/刻/槓 · Joker 百搭可替代任何 3 張以上刻/槓，但<b>不可</b>替代對子！門前清 +10 分、海底 +10 分、無百搭清胡 +15 分。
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
    <button onClick={onClick} className={`${color} px-2.5 py-1 sm:px-4 sm:py-2 rounded-lg font-black text-xs sm:text-base shadow-lg hover:brightness-110 active:scale-95 whitespace-nowrap`}>
      {children}
    </button>
  );
}
