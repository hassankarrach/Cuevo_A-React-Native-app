import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import { mergeServerRoom, parseServerRoom, type ServerRoom } from '../api/serverRooms';

const Context = createContext<{ rooms: Record<string, ServerRoom>; getRooms: () => ServerRoom[]; observe: (value: unknown) => void; forget: (id: string) => void } | null>(null);
export function ServerRoomsProvider({ children }: { children: ReactNode }) {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const [rooms, setRooms] = useState<Record<string, ServerRoom>>({});
  const snapshot = useRef<Record<string, ServerRoom>>({});
  const version = useRef(0);
  const observe = useCallback((value: unknown) => {
    try { const room = parseServerRoom(value); version.current++; snapshot.current = mergeServerRoom(snapshot.current, room); setRooms(snapshot.current); } catch { /* Other API resources are not room snapshots. */ }
  }, []);
  const forget = useCallback((id: string) => { version.current++; const next = { ...snapshot.current }; delete next[id]; snapshot.current = next; setRooms(next); }, []);
  const getRooms = useCallback(() => Object.values(snapshot.current), []);
  useEffect(() => {
    if (!accountId || typeof requestForAccount !== 'function') return;
    let active = true, loading = false;
    async function load() {
      if (loading) return;
      loading = true; const start = version.current;
      try {
        const next: Record<string, ServerRoom> = {};
        let cursor: string | null = null;
        for (let page = 0; page < 20; page++) {
          const result = await requestForAccount(accountId!, `/api/v1/rooms?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`) as { items?: unknown[]; nextCursor?: string | null };
          if (!active) return;
          if (!Array.isArray(result.items)) throw new Error('Invalid rooms response');
          for (const item of result.items) { const room = parseServerRoom(item); next[room.id] = room; }
          cursor = typeof result.nextCursor === 'string' ? result.nextCursor : null;
          if (!cursor) break;
        }
        if (active && version.current === start) { snapshot.current = next; setRooms(next); }
      } catch { /* Existing cards remain; opening a card always reauthorizes with the API. */ }
      finally { loading = false; }
    }
    void load();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    return () => { active = false; subscription.remove(); };
  }, [accountId, requestForAccount]);
  return <Context.Provider value={{ rooms, getRooms, observe, forget }}>{children}</Context.Provider>;
}
export function useServerRooms() { const value = useContext(Context); if (!value) throw new Error('ServerRoomsProvider is required'); return value; }
