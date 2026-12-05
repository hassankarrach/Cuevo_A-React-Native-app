import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getClientMetadata } from '../api/client';
import { useAuth } from './AuthContext';

// React Native accepts native handshake headers as a third constructor argument.
const NativeWebSocket = WebSocket as typeof WebSocket & {
  new (url: string, protocols: null, options: { headers: Record<string, string> }): WebSocket;
};

export function useResourceEvents(
  resource: 'room' | 'playlist',
  id: string,
  revision: string | undefined,
  refresh: () => Promise<unknown>,
) {
  const { account, getSocketToken } = useAuth();
  const accountId = account?.id;
  const enabled = revision !== undefined;
  const latest = useRef({ revision, refresh });
  const [connected, setConnected] = useState(false);
  useEffect(() => { latest.current = { revision, refresh }; }, [revision, refresh]);

  useFocusEffect(useCallback(() => {
    const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
    if (!enabled || !accountId || !apiUrl || !/^https?:\/\//i.test(apiUrl)) return;
    let generation = 0;
    let socket: WebSocket | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    let refreshing = false;
    let invalidated = false;

    async function invalidate() {
      invalidated = true;
      if (refreshing) return;
      refreshing = true;
      try {
        while (invalidated) {
          invalidated = false;
          await latest.current.refresh().catch(() => undefined);
        }
      } finally {
        refreshing = false;
      }
    }

    function disconnect() {
      generation++;
      invalidated = false;
      clearTimeout(reconnect);
      clearTimeout(watchdog);
      socket?.close();
      socket = undefined;
      setConnected(false);
    }

    async function connect() {
      if (AppState.currentState !== 'active') return;
      const attempt = ++generation;
      const isCurrent = () => attempt === generation && AppState.currentState === 'active';
      function retry() {
        if (!isCurrent()) return;
        reconnect = setTimeout(() => { void connect(); }, delay);
        delay = Math.min(delay * 2, 30000);
      }
      try {
        if (!accountId || !apiUrl) return;
        const token = await getSocketToken(accountId);
        if (!isCurrent()) return;
        const cursor = latest.current.revision;
        const url = `${apiUrl.replace(/^http/i, 'ws')}/api/v1/${resource}s/${encodeURIComponent(id)}/events${cursor ? `?afterRevision=${cursor}` : ''}`;
        const metadata = getClientMetadata();
        const connection = Platform.OS === 'web' ? new WebSocket(url) : new NativeWebSocket(url, null, {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Client-Platform': metadata.platform,
            'X-Client-Device': metadata.deviceModel,
            'X-Client-App-Version': metadata.appVersion,
          },
        });
        socket = connection;
        function expectHeartbeat() {
          clearTimeout(watchdog);
          watchdog = setTimeout(() => connection.close(), 40000);
        }
        expectHeartbeat();
        connection.onopen = () => {
          if (!isCurrent()) return;
          if (Platform.OS === 'web') connection.send(JSON.stringify({ type: 'auth', accessToken: token }));
          else setConnected(true);
        };
        connection.onmessage = ({ data }) => {
          if (!isCurrent() || typeof data !== 'string') return;
          try {
            const event = JSON.parse(data);
            const heartbeat = event?.type === 'heartbeat';
            const resourceEvent = event?.resourceType === resource && event.resourceId === id
              && typeof event.type === 'string' && event.type.startsWith(`${resource}.`)
              && typeof event.revision === 'string' && /^\d+$/.test(event.revision);
            if (!heartbeat && !resourceEvent) return;
            expectHeartbeat();
            delay = 1000;
            setConnected(true);
            if (resourceEvent && (event.type.endsWith('.resync_required') || event.revision !== latest.current.revision)) {
              void invalidate();
            }
          } catch {
            // Ignore malformed messages. Only authenticated REST reads update UI state.
          }
        };
        connection.onerror = () => connection.close();
        connection.onclose = () => {
          if (!isCurrent()) return;
          clearTimeout(watchdog);
          socket = undefined;
          setConnected(false);
          void invalidate();
          retry();
        };
      } catch {
        retry();
      }
    }

    void connect();
    const subscription = AppState.addEventListener('change', state => {
      disconnect();
      if (state === 'active') void connect();
    });
    return () => { subscription.remove(); disconnect(); };
  }, [accountId, enabled, getSocketToken, id, resource]));
  return connected;
}
