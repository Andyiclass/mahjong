import { useState } from 'react';
import { emit } from '../socket.js';
import { WIND } from './Tile.jsx';

const Opt = ({ label, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 py-2 border-b border-white/10">
    <div className="sm:w-28 text-emerald-200 text-sm shrink-0">{label}</div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

function Choice({ value, options, onChange, disabled }) {
  return options.map(([v, l]) => (
    <button key={String(v)} disabled={disabled} onClick={() => onChange(v)}
      className={`px-3 py-1 rounded-md text-sm border ${value === v ? 'bg-yellow-400 text-slate-900 border-yellow-400 font-bold' : 'border-white/30 hover:bg-white/10'} disabled:cursor-default ${disabled && value !== v ? 'opacity-40' : ''}`}>
      {l}
    </button>
  ));
}

export default function RoomLobby({ state, onLeave }) {
  const { room, you } = state;
  const isHost = room.hostId === you.id;
  const r = room.rules;
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  const link = `${location.origin}${location.pathname}?room=${room.id}`;

  const call = async (ev, payload) => {
    const res = await emit(ev, payload);
    setErr(res.ok ? '' : res.error);
  };
  const set = (k) => (v) => call('update_rules', { rules: { [k]: v } });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch {
      const ta = document.createElement('textarea'); ta.value = link; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const d = !isHost;

  return (
    <div className="felt min-h-full p-3 sm:p-6 flex justify-center">
      <div className="w-full max-w-5xl grid md:grid-cols-2 gap-4">
        <div className="bg-black/40 rounded-2xl p-4 sm:p-5 border border-emerald-700/50">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold">房間 <span className="text-yellow-300 tracking-widest text-2xl">{room.id}</span></h2>
              {room.p2pStatus && (
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                  room.p2pStatus === 'online' ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' :
                  room.p2pStatus === 'connecting' ? 'bg-amber-500/25 text-amber-200' :
                  'bg-slate-600/40 text-slate-200'
                }`}>
                  {room.p2pStatus === 'online' ? '🌐 P2P 可連線' : room.p2pStatus === 'connecting' ? '連線信令中…' : '單機模式'}
                </span>
              )}
            </div>
            <button onClick={onLeave} className="text-sm text-red-300 hover:underline">離開</button>
          </div>
          <div className="flex gap-2 mb-4">
            <input readOnly value={link} className="flex-1 min-w-0 rounded-md px-2 py-1 text-xs text-slate-800 bg-slate-100" />
            <button onClick={copy} className="px-3 py-1 rounded-md bg-yellow-400 text-slate-900 font-bold text-sm whitespace-nowrap">
              {copied ? '已複製 ✓' : '一鍵複製連結'}
            </button>
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3].map((s) => {
              const p = room.players.find((x) => x.seat === s);
              return (
                <div key={s} className="flex items-center gap-3 bg-white/5 rounded-lg px-3 py-2">
                  <span className="w-8 h-8 rounded-full bg-emerald-800 flex items-center justify-center font-bold">{WIND[s]}</span>
                  {p ? (
                    <>
                      <span className="flex-1 truncate">
                        {p.isBot ? '🤖 ' : '👤 '}{p.name}
                        {p.id === room.hostId && <span className="ml-2 text-xs bg-yellow-500 text-slate-900 px-1 rounded">房主</span>}
                        {p.id === you.id && <span className="ml-2 text-xs text-emerald-300">(你)</span>}
                        {!p.connected && <span className="ml-2 text-xs text-red-300">離線</span>}
                      </span>
                      {isHost && p.id !== you.id && (
                        <button onClick={() => call('remove_player', { targetId: p.id })} className="text-xs text-red-300 hover:underline">移除</button>
                      )}
                    </>
                  ) : (
                    <span className="flex-1 text-white/40">等待玩家加入…</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 mt-4">
            <button disabled={room.players.length >= 4} onClick={() => call('add_bot')}
              className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold disabled:opacity-40">🤖 加入電腦</button>
            {isHost && (
              <button disabled={room.players.length < 4} onClick={() => call('start_game')}
                className="flex-1 py-2 rounded-lg bg-yellow-400 text-slate-900 font-bold disabled:opacity-40 hover:bg-yellow-300">開始牌局</button>
            )}
          </div>
          {!isHost && <p className="text-center text-sm text-emerald-200 mt-3">等待房主開始…</p>}
          {err && <p className="text-red-300 text-sm mt-2 text-center">{err}</p>}
        </div>

        <div className="bg-black/40 rounded-2xl p-4 sm:p-5 border border-emerald-700/50">
          <h2 className="text-xl font-bold mb-1">規則設定 {d && <span className="text-xs font-normal text-white/50">（只有房主可修改）</span>}</h2>
          <p className="text-xs text-emerald-200 mb-2">香港麻雀（廣東牌）</p>
          <Opt label="花牌"><Choice disabled={d} value={r.flowers} onChange={set('flowers')} options={[[true, '有花（144 張）'], [false, '無花（136 張）']]} /></Opt>
          <Opt label="起糊番數"><Choice disabled={d} value={r.minFan} onChange={set('minFan')} options={[[0, '0 番雞糊'], [1, '1 番'], [3, '3 番起糊']]} /></Opt>
          <Opt label="封頂番數"><Choice disabled={d} value={r.maxFan} onChange={set('maxFan')} options={[[8, '8 番'], [10, '10 番'], [13, '13 番爆棚']]} /></Opt>
          <Opt label="計分方式"><Choice disabled={d} value={r.scoring} onChange={set('scoring')} options={[['half', '半辣上'], ['full', '全辣上'], ['custom', '自訂倍率']]} /></Opt>
          <Opt label="底分">
            <input type="number" min={1} disabled={d} value={r.base} onChange={(e) => set('base')(Number(e.target.value))}
              className="w-20 rounded px-2 py-1 text-slate-900 disabled:opacity-60" />
            {r.scoring === 'custom' && (
              <label className="text-sm flex items-center gap-1">每番 ×
                <input type="number" min={1} max={10} step={0.5} disabled={d} value={r.customMult} onChange={(e) => set('customMult')(Number(e.target.value))}
                  className="w-16 rounded px-2 py-1 text-slate-900 disabled:opacity-60" />
              </label>
            )}
          </Opt>
          <Opt label="出銃計法"><Choice disabled={d} value={r.payMode} onChange={set('payMode')} options={[['discarderPays', '出銃包賠'], ['allPay', '三家齊賠']]} /></Opt>
          <Opt label="圈數"><Choice disabled={d} value={r.rounds} onChange={set('rounds')} options={[[1, '東風戰 1 圈'], [2, '半莊 2 圈'], [4, '全莊 4 圈']]} /></Opt>
          <Opt label="思考限時"><Choice disabled={d} value={r.timeLimit} onChange={set('timeLimit')} options={[[15, '15 秒'], [30, '30 秒'], [60, '60 秒'], [0, '無限時']]} /></Opt>
          <p className="text-[11px] text-white/50 mt-3 leading-relaxed">
            自摸：三家各付 1 份。出銃包賠：出銃者獨付 3 份；三家齊賠：三家各付 1 份。
            半辣上：0-4 番逐番加倍，5 番起每番 ×1.5 / ×1.33 交替；全辣上：每番加倍。
          </p>
        </div>
      </div>
    </div>
  );
}
