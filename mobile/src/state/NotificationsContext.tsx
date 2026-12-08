import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import { NotificationsApi, type AppNotification } from '../api/notifications';
function useStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const api = useMemo(() => new NotificationsApi((path, options) => accountId ? requestForAccount(accountId, path, options) : Promise.reject(new Error('Sign in to view notifications.'))), [accountId, requestForAccount]);
  const [items, setItems] = useState<AppNotification[]>([]), [unreadCount, setCount] = useState(0), [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const alive = useRef(true), sequence = useRef(0), pending = useRef(false);
  const refresh = useCallback(async () => {
    if (pending.current) return;
    const started = ++sequence.current; setLoading(true);
    try { const [page, count] = await Promise.all([api.list(), api.count()]); if (alive.current && started === sequence.current) { setItems(page.items); setCursor(page.nextCursor); setCount(count); setError(''); } return page; }
    catch (cause) { if (alive.current && started === sequence.current) setError(cause instanceof Error ? cause.message : 'Could not load notifications.'); }
    finally { if (alive.current && started === sequence.current) setLoading(false); }
  }, [api]);
  useEffect(() => { alive.current = true; let cancelled = false; if (accountId) void Promise.resolve().then(() => { if (!cancelled) void refresh(); }); const subscription = AppState.addEventListener('change', state => { if (accountId && state === 'active') void refresh(); }); return () => { cancelled = true; alive.current = false; subscription.remove(); }; }, [accountId, refresh]);
  async function more() {
    if (!cursor || pending.current || loading) return;
    pending.current = true; setBusy(true); const started = sequence.current;
    try { const page = await api.list(cursor); if (page.nextCursor === cursor) throw new Error('Could not load more notifications. Please reload.'); if (alive.current && started === sequence.current) { setItems(current => [...current, ...page.items.filter(item => !current.some(existing => existing.id === item.id))]); setCursor(page.nextCursor); setError(''); } }
    catch (cause) { if (alive.current && started === sequence.current) setError(cause instanceof Error ? cause.message : 'Could not load more notifications.'); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  async function markRead(id?: string) {
    if (pending.current) throw new Error('Wait for the current notification update.');
    pending.current = true; setBusy(true); sequence.current++;
    try { if (id) { const item = await api.read(id); if (alive.current) setItems(current => current.map(value => value.id === id ? item : value)); } else await api.readAll(); }
    finally { pending.current = false; if (alive.current) { setBusy(false); await refresh(); } }
  }
  return { items, unreadCount, loading, busy, error, refresh, more, hasMore: !!cursor, markRead };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function NotificationsProvider({ children }: { children: ReactNode }) { const store = useStore(); return <Context.Provider value={store}>{children}</Context.Provider>; }
export function useNotifications() { const value = useContext(Context); if (!value) throw new Error('NotificationsProvider is required'); return value; }
