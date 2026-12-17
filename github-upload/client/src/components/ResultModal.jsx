import Tile, { WIND } from './Tile.jsx';

export default function ResultModal({ state, secs, onReady, onLobby }) {
  const { game: g, room, you } = state;
  const r = g.result;
  const name = (s) => room.players.find((p) => p.seat === s)?.name || `座位${s}`;
  const isHost = room.hostId === you.id;
  const ended = room.status === 'ended';
  const imReady = room.ready.includes(you.seat);
  const scores = r?.scores || room.finalScores || g.players.map((p) => p.score);

  return (
    <div className="absolute inset-0 z-40 bg-black/70 flex items-center justify-center p-2 overflow-auto">
      <div className="bg-emerald-950 border border-yellow-500/50 rounded-2xl p-4 w-full max-w-2xl max-h-full overflow-auto shadow-2xl">
        {ended ? (
          <h2 className="text-2xl font-black text-center text-yellow-300 mb-3">🏆 牌局結束</h2>
        ) : r?.type === 'win' ? (
          <h2 className="text-2xl font-black text-center text-yellow-300 mb-1">
            {name(r.winner)} {r.selfDraw ? '自摸' : '食糊'}！{!r.selfDraw && <span className="text-base text-red-300">（{name(r.from)} 出銃{r.robKong ? '・搶槓' : ''}）</span>}
          </h2>
        ) : (
          <h2 className="text-2xl font-black text-center text-slate-300 mb-1">流局</h2>
        )}

        {!ended && r?.type === 'win' && (
          <>
            <div className="flex flex-wrap justify-center gap-1 my-3">
              {r.hands[r.winner].melds.map((m, i) => (
                <div key={i} className="flex bg-black/30 p-0.5 rounded mr-1">{m.tiles.map((t, k) => <Tile key={k} t={t} size="sm" />)}</div>
              ))}
              <div className="flex gap-0.5">
                {r.hands[r.winner].hand.map((t, i) => <Tile key={i} t={t} size="sm" />)}
                {!r.selfDraw && <Tile t={r.tile} size="sm" highlight className="ml-1" />}
              </div>
              {r.hands[r.winner].flowers.length > 0 && <div className="flex gap-0.5 ml-2">{r.hands[r.winner].flowers.map((f) => <Tile key={f} t={f} size="xs" />)}</div>}
            </div>
            <table className="w-full max-w-sm mx-auto text-sm mb-3">
              <tbody>
                {r.items.map((it, i) => (
                  <tr key={i} className="border-b border-white/10"><td className="py-1">{it.name}</td><td className="text-right">{it.fan === '爆棚' ? '爆棚' : `${it.fan} 番`}</td></tr>
                ))}
                <tr className="font-black text-yellow-300 text-base">
                  <td className="py-1">總番數{r.limit ? '（爆棚）' : ''}</td><td className="text-right">{r.fan} 番 = {r.unit} 分</td>
                </tr>
              </tbody>
            </table>
          </>
        )}

        <div className="grid grid-cols-4 gap-2 text-center text-sm mb-3">
          {[0, 1, 2, 3].map((s) => {
            const d = r?.deltas?.[s] ?? 0;
            return (
              <div key={s} className={`rounded-lg p-2 ${s === you.seat ? 'bg-yellow-400/20' : 'bg-white/5'}`}>
                <div className="text-xs text-emerald-200">{WIND[g.players[s].seatWind]}{s === g.dealer ? '・莊' : ''}</div>
                <div className="font-bold truncate">{name(s)}</div>
                {!ended && <div className={d > 0 ? 'text-green-400' : d < 0 ? 'text-red-400' : 'text-white/50'}>{d > 0 ? '+' : ''}{d}</div>}
                <div className="text-yellow-300 font-black">{scores[s]}</div>
              </div>
            );
          })}
        </div>

        {room.history.length > 0 && (
          <details className="text-xs text-white/70 mb-3">
            <summary className="cursor-pointer">歷史紀錄（{room.history.length} 局）</summary>
            {room.history.map((h) => (
              <div key={h.handNo} className="flex justify-between border-b border-white/5 py-0.5">
                <span>第 {h.handNo} 局：{h.type === 'win' ? `${name(h.winner)} ${h.fan}番` : '流局'}</span>
                <span>{h.deltas.map((d) => (d > 0 ? `+${d}` : d)).join(' / ')}</span>
              </div>
            ))}
          </details>
        )}

        <div className="flex justify-center gap-3">
          {ended ? (
            isHost ? <button onClick={onLobby} className="px-6 py-2 rounded-lg bg-yellow-400 text-slate-900 font-bold">返回大廳再開一局</button>
              : <span className="text-sm text-emerald-200">等待房主返回大廳…</span>
          ) : (
            <button disabled={imReady} onClick={onReady} className="px-6 py-2 rounded-lg bg-yellow-400 text-slate-900 font-bold disabled:opacity-50">
              {imReady ? '已準備，等待其他玩家…' : r?.matchOver ? '查看最終結果' : '下一局'} {secs != null && `(${secs}s)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
