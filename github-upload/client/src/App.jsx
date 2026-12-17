import { useEffect, useState, useCallback, useRef } from 'react';
import { socket, emit, getPlayerId, isPrimaryPlayer, TRANSPORT_MODE } from './socket.js';
import Home from './components/Home.jsx';
import RoomLobby from './components/RoomLobby.jsx';
import Table from './components/Table.jsx';

const playerId = getPlayerId();
const isPrimary = isPrimaryPlayer(playerId);

export default function App() {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(socket.connected);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const initJoined = useRef(false);
  const urlRoom = new URLSearchParams(location.search).get('room')?.toUpperCase() || '';

  const setUrlRoom = (id) => {
    const u = new URL(location.href);
    if (id) u.searchParams.set('room', id); else u.searchParams.delete('room');
    history.replaceState(null, '', u);
  };

  const rememberSession = (roomId, name) => {
    sessionStorage.setItem('mj_tab_room', roomId);
    sessionStorage.setItem('mj_tab_name', name);
    if (isPrimary) {
      localStorage.setItem('mj_room', roomId);
      localStorage.setItem('mj_name', name);
    }
  };

  const clearSession = () => {
    sessionStorage.removeItem('mj_tab_room');
    if (isPrimary) localStorage.removeItem('mj_room');
  };

  const join = useCallback(async (roomId, name) => {
    setJoining(true);
    setError('');
    const res = await emit('join_room', { roomId, playerId, name });
    setJoining(false);
    if (!res.ok) {
      setError(res.error);
      clearSession();
      return false;
    }
    rememberSession(res.roomId, name);
    setUrlRoom(res.roomId);
    setError('');
    return true;
  }, []);

  const create = useCallback(async (name, rules) => {
    setJoining(true);
    setError('');
    const res = await emit('create_room', { playerId, name, rules });
    setJoining(false);
    if (!res.ok) return setError(res.error);
    rememberSession(res.roomId, name);
    setUrlRoom(res.roomId);
  }, []);

  // 連線 / 斷線重連：自動回到原本座位
  useEffect(() => {
    const tryAutoRejoin = () => {
      const tabRoom = sessionStorage.getItem('mj_tab_room');
      const tabName = sessionStorage.getItem('mj_tab_name');
      if (tabRoom && tabName) {
        join(tabRoom, tabName);
        return;
      }
      if (!isPrimary) return; // 同瀏覽器第二分頁讓玩家自行輸入暱稱加入
      const saved = localStorage.getItem('mj_room');
      const name = localStorage.getItem('mj_name');
      const target = urlRoom || saved;
      if (target && name) join(target, name);
    };

    const onConnect = () => {
      setConnected(true);
      if (!initJoined.current || TRANSPORT_MODE === 'socket') {
        initJoined.current = true;
        tryAutoRejoin();
      }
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
    clearSession();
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
        <Home urlRoom={urlRoom} onCreate={create} onJoin={join} error={error} joining={joining} isPrimary={isPrimary} />
      ) : state.room.status === 'lobby' ? (
        <RoomLobby state={state} onLeave={leave} />
      ) : (
        <Table state={state} onLeave={leave} />
      )}
    </div>
  );
}
