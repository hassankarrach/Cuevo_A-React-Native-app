import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { getClientMetadata } from '../api/client';
import { useAuth } from './AuthContext';
import { useNotifications } from './NotificationsContext';
import { useFriendships } from './FriendshipsContext';
import { usePlaylists } from './PlaylistsContext';
import { useServerRooms } from './ServerRoomsContext';
import { showToast } from '../utils/toast';

const NativeSocket = WebSocket as typeof WebSocket & {
  new (url: string, protocols: null, options: { headers: Record<string, string> }): WebSocket;
};

export function AccountEvents() {
  const { account, getSocketToken } = useAuth();
  const notifications = useNotifications();
  const friendships = useFriendships();
  const playlists = usePlaylists();
  const rooms = useServerRooms();
  const knownNotificationIds = useRef(new Set<string>());
  const inboxReady = useRef(false);
  const refresh = useRef({ notifications: notifications.refresh, friendships: friendships.refresh, playlists: playlists.refresh, rooms: rooms.refresh });
  useEffect(() => { refresh.current = { notifications: notifications.refresh, friendships: friendships.refresh, playlists: playlists.refresh, rooms: rooms.refresh }; });
  useEffect(() => {
    if (inboxReady.current) knownNotificationIds.current = new Set(notifications.items.map(item => item.id));
  }, [notifications.items]);

  useEffect(() => {
    const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
    if (!account?.id || !base || !/^https?:\/\//i.test(base)) return;
    const accountId = account.id;
    let active = true;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let cursor: string | undefined;
    let delay = 1000;
    let generation = 0;
    let lastSocketStatus = '';
    const diagnose = (status: string, detail?: string) => {
      if (!__DEV__ || Platform.OS === 'web' || status === lastSocketStatus) return;
      lastSocketStatus = status;
      showToast(status === 'Socket reconnecting' ? 'error' : 'info', status, detail);
    };
    const pending = new Set<'notifications' | 'playlists' | 'rooms'>();
    let draining = false;
    let announceNotifications = false;

    async function drain() {
      if (draining) return;
      draining = true;
      try {
        while (pending.size && active) {
          const streams = [...pending]; pending.clear();
          const announce = announceNotifications;
          announceNotifications = false;
          await Promise.allSettled(streams.map(async stream => {
            if (stream !== 'notifications') { await refresh.current[stream](); return; }
            const previous = knownNotificationIds.current;
            const page = await refresh.current.notifications();
            if (page) {
              knownNotificationIds.current = new Set(page.items.map(item => item.id));
              if (announce && inboxReady.current && __DEV__ && Platform.OS !== 'web') {
                const newest = page.items.find(item => !previous.has(item.id));
                if (newest?.kind === 'friend_request') {
                  const sender = newest.actor?.displayName || newest.actor?.username;
                  showToast('info', 'Friend request received', sender ? `From ${sender}` : undefined);
                } else if (newest) showToast('info', 'New notification');
              }
              inboxReady.current = true;
            }
            await refresh.current.friendships().catch(() => undefined);
          }));
        }
      } finally { draining = false; }
    }
    function invalidate(...streams: ('notifications' | 'playlists' | 'rooms')[]) {
      streams.forEach(stream => pending.add(stream));
      void drain();
    }
    function close() {
      generation++;
      clearTimeout(timer); clearTimeout(watchdog);
      socket?.close(); socket = undefined;
    }
    async function connect() {
      if (!active || AppState.currentState !== 'active') return;
      const attempt = ++generation;
      const current = () => active && attempt === generation && AppState.currentState === 'active';
      const retry = (reason: string) => {
        if (!current()) return;
        diagnose('Socket reconnecting', `${reason}. Retry in ${Math.round(delay / 1000)}s`);
        timer = setTimeout(() => { void connect(); }, delay);
        delay = Math.min(delay * 2, 30000);
      };
      try {
        diagnose('Socket connecting');
        const token = await getSocketToken(accountId);
        if (!current()) return;
        const url = `${base.replace(/^http/i, 'ws')}/api/v1/realtime/events${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`;
        const metadata = getClientMetadata();
        const connection = Platform.OS === 'web' ? new WebSocket(url) : new NativeSocket(url, null, { headers: {
          Authorization: `Bearer ${token}`,
          'X-Client-Platform': metadata.platform,
          'X-Client-Device': metadata.deviceModel,
          'X-Client-App-Version': metadata.appVersion,
        } });
        socket = connection;
        const heartbeat = () => { clearTimeout(watchdog); watchdog = setTimeout(() => connection.close(), 40000); };
        heartbeat();
        connection.onopen = () => {
          if (!current()) return;
          if (Platform.OS === 'web') connection.send(JSON.stringify({ type: 'auth', accessToken: token }));
          else diagnose('Socket connected');
        };
        connection.onmessage = ({ data }) => {
          if (!current() || typeof data !== 'string') return;
          try {
            const event = JSON.parse(data);
            if (event?.type === 'heartbeat') { heartbeat(); return; }
            if (event?.type !== 'account.invalidated' && event?.type !== 'account.resync_required') return;
            heartbeat(); delay = 1000;
            if (typeof event.cursor === 'string') cursor = event.cursor;
            if (event.type === 'account.resync_required') {
              diagnose('Socket resync requested');
              invalidate('notifications', 'playlists', 'rooms');
            } else if (event.stream === 'notifications' || event.stream === 'playlists' || event.stream === 'rooms') {
              if (event.stream === 'notifications') announceNotifications = true;
              invalidate(event.stream);
            }
          } catch { /* REST remains authoritative. */ }
        };
        connection.onerror = () => connection.close();
        connection.onclose = event => {
          if (!current()) return;
          clearTimeout(watchdog); socket = undefined;
          invalidate('notifications', 'playlists', 'rooms');
          const reason = event.reason && !/token|bearer|authorization/i.test(event.reason) ? `: ${event.reason.slice(0, 90)}` : '';
          retry(`Closed with code ${event.code}${reason}`);
        };
      } catch { retry('Connection setup failed'); }
    }
    void connect();
    const subscription = AppState.addEventListener('change', state => {
      close();
      if (state === 'active') { invalidate('notifications', 'playlists', 'rooms'); void connect(); }
    });
    return () => { active = false; subscription.remove(); close(); };
  }, [account?.id, getSocketToken]);
  return null;
}
