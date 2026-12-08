import { useEffect, useRef } from 'react';
import { apiUrl, session } from './api';

export function useAccountEvents(accountId, onInvalidate) {
  const latest = useRef(onInvalidate);
  useEffect(() => { latest.current = onInvalidate; }, [onInvalidate]);
  useEffect(() => {
    if (!accountId || !apiUrl) return;
    let stopped = false;
    let socket;
    let retry;
    let watchdog;
    let cursor;
    let delay = 1000;
    const base = `${apiUrl.replace(/^http/i, 'ws')}/api/v1/realtime/events`;
    const heartbeat = connection => { clearTimeout(watchdog); watchdog = setTimeout(() => connection.close(), 40000); };
    const close = () => { clearTimeout(retry); clearTimeout(watchdog); const previous = socket; socket = undefined; previous?.close(); };
    function schedule() {
      if (stopped || document.hidden) return;
      retry = setTimeout(() => { void connect(); }, delay);
      delay = Math.min(delay * 2, 30000);
    }
    async function connect() {
      if (stopped || document.hidden || socket) return;
      try {
        const token = await session.getSocketToken(accountId);
        if (stopped || document.hidden || socket) return;
        const connection = new WebSocket(`${base}${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`);
        socket = connection;
        heartbeat(connection);
        connection.onopen = () => connection.send(JSON.stringify({ type: 'auth', accessToken: token }));
        connection.onmessage = ({ data }) => {
          if (stopped || socket !== connection) return;
          let event;
          try { event = JSON.parse(data); } catch { return; }
          if (event?.type === 'heartbeat') { heartbeat(connection); return; }
          if (event?.type !== 'account.invalidated' && event?.type !== 'account.resync_required') return;
          heartbeat(connection); delay = 1000;
          if (typeof event.cursor === 'string') cursor = event.cursor;
          if (event.type === 'account.resync_required') latest.current(['notifications', 'playlists', 'rooms']);
          else if (['notifications', 'playlists', 'rooms'].includes(event.stream)) latest.current([event.stream]);
        };
        connection.onerror = () => connection.close();
        connection.onclose = () => {
          if (stopped || socket !== connection) return;
          socket = undefined; clearTimeout(watchdog);
          schedule();
        };
      } catch { schedule(); }
    }
    function visibility() {
      if (document.hidden) close();
      else void connect();
    }
    void connect();
    document.addEventListener('visibilitychange', visibility);
    return () => { stopped = true; close(); document.removeEventListener('visibilitychange', visibility); };
  }, [accountId]);
}
