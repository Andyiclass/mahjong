import { io } from 'socket.io-client';
import { createP2PTransport } from './p2p.js';

// 預設使用純前端 WebRTC P2P（支援 GitHub Pages 免後端直連）；
// 若建置時指定 VITE_TRANSPORT=socket 則改連獨立 Socket.io 後端。
export const TRANSPORT_MODE = import.meta.env.VITE_TRANSPORT === 'socket' ? 'socket' : 'p2p';

let socketInstance;
let emitFn;

if (TRANSPORT_MODE === 'socket') {
  const url = import.meta.env.VITE_SERVER_URL || undefined;
  socketInstance = io(url, { transports: ['websocket', 'polling'] });
  emitFn = (event, payload = {}) =>
    new Promise((resolve) => {
      socketInstance.timeout(8000).emit(event, payload, (err, res) => {
        if (err) resolve({ ok: false, error: '連線逾時' });
        else resolve(res);
      });
    });
} else {
  const p2p = createP2PTransport();
  socketInstance = p2p.socket;
  emitFn = p2p.emit;
}

export const socket = socketInstance;
export const emit = emitFn;

export function isPrimaryPlayer(id) {
  return id === localStorage.getItem('mj_player_id');
}

function makeId() {
  return crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// 支援：
// 1. 同一分頁 F5 重新整理 -> 回到原座位（sessionStorage）
// 2. 關閉分頁後重新打開連結 -> 回到原座位（localStorage）
// 3. 同一瀏覽器同時開多個分頁測試 -> 第二個分頁自動取得獨立玩家 ID 入座！
export function getPlayerId() {
  let tabId = sessionStorage.getItem('mj_tab_player_id');
  const leaseKey = 'mj_primary_lease';
  let primaryId = localStorage.getItem('mj_player_id');
  if (!primaryId) {
    primaryId = makeId();
    localStorage.setItem('mj_player_id', primaryId);
  }

  if (!tabId) {
    const activeLease = Number(localStorage.getItem(leaseKey) || 0);
    const primaryBusyInOtherTab = Date.now() - activeLease < 4500;
    tabId = primaryBusyInOtherTab ? makeId() : primaryId;
    sessionStorage.setItem('mj_tab_player_id', tabId);
  }

  if (tabId === primaryId) {
    const beat = () => {
      try { localStorage.setItem(leaseKey, String(Date.now())); } catch { /* ignore */ }
    };
    beat();
    setInterval(beat, 2000);
    window.addEventListener('pagehide', () => {
      try { localStorage.removeItem(leaseKey); } catch { /* ignore */ }
    });
  }
  return tabId;
}
