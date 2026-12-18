import { useEffect, useState, useCallback, useRef } from 'react';
import { socket, emit, getPlayerId, isPrimaryPlayer, TRANSPORT_MODE } from './socket.js';
import { RECONNECT_WINDOW_MS } from './p2p.js';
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

  const touchActiveTimestamp = useCallback(() => {
    const now = String(Date.now());
    try {
      sessionStorage.setItem('mj_tab_active_ts', now);
      if (isPrimary) localStorage.setItem('mj_last_active_ts', now);
    } catch { /* ignore */ }
  }, []);

  const rememberSession = (roomId, name) => {
    sessionStorage.setItem('mj_tab_room', roomId);
    sessionStorage.setItem('mj_tab_name', name);
    if (isPrimary) {
      localStorage.setItem('mj_room', roomId);
      localStorage.setItem('mj_name', name);
    }
    touchActiveTimestamp();
  };

  const clearSession = useCallback(() => {
    sessionStorage.removeItem('mj_tab_room');
    sessionStorage.removeItem('mj_tab_active_ts');
    if (isPrimary) {
      localStorage.removeItem('mj_room');
      localStorage.removeItem('mj_last_active_ts');
      localStorage.removeItem('mj_host_snapshot_v1');
    }
  }, []);

  const join = useCallback(async (roomId, name, isAuto = false) => {
    setJoining(true);
    setError('');
    const res = await emit('join_room', { roomId, playerId, name });
    setJoining(false);
    if (!res.ok) {
      clearSession();
      if (isAuto || res.expired) setUrlRoom('');
      setError(res.error);
      return false;
    }
    rememberSession(res.roomId, name);
    setUrlRoom(res.roomId);
    setError('');
    return true;
  }, [clearSession]);

  const create = useCallback(async (name, rules) => {
    setJoining(true);
    setError('');
    const res = await emit('create_room', { playerId, name, rules });
    setJoining(false);
    if (!res.ok) return setError(res.error);
    rememberSession(res.roomId, name);
    setUrlRoom(res.roomId);
  }, []);

  // 在線期間每 2 秒更新最後活躍時間戳，用來精準判定重開連結是否超過 60 秒
  useEffect(() => {
    if (!state || !connected) return;
    touchActiveTimestamp();
    const t = setInterval(touchActiveTimestamp, 2000);
    const onHide = () => touchActiveTimestamp();
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', onHide);
    };
  }, [state, connected, touchActiveTimestamp]);

  // Socket.io 模式下若斷線超過 60 秒，同樣自動放棄舊局回到開房頁
  useEffect(() => {
    if (connected || !state || TRANSPORT_MODE !== 'socket') return;
    const t = setTimeout(() => {
      clearSession();
      setUrlRoom('');
      setState(null);
      setError('中斷連線已超過 60 秒，原座位已由 AI 接管，請重新建立房間。');
    }, RECONNECT_WINDOW_MS);
    return () => clearTimeout(t);
  }, [connected, state, clearSession]);

  // 連線 / 斷線重連：僅限中斷連線 60 秒內自動回到原本座位；超過 60 秒則清除舊進度重新開房
  useEffect(() => {
    const tryAutoRejoin = () => {
      const tabRoom = sessionStorage.getItem('mj_tab_room');
      const tabName = sessionStorage.getItem('mj_tab_name');
      const tabTs = Number(sessionStorage.getItem('mj_tab_active_ts') || 0);
      if (tabRoom && tabName) {
        if (tabTs && Date.now() - tabTs <= RECONNECT_WINDOW_MS) {
          join(tabRoom, tabName, true);
        } else {
          // 超過 60 秒：不重連舊局，回到建立房間畫面
          clearSession();
          if (urlRoom === tabRoom) setUrlRoom('');
        }
        return;
      }

      if (!isPrimary) return;
      const saved = localStorage.getItem('mj_room');
      const name = localStorage.getItem('mj_name');
      const lastTs = Number(localStorage.getItem('mj_last_active_ts') || 0);

      if (saved) {
        const within60s = lastTs > 0 && Date.now() - lastTs <= RECONNECT_WINDOW_MS;
        if (within60s && (!urlRoom || urlRoom === saved) && name) {
          join(saved, name, true);
          return;
        }
        if (!within60s) {
          // 斷線超過 60 秒後重新打開原本連結 -> 清除舊房間與網址參數，讓玩家重新建立房間
          clearSession();
          if (urlRoom === saved) setUrlRoom('');
          return;
        }
      }

      // 點開朋友分享的新房間連結 (?room=XXXX) 且有儲存過暱稱
      if (urlRoom && urlRoom !== saved && name) {
        join(urlRoom, name, false);
      }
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
    const onAutoLeft = (info) => {
      clearSession();
      setUrlRoom('');
      setState(null);
      if (info?.reason) setError(info.reason);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state', onState);
    socket.on('auto_left', onAutoLeft);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state', onState);
      socket.off('auto_left', onAutoLeft);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = async () => {
    await emit('leave_room');
    clearSession();
    setUrlRoom('');
    setState(null);
  };

  const currentUrlRoom = new URLSearchParams(location.search).get('room')?.toUpperCase() || '';

  return (
    <div className="h-full">
      {!connected && (
        <div className="fixed top-0 inset-x-0 z-50 bg-red-700 text-center text-sm py-1">
          連線中斷，正在嘗試重新連線（60 秒內可回到原座位，期間由 AI 暫代出牌）…
        </div>
      )}
      <div className="portrait-hint fixed inset-0 z-40 bg-black/85 items-center justify-center text-center p-8 text-lg">
        📱 請將手機轉為橫向以獲得最佳體驗
      </div>
      {!state ? (
        <Home urlRoom={currentUrlRoom} onCreate={create} onJoin={join} error={error} joining={joining} isPrimary={isPrimary} />
      ) : state.room.status === 'lobby' ? (
        <RoomLobby state={state} onLeave={leave} />
      ) : (
        <Table state={state} onLeave={leave} />
      )}
    </div>
  );
}
