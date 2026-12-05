import { useCallback, useEffect, useRef, useState } from 'react';
import { apiUrl, session } from './api';

export function useResource(service, accountId, id, resource = 'room') {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const current = useRef(null);

  const refresh = useCallback(() => current.current?.refresh(), []);

  useEffect(() => {
    let stopped = false;
    let connection;
    let retry;
    let deadline;
    let pending;
    let requested = false;
    let revision;
    let connectedBefore = false;
    let delay = 1000;
    const resourceUrl = `${apiUrl.replace(/^http/i, 'ws')}/api/v1/${resource}s/${id}/events`;

    function refreshRoom() {
      requested = true;
      if (pending) return pending;
      pending = (async () => {
        while (requested && !stopped) {
          requested = false;
          try {
            const next = await service.read(id);
            if (stopped) return;
            revision = resource === 'room' ? next.queue.revision : next.revision;
            setSnapshot(next);
            setError('');
          } catch (cause) {
            if (stopped) return;
            if ([403, 404].includes(cause.status)) {
              revision = undefined;
              setSnapshot(null);
            }
            setError(cause.message);
          }
        }
      })().finally(() => { pending = undefined; });
      return pending;
    }

    function expectEvent(socket) {
      clearTimeout(deadline);
      deadline = setTimeout(() => socket.close(), 40000);
    }

    async function connect() {
      if (stopped || document.hidden || !revision || connection) return;
      try {
        const accessToken = await session.getSocketToken(accountId);
        if (stopped || document.hidden || !revision || connection) return;
        const cursor = connectedBefore ? `?afterRevision=${revision}` : '';
        const socket = new WebSocket(resourceUrl + cursor);
        connection = socket;
        expectEvent(socket);
        socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', accessToken }));
        socket.onmessage = ({ data }) => {
          if (stopped || connection !== socket) return;
          let message;
          try { message = JSON.parse(data); } catch { return; }
          const resourceEvent = message?.resourceId === id && message.resourceType === resource
            && typeof message.type === 'string' && message.type.startsWith(`${resource}.`);
          if (message?.type !== 'heartbeat' && !resourceEvent) return;
          connectedBefore = true;
          setLive(true);
          delay = 1000;
          expectEvent(socket);
          if (resourceEvent) void refreshRoom();
        };
        socket.onerror = () => socket.close();
        socket.onclose = () => {
          if (stopped || connection !== socket) return;
          connection = undefined;
          clearTimeout(deadline);
          setLive(false);
          scheduleReconnect();
        };
      } catch {
        scheduleReconnect();
      }
    }

    function scheduleReconnect() {
      if (stopped || document.hidden) return;
      clearTimeout(retry);
      retry = setTimeout(async () => { await refreshRoom(); void connect(); }, delay);
      delay = Math.min(delay * 2, 15000);
    }

    function onVisibility() {
      if (!document.hidden) {
        void refreshRoom().then(connect);
        return;
      }
      clearTimeout(retry);
      clearTimeout(deadline);
      const socket = connection;
      connection = undefined;
      socket?.close();
      setLive(false);
    }

    current.current = {
      async refresh() { await refreshRoom(); void connect(); },
    };
    void current.current.refresh();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      current.current = null;
      clearTimeout(retry);
      clearTimeout(deadline);
      connection?.close();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [accountId, id, resource, service]);

  return { snapshot, error, live, refresh };
}
