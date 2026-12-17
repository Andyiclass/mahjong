import { useState } from 'react';
import Tile from './Tile.jsx';
import { TRANSPORT_MODE } from '../socket.js';

export default function Home({ urlRoom, onCreate, onJoin, error, joining, isPrimary = true }) {
  const defaultName = sessionStorage.getItem('mj_tab_name') || (isPrimary ? localStorage.getItem('mj_name') : '') || '';
  const [name, setName] = useState(defaultName);
  const [code, setCode] = useState(urlRoom);
  const ok = name.trim().length > 0;

  return (
    <div className="felt min-h-full flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-black/40 backdrop-blur rounded-2xl p-6 shadow-2xl border border-emerald-700/50">
        <div className="flex justify-center gap-1.5 mb-3">
          {['1z', '5z', '6z', '7z', '1s', '1p'].map((t) => <Tile key={t} t={t} size="md" />)}
        </div>
        <h1 className="text-3xl font-black text-center text-yellow-300 tracking-widest">香港麻雀</h1>
        <p className="text-center text-emerald-200 mb-1 text-sm">四人即時連線 · 免註冊即玩</p>
        {TRANSPORT_MODE === 'p2p' && (
          <p className="text-center text-xs text-emerald-300/80 mb-5">🌐 WebRTC 點對點直連 · 支援 GitHub Pages 免後端對戰</p>
        )}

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
            {joining ? '正在連線至房主…' : `加入房間 ${urlRoom}`}
          </button>
        ) : (
          <>
            <button disabled={!ok || joining} onClick={() => onCreate(name.trim())}
              className="w-full py-3 rounded-lg bg-yellow-400 text-slate-900 font-bold disabled:opacity-40 hover:bg-yellow-300 mb-4">
              {joining ? '建立房間中…' : '建立新房間'}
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
                {joining ? '連線中…' : '加入'}
              </button>
            </div>
          </>
        )}
        {error && <p className="mt-4 text-red-300 text-center text-sm">{error}</p>}
      </div>
    </div>
  );
}
