import { io } from 'socket.io-client';

const url = import.meta.env.VITE_SERVER_URL || undefined; // undefined = same origin
export const socket = io(url, { transports: ['websocket', 'polling'] });

export function emit(event, payload = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      if (err) resolve({ ok: false, error: '連線逾時' });
      else resolve(res);
    });
  });
}

export function getPlayerId() {
  let id = localStorage.getItem('mj_player_id');
  if (!id) {
    id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
    localStorage.setItem('mj_player_id', id);
  }
  return id;
}
