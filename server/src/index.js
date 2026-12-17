import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { Room } from './room.js';

const PORT = process.env.PORT || 3001;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));

// 若有前端 build，直接一併伺服（單一服務部署）
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: CLIENT_ORIGIN.split(',') } });
const rooms = new Map();

function genId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do { id = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); } while (rooms.has(id));
  return id;
}

io.on('connection', (socket) => {
  const handler = (fn) => (payload = {}, cb = () => {}) => {
    try {
      const r = fn(payload);
      cb({ ok: true, ...(r || {}) });
    } catch (e) {
      cb({ ok: false, error: e.message });
    }
  };
  const ctx = () => {
    const room = rooms.get(socket.data.roomId);
    if (!room) throw new Error('房間不存在');
    return { room, pid: socket.data.playerId };
  };

  socket.on('create_room', handler(({ playerId, name, rules }) => {
    if (!playerId || !name) throw new Error('請輸入暱稱');
    const id = genId();
    const room = new Room(id, io);
    rooms.set(id, room);
    room.join(playerId, name, socket.id);
    if (rules) room.updateRules(playerId, rules);
    socket.data = { roomId: id, playerId };
    room.afterChange();
    return { roomId: id };
  }));

  socket.on('join_room', handler(({ roomId, playerId, name }) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room) throw new Error('房間不存在或已解散');
    room.join(playerId, name, socket.id);
    socket.data = { roomId: room.id, playerId };
    room.afterChange();
    return { roomId: room.id };
  }));

  const simple = (event, fn) => socket.on(event, handler((payload) => {
    const { room, pid } = ctx();
    fn(room, pid, payload);
    room.afterChange();
  }));
  simple('add_bot', (room, pid) => room.addBot(pid));
  simple('remove_player', (room, pid, { targetId }) => room.removePlayer(pid, targetId));
  simple('update_rules', (room, pid, { rules }) => room.updateRules(pid, rules));
  simple('start_game', (room, pid) => room.start(pid));
  simple('back_to_lobby', (room, pid) => room.backToLobby(pid));
  simple('action', (room, pid, a) => room.action(pid, a));

  socket.on('leave_room', handler(() => {
    const { room, pid } = ctx();
    if (room.status === 'lobby') room.removePlayer(pid, pid);
    else room.setConnected(pid, false);
    socket.data = {};
    room.afterChange();
  }));

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data?.roomId);
    if (!room) return;
    const p = room.byId(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      room.setConnected(p.id, false);
      room.afterChange();
    }
  });
});

setInterval(() => {
  for (const [id, room] of rooms) if (room.isAbandoned()) { clearTimeout(room.timer); clearTimeout(room.botTimer); rooms.delete(id); }
}, 60 * 1000);

server.listen(PORT, () => console.log(`Mahjong server listening on :${PORT}`));
