import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import { ApiError } from '../api/client';
import { ProfileSocialApi, type FriendItem } from '../api/profileSocial';
import type { ProfileRequest } from '../api/profile';
function useFriendshipStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const request = useCallback<ProfileRequest>((path, options) => { if (!accountId) return Promise.reject(new Error('Sign in to view profiles.')); return requestForAccount(accountId, path, options); }, [accountId, requestForAccount]);
  const api = useMemo(() => new ProfileSocialApi(request, accountId ?? ''), [request, accountId]);
  const [friends, setFriends] = useState<FriendItem[]>([]), [incoming, setIncoming] = useState<FriendItem[]>([]), [outgoing, setOutgoing] = useState<FriendItem[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const active = useRef(true), sequence = useRef(0), pending = useRef(false);
  const refresh = useCallback(() => {
    const started = ++sequence.current;
    return Promise.all([api.list('friends'), api.list('incoming'), api.list('outgoing')]).then(([friends, incoming, outgoing]) => {
      if (active.current && started === sequence.current) { setFriends(friends); setIncoming(incoming); setOutgoing(outgoing); setError(''); }
      return { friends, incoming, outgoing };
    }).catch(cause => { if (active.current && started === sequence.current) setError(cause instanceof Error ? cause.message : 'Could not load friendships.'); throw cause; })
      .finally(() => { if (active.current && started === sequence.current) setLoading(false); });
  }, [api]);
  useEffect(() => {
    active.current = true;
    if (accountId) void refresh().catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => { if (accountId && state === 'active') void refresh().catch(() => undefined); });
    return () => { active.current = false; subscription.remove(); };
  }, [accountId, refresh]);
  async function mutate(operation: () => Promise<unknown>) {
    if (pending.current) throw new Error('Wait for the current friendship change to finish.');
    pending.current = true; setBusy(true); sequence.current++;
    try { await operation(); await refresh().catch(() => undefined); }
    catch (cause) {
      await refresh().catch(() => undefined);
      if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500 || cause.code === 'INVALID_RESPONSE')) throw new Error('The change could not be confirmed. Refresh and review before trying again.');
      throw cause;
    } finally { pending.current = false; if (active.current) setBusy(false); }
  }
  return { api, friends, incoming, outgoing, loading, error, busy, refresh,
    send: (accountId: string) => mutate(() => api.send(accountId)),
    respond: (item: FriendItem, action: 'accept' | 'decline' | 'cancel') => mutate(() => api.respond(item, action)),
    remove: (accountId: string) => mutate(() => api.remove(accountId)),
  };
}
const Context = createContext<ReturnType<typeof useFriendshipStore> | null>(null);
export function FriendshipsProvider({ children }: { children: ReactNode }) { const store = useFriendshipStore(); return <Context.Provider value={store}>{children}</Context.Provider>; }
export function useFriendships() { const value = useContext(Context); if (!value) throw new Error('FriendshipsProvider is required'); return value; }
