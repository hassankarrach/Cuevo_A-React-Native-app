import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { createOperationId } from '../api/operationId';
import { useAuth } from './AuthContext';
import { ApiError, getClientMetadata } from '../api/client';
import { mergeServerRoom, parseServerRoom, type ServerRoom } from '../api/serverRooms';
import { RoomApi, type RoomDetails, type RoomInvitation } from '../api/roomLifecycle';

type RoomAction = 'room.create' | 'room.view' | 'room.join' | 'room.leave' | 'room.end'
  | 'room.invite' | 'room.revoke_invitation' | 'room.respond_invitation'
  | 'room.redeem_join_code' | 'room.rotate_join_code';

function useRoomStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const [rooms, setRooms] = useState<Record<string, ServerRoom>>({});
  const snapshot = useRef<Record<string, ServerRoom>>({});
  const alive = useRef(true), version = useRef(0), refreshSequence = useRef(0), pending = useRef(false);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [invitations, setInvitations] = useState<RoomInvitation[]>([]);
  const [sentInvitations, setSentInvitations] = useState<Record<string, Record<string, string>>>({});
  const request = useCallback((...args: Parameters<RoomApiRequest>) => {
    if (!accountId) return Promise.reject(new Error('Sign in to use rooms.'));
    return requestForAccount(accountId, ...args);
  }, [accountId, requestForAccount]);
  const recordAction = useCallback((actionName: RoomAction) => {
    const metadata = getClientMetadata();
    if (metadata.platform === 'unknown') return;
    // Reporting is best effort and must not change the result of a room action.
    void request('/api/v1/actions', { method: 'POST', body: { actionName, ...metadata } }).catch(() => undefined);
  }, [request]);
  const api = useMemo(() => new RoomApi(request, createOperationId), [request]);
  const store = useCallback((next: Record<string, ServerRoom>) => { if (alive.current) { snapshot.current = next; setRooms(next); } }, []);
  const observe = useCallback((value: unknown) => {
    // Shared callers can offer other resources; only valid room snapshots enter this store.
    try { const room = parseServerRoom(value); version.current++; store(mergeServerRoom(snapshot.current, room)); } catch { /* Ignore non-room resources. */ }
  }, [store]);
  const forget = useCallback((id: string) => { version.current++; const next = { ...snapshot.current }; delete next[id]; store(next); }, [store]);
  const getRooms = useCallback(() => Object.values(snapshot.current), []);
  const refresh = useCallback(() => {
    const sequence = ++refreshSequence.current, started = version.current;
    const current = () => alive.current && sequence === refreshSequence.current;
    return api.list().then(result => {
      if (current() && version.current === started) store(Object.fromEntries(result.map(room => [room.id, room])));
      if (current()) setError('');
    }).catch(cause => { if (current()) setError(cause instanceof Error ? cause.message : 'Could not load rooms.'); })
      .finally(() => { if (current()) setLoading(false); });
  }, [api, store]);
  useEffect(() => {
    alive.current = true;
    if (accountId) void refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active' && accountId) void refresh(); });
    return () => { alive.current = false; subscription.remove(); };
  }, [accountId, refresh]);
  const loadRoom = useCallback(async (id: string) => {
    try { const room = await api.get(id); observe(room); return room; }
    catch (cause) { if (cause instanceof ApiError && cause.status === 404) forget(id); throw cause; }
  }, [api, observe, forget]);
  const searchRooms = useCallback(async (query: string, genre = '') => { const result = await api.list(query, genre); result.forEach(observe); return result.map(room => room.id); }, [api, observe]);
  const loadInvitations = useCallback(async () => { const result = await api.invitations(); if (alive.current) setInvitations(result); return result; }, [api]);
  const loadOutgoing = useCallback(async (id: string) => { const next = await api.outgoing(id); if (alive.current) setSentInvitations(current => ({ ...current, [id]: Object.fromEntries(next.map(item => [item.inviteeAccountId, item.id])) })); return next; }, [api]);
  const loadGenres = useCallback(() => api.genres(), [api]);
  async function run<T>(operation: () => Promise<T>, roomId?: string): Promise<T> {
    if (pending.current) throw new Error('Wait for the current room change to finish.');
    pending.current = true; setBusy(true); version.current++;
    try { return await operation(); }
    catch (cause) {
      if (roomId) await loadRoom(roomId).catch(() => undefined); else await refresh();
      if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500 || cause.code === 'INVALID_RESPONSE')) throw new Error('The change could not be confirmed. Refresh and review before trying again.');
      if (cause instanceof ApiError && cause.code === 'REVISION_CONFLICT') throw new Error('This room changed. Refresh and review your change before trying again.');
      throw cause;
    } finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  const currentRoom = (id: string) => { const room = snapshot.current[id]; if (!room) throw new Error('Open the room again before making changes.'); return room; };
  async function mutate(id: string, operation: (room: ServerRoom) => Promise<ServerRoom>, reviewedRevision?: string, actionName?: RoomAction) {
    return run(async () => {
      const room = currentRoom(id);
      if (reviewedRevision && room.revision !== reviewedRevision) throw new Error('This room changed. Refresh and review before trying again.');
      const result = await operation(room);
      observe(result);
      if (actionName) recordAction(actionName);
      return result;
    }, id);
  }
  return {
    rooms, getRooms, observe, forget, loading, error, busy, refresh, loadRoom, searchRooms, request, recordAction, loadGenres,
    createRoom: (name: string, visibility: 'public' | 'private', genre?: string | null) => run(async () => { const room = await api.create(name, visibility, genre); observe(room); recordAction('room.create'); return room.id; }),
    joinByCode: (code: string) => run(async () => { const room = await api.redeem(code); observe(room); recordAction('room.redeem_join_code'); return room; }),
    join: (id: string, revision?: string) => mutate(id, room => api.join(room), revision, 'room.join'),
    leave: (id: string, revision?: string) => mutate(id, room => api.leave(room), revision, 'room.leave'),
    end: (id: string, revision?: string) => mutate(id, room => api.end(room), revision, 'room.end'),
    update: (id: string, details: RoomDetails, revision?: string) => mutate(id, room => api.update(room, details), revision),
    invitations, loadInvitations, sentInvitations, loadOutgoing,
    invite: (id: string, recipientId: string) => run(async () => {
      const result = await api.invite(currentRoom(id), recipientId);
      recordAction('room.invite');
      if (alive.current) setSentInvitations(current => ({ ...current, [id]: { ...current[id], [recipientId]: result.id } }));
      await loadRoom(id); return result;
    }, id),
    revoke: (id: string, invitationId: string) => run(async () => {
      const result = await api.revoke(currentRoom(id), invitationId);
      recordAction('room.revoke_invitation');
      if (alive.current) setSentInvitations(current => ({ ...current, [id]: Object.fromEntries(Object.entries(current[id] ?? {}).filter(([, value]) => value !== invitationId)) }));
      await loadRoom(id); return result;
    }, id),
    respondInvitation: (invitation: RoomInvitation, response: 'accepted' | 'declined') => run(async () => {
      try {
        await api.respond(invitation, response);
        recordAction('room.respond_invitation');
        if (alive.current) setInvitations(current => current.filter(item => item.id !== invitation.id));
        await refresh();
      } catch (cause) { await loadInvitations().catch(() => undefined); throw cause; }
    }),
    enableDiscovery: (id: string) => run(() => api.enableDiscovery(currentRoom(id)), id),
    disableDiscovery: (id: string) => run(() => api.disableDiscovery(currentRoom(id)), id),
    rotateCode: (id: string) => run(async () => { const result = await api.rotateCode(currentRoom(id)); recordAction('room.rotate_join_code'); await loadRoom(id); return result; }, id),
    revokeCode: (id: string) => run(async () => { await api.revokeCode(currentRoom(id)); await loadRoom(id); }, id),
  };
}
type RoomApiRequest = import('../api/roomLifecycle').RoomRequest;
const Context = createContext<ReturnType<typeof useRoomStore> | null>(null);
export function ServerRoomsProvider({ children }: { children: ReactNode }) { const value = useRoomStore(); return <Context.Provider value={value}>{children}</Context.Provider>; }
export function useServerRooms() { const value = useContext(Context); if (!value) throw new Error('ServerRoomsProvider is required'); return value; }
