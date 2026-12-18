import Tile, { WIND } from './Tile.jsx';
import { VARIANT_INFO } from '../../../server/src/variants.js';

export default function ResultModal({ state, secs, onReady, onLeave, onLobby }) {
  const { game: g, room, you } = state;
  const r = g.result;
  const variant = g.variant || room.rules.variant || 'hk';
  const uLabel = r?.unitLabel || VARIANT_INFO[variant]?.unitLabel || '番';
  const playerObj = (s) => room.players.find((p) => p.seat === s);
  const name = (s) => playerObj(s)?.name || `座位${s}`;
  const isHost = room.hostId === you.id;
  const ended = room.status === 'ended' || !!r?.matchOver;
  const imReady = room.ready.includes(you.seat);
  const scores = r?.scores || room.finalScores || g.players.map((p) => p.score);

  return (
    <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-2 overflow-auto">
      <div className="bg-emerald-950 border border-yellow-500/50 rounded-2xl p-4 w-full max-w-2xl max-h-full overflow-auto shadow-2xl">
        {room.status === 'ended' ? (
          <h2 className="text-2xl font-black text-center text-yellow-300 mb-3">🏆 全部圈數結束 · 最終結算</h2>
        ) : r?.type === 'win' ? (
          <h2 className="text-2xl font-black text-center text-yellow-300 mb-1">
            {name(r.winner)} {r.selfDraw ? '自摸' : variant === 'riichi' ? '榮和' : '食糊'}！
            {!r.selfDraw && (
              <span className="text-base text-red-300">
                （{name(r.from)} {variant === 'riichi' ? '放銃' : '出銃'}{r.robKong ? '・搶槓' : ''}）
              </span>
            )}
          </h2>
        ) : (
          <h2 className="text-2xl font-black text-center text-slate-200 mb-2">
            {variant === 'riichi' ? '荒牌流局（聽牌罰符結算）' : '流局'}
          </h2>
        )}

        {room.status !== 'ended' && r?.type === 'win' && (
          <>
            <div className="flex flex-wrap justify-center gap-1 my-3">
              {r.hands[r.winner].melds.map((m, i) => (
                <div key={i} className="flex bg-black/30 p-0.5 rounded mr-1">
                  {m.tiles.map((t, k) => <Tile key={k} t={t} size="sm" />)}
                </div>
              ))}
              <div className="flex gap-0.5 flex-wrap justify-center">
                {r.hands[r.winner].hand.map((t, i) => <Tile key={i} t={t} size="sm" />)}
                {!r.selfDraw && <Tile t={r.tile} size="sm" highlight className="ml-1" />}
              </div>
              {r.hands[r.winner].flowers.length > 0 && (
                <div className="flex gap-0.5 ml-2">
                  {r.hands[r.winner].flowers.map((f) => <Tile key={f} t={f} size="xs" />)}
                </div>
              )}
            </div>

            {/* 日麻寶牌與裏寶牌指示牌展示 */}
            {variant === 'riichi' && r.doraIndicators?.length > 0 && (
              <div className="flex justify-center items-center gap-3 text-xs mb-2">
                <span className="inline-flex items-center gap-1">
                  表寶牌指示：{r.doraIndicators.map((t, i) => <Tile key={i} t={t} size="xs" />)}
                </span>
                {r.uraIndicators?.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    裏寶牌指示：{r.uraIndicators.map((t, i) => <Tile key={i} t={t} size="xs" />)}
                  </span>
                )}
              </div>
            )}

            <table className="w-full max-w-sm mx-auto text-sm mb-3">
              <tbody>
                {r.items.map((it, i) => (
                  <tr key={i} className="border-b border-white/10">
                    <td className="py-1">{it.name}</td>
                    <td className="text-right">
                      {typeof it.fan === 'string' ? it.fan : `${it.fan} ${uLabel}`}
                    </td>
                  </tr>
                ))}
                <tr className="font-black text-yellow-300 text-base">
                  <td className="py-1">
                    總計{r.limit ? (variant === 'riichi' ? '（役滿）' : '（爆棚）') : ''}
                    {r.fu ? `（${r.fu} 符）` : ''}
                  </td>
                  <td className="text-right">
                    {r.fan} {uLabel}（贏 +{r.deltas[r.winner]}）
                  </td>
                </tr>
              </tbody>
            </table>
          </>
        )}

        <div className="grid grid-cols-4 gap-2 text-center text-sm mb-3">
          {[0, 1, 2, 3].map((s) => {
            const d = r?.deltas?.[s] ?? 0;
            const pl = playerObj(s);
            const ready = pl?.isBot || room.ready.includes(s);
            return (
              <div key={s} className={`rounded-lg p-2 ${s === you.seat ? 'bg-yellow-400/20 border border-yellow-400/40' : 'bg-white/5'}`}>
                <div className="text-xs text-emerald-200">
                  {WIND[g.players[s].seatWind]}{s === g.dealer ? '・莊' : ''}
                  {r?.tenpai && (
                    <span className={`ml-1 px-1 rounded text-[10px] ${r.tenpai.includes(s) ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white/70'}`}>
                      {r.tenpai.includes(s) ? '聽牌' : '不聽'}
                    </span>
                  )}
                </div>
                <div className="font-bold truncate">{name(s)}</div>
                {room.status !== 'ended' && (
                  <div className={d > 0 ? 'text-green-400 font-bold' : d < 0 ? 'text-red-400 font-bold' : 'text-white/50'}>
                    {d > 0 ? `+${d}` : d}
                  </div>
                )}
                <div className="text-yellow-300 font-black">{scores[s]}</div>
                {room.status !== 'ended' && (
                  <div className={`text-[11px] mt-0.5 ${ready ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {pl?.isBot ? '🤖 電腦' : ready ? '✓ 已繼續' : '⏳ 選擇中'}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {room.history.length > 0 && (
          <details className="text-xs text-white/70 mb-3">
            <summary className="cursor-pointer">歷史紀錄（{room.history.length} 局）</summary>
            {room.history.map((h) => (
              <div key={h.handNo} className="flex justify-between border-b border-white/5 py-0.5">
                <span>第 {h.handNo} 局：{h.type === 'win' ? `${name(h.winner)} ${h.fan}${uLabel}` : '流局'}</span>
                <span>{h.deltas.map((d) => (d > 0 ? `+${d}` : d)).join(' / ')}</span>
              </div>
            ))}
          </details>
        )}

        {room.status !== 'ended' && (
          <p className="text-center text-xs text-amber-200/90 mb-2.5">
            ⏱ 請於 <b>{secs ?? 30} 秒</b>內選擇是否繼續，時間到未選擇將自動離場（其餘玩家由 AI 補位繼續）
          </p>
        )}

        <div className="flex justify-center gap-3 flex-wrap">
          {room.status === 'ended' ? (
            <>
              {isHost ? (
                <button onClick={onLobby} className="px-5 py-2 rounded-lg bg-yellow-400 text-slate-900 font-bold hover:bg-yellow-300">
                  返回大廳再開一局
                </button>
              ) : (
                <span className="text-sm text-emerald-200 self-center">等待房主返回大廳…</span>
              )}
              <button onClick={onLeave} className="px-5 py-2 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-bold">
                離開房間
              </button>
            </>
          ) : (
            <>
              <button
                disabled={imReady}
                onClick={onReady}
                className="px-6 py-2 rounded-lg bg-yellow-400 text-slate-900 font-black hover:bg-yellow-300 disabled:opacity-55"
              >
                {imReady
                  ? `✓ 已選擇繼續，等待其他玩家 (${secs ?? 0}s)`
                  : ended
                    ? `查看最終總結 (${secs ?? 30}s)`
                    : `繼續下一局 (${secs ?? 30}s)`}
              </button>
              <button
                onClick={onLeave}
                className="px-5 py-2 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-bold"
              >
                離開牌局
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
