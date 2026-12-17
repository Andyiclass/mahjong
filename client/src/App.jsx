import { useEffect, useState, useCallback } from 'react';
import { socket, emit, getPlayerId } from './socket.js';
import Home from './components/Home.jsx';
import RoomLobby from './components/RoomLobby.jsx';
import Table from './components/Table.jsx';

const playerId = getPlayerId();

export default function App() {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(socket.connected);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const urlRoom = new URLSearchParams(location.search).get('room')?.toUpperCase() || '';

  const setUrlRoom = (id) => {
    const u = new URL(location.href);
    if (id) u.searchParams.set('room', id); else u.searchParams.delete('room');
    history.replaceState(null, '', u);
  };

  const join = useCallback(async (roomId, name) => {
    setJoining(true);
    const res = await emit('join_room', { roomId, playerId, name });
    setJoining(false);
    if (!res.ok) {
      setError(res.error);
      localStorage.removeItem('mj_room');
      return false;
    }
    localStorage.setItem('mj_room', res.roomId);
    localStorage.setItem('mj_name', name);
    setUrlRoom(res.roomId);
    setError('');
    return true;
  }, []);

  const create = useCallback(async (name, rules) => {
    const res = await emit('create_room', { playerId, name, rules });
    if (!res.ok) return setError(res.error);
    localStorage.setItem('mj_room', res.roomId);
    localStorage.setItem('mj_name', name);
    setUrlRoom(res.roomId);
  }, []);

  // 連線 / 斷線重連：自動回到原本座位
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const saved = localStorage.getItem('mj_room');
      const name = localStorage.getItem('mj_name');
      const target = urlRoom || saved;
      // 以 playerId 重新加入：伺服器會認出原座位
      if (target && name) join(target, name);
    };
    const onDisconnect = () => setConnected(false);
    const onState = (s) => setState(s);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state', onState);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state', onState);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = async () => {
    await emit('leave_room');
    localStorage.removeItem('mj_room');
    setUrlRoom('');
    setState(null);
  };

  return (
    <div className="h-full">
      {!connected && (
        <div className="fixed top-0 inset-x-0 z-50 bg-red-700 text-center text-sm py-1">連線中斷，正在重新連線…</div>
      )}
      <div className="portrait-hint fixed inset-0 z-40 bg-black/85 items-center justify-center text-center p-8 text-lg">
        📱 請將手機轉為橫向以獲得最佳體驗
      </div>
      {!state ? (
        <Home urlRoom={urlRoom} onCreate={create} onJoin={join} error={error} joining={joining} />
      ) : state.room.status === 'lobby' ? (
        <RoomLobby state={state} onLeave={leave} />
      ) : (
        <Table state={state} onLeave={leave} />
      )}
    </div>
  );
}
