import { useState } from 'react';
import Tile from './Tile.jsx';

export default function Home({ urlRoom, onCreate, onJoin, error, joining }) {
  const [name, setName] = useState(localStorage.getItem('mj_name') || '');
  const [code, setCode] = useState(urlRoom);
  const ok = name.trim().length > 0;

  return (
    <div className="felt min-h-full flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-black/40 backdrop-blur rounded-2xl p-6 shadow-2xl border border-emerald-700/50">
        <div className="flex justify-center gap-1 mb-3">
          {['1z', '5z', '6z', '7z', '1m', '9p'].map((t) => <Tile key={t} t={t} size="md" />)}
        </div>
        <h1 className="text-3xl font-black text-center text-yellow-300 tracking-widest">香港麻雀</h1>
        <p className="text-center text-emerald-200 mb-6 text-sm">四人即時連線 · 免註冊即玩</p>

        <label className="block text-sm mb-1 text-emerald-100">暱稱</label>
        <input
          value={name}
          maxLength={12}
          onChange={(e) => setName(e.target.value)}
          placeholder="輸入你的暱稱"
          className="w-full rounded-lg px-3 py-2 text-slate-900 mb-4 outline-none focus:ring-2 ring-yellow-400"
        />

        {urlRoom ? (
          <button disabled={!ok || joining} onClick={() => onJoin(urlRoom, name.trim())}
            className="w-full py-3 rounded-lg bg-yellow-400 text-slate-900 font-bold disabled:opacity-40 hover:bg-yellow-300">
            加入房間 {urlRoom}
          </button>
        ) : (
          <>
            <button disabled={!ok} onClick={() => onCreate(name.trim())}
              className="w-full py-3 rounded-lg bg-yellow-400 text-slate-900 font-bold disabled:opacity-40 hover:bg-yellow-300 mb-4">
              建立新房間
            </button>
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="房間代碼"
                maxLength={4}
                className="flex-1 rounded-lg px-3 py-2 text-slate-900 uppercase tracking-widest outline-none"
              />
              <button disabled={!ok || code.length !== 4 || joining} onClick={() => onJoin(code, name.trim())}
                className="px-4 rounded-lg bg-emerald-600 font-bold disabled:opacity-40 hover:bg-emerald-500">
                加入
              </button>
            </div>
          </>
        )}
        {error && <p className="mt-4 text-red-300 text-center text-sm">{error}</p>}
      </div>
    </div>
  );
}
