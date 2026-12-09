import { createOperationId } from '../api/operationId';
import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlaylistDetails, Playlist } from '../data/mockPlaylists';
import { ApiError } from '../api/client';
import { PlaylistApi, mergePlaylist, type ServerPlaylist, type PlaylistInvitation } from '../api/playlists';
import { loadPlaylistSong, searchPlaylistSongs } from '../api/playlistSongs';
import { getSong } from '../data/songs';
import { addPendingPlaylistEdit, advancePendingBase, cachedKnownSongs, cachedServerPlaylists, clearPendingPlaylistEdits, pendingPlaylistEdits, removePendingPlaylistEdit, removeServerPlaylist, saveKnownSongs, saveServerPlaylist, setPendingEditRequest, setPendingEditStatus, type PendingPlaylistEdit } from '../storage/offlinePlaylists';
import { useAuth } from './AuthContext';

function usePlaylistStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const [snapshots, setSnapshots] = useState<ServerPlaylist[]>([]);
  const [pending, setPending] = useState<PendingPlaylistEdit[]>([]);
  const pendingRef = useRef<PendingPlaylistEdit[]>([]);
  const [offline, setOffline] = useState(false);
  const syncing = useRef(false);
  const current = useRef<ServerPlaylist[]>([]);
  const alive = useRef(true), busy = useRef(false), version = useRef(0);
  const refreshSequence = useRef(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [invitations, setInvitations] = useState<PlaylistInvitation[]>([]);
  const [sentInvitations, setSentInvitations] = useState<Record<string, Record<string, string>>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const request = useCallback(async (...args: Parameters<typeof requestForAccount> extends [string, ...infer Rest] ? Rest : never) => {
    if (!accountId) throw new Error('Sign in to use playlists.');
    return requestForAccount(accountId, ...args);
  }, [accountId, requestForAccount]);
  const api = useMemo(() => new PlaylistApi(request, createOperationId), [request]);
  const store = useCallback((next: ServerPlaylist[]) => { if (!alive.current) return; current.current = next; setSnapshots(next); }, []);
  const storePending = useCallback((next: PendingPlaylistEdit[]) => { if (!alive.current) return; pendingRef.current = next; setPending(next); }, []);
  const observe = useCallback(async (playlist: ServerPlaylist) => {
    version.current++;
    if (alive.current) store(mergePlaylist(current.current, playlist));
    if (accountId) void saveServerPlaylist(accountId, playlist).catch(() => undefined);
    void Promise.all(playlist.entries.map(async entry => {
      if (!getSong(entry.songId)) {
        const song = await loadPlaylistSong(request, entry.songId).catch(() => undefined);
        if (song && accountId) void saveKnownSongs(accountId, [song]).catch(() => undefined);
      }
    }));
    return playlist;
  }, [accountId, request, store]);
  const syncPending = useCallback(async (reviewConflict = false) => {
    if (!accountId || syncing.current || !pendingRef.current.length) return;
    syncing.current = true;
    try {
      for (const playlistId of [...new Set(pendingRef.current.map(edit => edit.playlistId))]) {
        const edits = pendingRef.current.filter(edit => edit.playlistId === playlistId);
        if (!edits.length || (['conflict', 'blocked'].includes(edits[0].status) && !reviewConflict)) continue;
        let latest: ServerPlaylist;
        try { latest = await api.get(playlistId); }
        catch (cause) {
          if (cause instanceof ApiError && cause.status === 0) { setOffline(true); return; }
          if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
            for (const edit of edits) await setPendingEditStatus(accountId, edit.operationId, 'blocked');
            storePending(pendingRef.current.map(edit => edit.playlistId === playlistId ? { ...edit, status: 'blocked' } : edit));
          }
          continue;
        }
        if (!latest.permissions.canEdit) {
          for (const edit of edits) await setPendingEditStatus(accountId, edit.operationId, 'blocked');
          storePending(pendingRef.current.map(edit => edit.playlistId === playlistId ? { ...edit, status: 'blocked' } : edit));
          continue;
        }
        await observe(latest);
        if (latest.revision !== edits[0].baseRevision && edits[0].status !== 'sent' && !reviewConflict) {
          for (const edit of edits) await setPendingEditStatus(accountId, edit.operationId, 'conflict');
          storePending(pendingRef.current.map(edit => edit.playlistId === playlistId ? { ...edit, status: 'conflict' } : edit));
          continue;
        }
        for (const edit of edits) {
          if (!latest.permissions.canEdit) break;
          if (edit.status !== 'sent' && (edit.kind === 'add' && latest.entries.some(entry => entry.songId === edit.songId)
            || edit.kind === 'remove' && !latest.entries.some(entry => entry.id === edit.entryId))) {
            await setPendingEditStatus(accountId, edit.operationId, 'conflict');
            storePending(pendingRef.current.map(item => item.operationId === edit.operationId ? { ...item, status: 'conflict' } : item));
            break;
          }
          try {
            const expectedRevision = edit.status === 'sent' ? edit.baseRevision : latest.revision;
            if (edit.status !== 'sent') {
              await setPendingEditRequest(accountId, edit.operationId, expectedRevision);
              storePending(pendingRef.current.map(item => item.operationId === edit.operationId ? { ...item, status: 'sent', baseRevision: expectedRevision } : item));
            }
            latest = edit.kind === 'add'
              ? await api.replayAdd(latest, edit.songId, expectedRevision, edit.operationId)
              : await api.replayRemove(latest, edit.entryId!, expectedRevision, edit.operationId);
            await removePendingPlaylistEdit(accountId, edit.operationId);
            storePending(pendingRef.current.filter(item => item.operationId !== edit.operationId));
            await advancePendingBase(accountId, playlistId, latest.revision);
            storePending(pendingRef.current.map(item => item.playlistId === playlistId && item.status === 'pending' ? { ...item, baseRevision: latest.revision } : item));
            await observe(latest);
          } catch (cause) {
            // The request may have committed. Keep the same operation ID and exact revision for recovery.
            const status = cause instanceof ApiError && [403, 404].includes(cause.status) ? 'blocked' : cause instanceof ApiError && cause.code === 'REVISION_CONFLICT' ? 'conflict' : 'sent';
            await setPendingEditStatus(accountId, edit.operationId, status);
            storePending(pendingRef.current.map(item => item.operationId === edit.operationId ? { ...item, status } : item));
            if (cause instanceof ApiError && cause.status === 0) setOffline(true);
            break;
          }
        }
      }
    } finally { syncing.current = false; }
  }, [accountId, api, observe, storePending]);
  const refresh = useCallback(() => {
    const started = version.current, sequence = ++refreshSequence.current;
    const isCurrent = () => alive.current && sequence === refreshSequence.current;
    return api.list().then(next => {
      if (!isCurrent()) return;
      if (version.current === started) store(next);
      setOffline(false);
      setError('');
      if (accountId) void Promise.all(next.map(item => saveServerPlaylist(accountId, item))).catch(() => undefined);
      void syncPending();
      const missing = [...new Set(next.flatMap(playlist => playlist.entries.map(entry => entry.songId)))]
        .filter(id => !getSong(id));
      if (missing.length) {
        void Promise.allSettled(missing.map(id => loadPlaylistSong(request, id))).then(results => {
          const found = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
          if (accountId && found.length) void saveKnownSongs(accountId, found).catch(() => undefined);
          if (isCurrent() && current.current === next) store([...next]);
        });
      }
    }).catch(cause => { if (isCurrent()) { setError(cause instanceof Error ? cause.message : 'Could not load playlists.'); if (cause instanceof ApiError && cause.status === 0) setOffline(true); } })
      .finally(() => { if (isCurrent()) setLoading(false); });
  }, [accountId, api, request, store, syncPending]);
  useEffect(() => {
    alive.current = true;
    if (accountId) void Promise.all([cachedServerPlaylists(accountId), pendingPlaylistEdits(accountId), cachedKnownSongs(accountId, '')]).then(([cached, edits]) => {
      if (!alive.current) return;
      if (!current.current.length && cached.length) store(cached);
      storePending(edits);
      void refresh();
    }).catch(() => { void refresh(); });
    else void refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { alive.current = false; subscription.remove(); };
  }, [accountId, refresh, store, storePending]);
  useEffect(() => {
    let active = true;
    const ids = [...new Set([...snapshots.flatMap(item => [item.ownerAccountId, ...item.collaboratorIds]), ...invitations.map(item => item.inviterAccountId)])].filter(id => id !== accountId && !names[id]);
    if (ids.length) void Promise.all(ids.map(async id => {
      try { const profile = await request(`/api/v1/profiles/${id}`) as { displayName?: string }; return typeof profile.displayName === 'string' ? [id, profile.displayName] : null; }
      catch { return null; }
    })).then(values => { const resolved = values.filter((value): value is string[] => value !== null); if (active && resolved.length) setNames(current => ({ ...current, ...Object.fromEntries(resolved) })); });
    return () => { active = false; };
  }, [snapshots, invitations, accountId, names, request]);
  const loadPlaylist = useCallback(async (id: string) => {
    try { const result = await observe(await api.get(id)); setOffline(false); if (pendingRef.current.some(edit => edit.playlistId === id)) void syncPending(); return result; }
    catch (cause) {
      if (cause instanceof ApiError && cause.status === 0) {
        setOffline(true);
        const cached = current.current.find(item => item.id === id) ?? (accountId ? (await cachedServerPlaylists(accountId)).find(item => item.id === id) : undefined);
        if (cached) { store(mergePlaylist(current.current, cached)); return cached; }
      }
      if (cause instanceof ApiError && cause.status === 404) { version.current++; store(current.current.filter(item => item.id !== id)); if (accountId) void removeServerPlaylist(accountId, id); }
      throw cause;
    }
  }, [accountId, api, observe, store, syncPending]);
  async function mutate(id: string, operation: (playlist: ServerPlaylist) => Promise<ServerPlaylist | void>) {
    if (busy.current) throw new Error('Wait for the current playlist change to finish.');
    const playlist = current.current.find(item => item.id === id);
    if (!playlist) throw new Error('Open the playlist again before editing.');
    busy.current = true;
    try { const result = await operation(playlist); if (result) await observe(result); }
    catch (cause) {
      // Reauthorize/refresh after a conflict or ambiguous result. Never repeat the write.
      await loadPlaylist(id).catch(() => undefined);
      if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500 || cause.code === 'INVALID_RESPONSE')) throw new Error('The change could not be confirmed. Check the refreshed playlist before trying again.');
      if (cause instanceof ApiError && cause.code === 'REVISION_CONFLICT') throw new Error('This playlist changed. The latest version is loaded; review your change and try again.');
      throw cause;
    } finally { busy.current = false; }
  }
  const playlists: Playlist[] = snapshots.map(item => ({ id: item.id, name: item.name, description: item.description,
    creatorId: item.ownerAccountId === accountId ? 'self' : item.ownerAccountId, ownerName: item.ownerAccountId === accountId ? 'You' : names[item.ownerAccountId],
    collaboratorIds: item.collaboratorIds.map(id => id === accountId ? 'self' : id), private: item.visibility === 'private', editPolicy: item.editPolicy,
    permissions: item.permissions, songIds: pending.filter(edit => edit.playlistId === item.id).reduce((songIds, edit) =>
      edit.kind === 'add' ? songIds.includes(edit.songId) ? songIds : [...songIds, edit.songId] : songIds.filter(songId => songId !== edit.songId), item.entries.map(entry => entry.songId)) }));
  const searchPlaylists = useCallback(async (query: string) => {
    if (offline) return current.current.filter(item => item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(item => item.id);
    const result = await api.list(query);
    await Promise.all(result.map(observe));
    return result.map(item => item.id);
  }, [api, observe, offline]);
  const loadInvitations = useCallback(async () => { const next = await api.invitations(); if (alive.current) setInvitations(next); return next; }, [api]);
  const loadOutgoing = useCallback(async (id: string) => { const next = await api.outgoing(id); if (alive.current) setSentInvitations(current => ({ ...current, [id]: Object.fromEntries(next.map(item => [item.inviteeAccountId, item.id])) })); return next; }, [api]);
  const searchSongs = useCallback(async (query: string, cursor?: string) => {
    if (!accountId) throw new Error('Sign in to search songs.');
    if (offline) return { items: await cachedKnownSongs(accountId, query), nextCursor: null };
    try {
      const result = await searchPlaylistSongs(request, query, cursor);
      await saveKnownSongs(accountId, result.items).catch(() => undefined);
      return result;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 0) { setOffline(true); return { items: await cachedKnownSongs(accountId, query), nextCursor: null }; }
      throw cause;
    }
  }, [accountId, offline, request]);
  async function queueEdit(id: string, songId: string, kind: 'add' | 'remove') {
    if (!accountId) throw new Error('Sign in to edit playlists.');
    const playlist = current.current.find(item => item.id === id);
    if (!playlist?.permissions.canEdit) throw new Error('This playlist cannot be edited from the saved copy.');
    const existing = pendingRef.current.filter(item => item.playlistId === id);
    if (kind === 'remove') {
      const add = existing.find(item => item.songId === songId && item.kind === 'add' && item.status === 'pending');
      if (add) {
        await removePendingPlaylistEdit(accountId, add.operationId);
        storePending(pendingRef.current.filter(item => item.operationId !== add.operationId));
        return;
      }
    }
    if (existing.some(item => item.songId === songId)) throw new Error('This song already has a pending change.');
    const entryId = kind === 'remove' ? playlist.entries.find(item => item.songId === songId)?.id : null;
    if (kind === 'remove' && !entryId) throw new Error('This song is not in the saved playlist.');
    if (kind === 'add' && (!getSong(songId) || playlist.entries.some(item => item.songId === songId))) throw new Error('Only previously loaded catalog songs can be added offline.');
    const edit: PendingPlaylistEdit = { accountId, operationId: createOperationId(), playlistId: id, kind, songId, entryId: entryId ?? null,
      baseRevision: playlist.revision, createdAt: new Date().toISOString(), status: 'pending' };
    await addPendingPlaylistEdit(edit);
    storePending([...pendingRef.current, edit]);
  }
  async function discardPending(id: string) {
    if (!accountId) return;
    await clearPendingPlaylistEdits(accountId, id);
    storePending(pendingRef.current.filter(item => item.playlistId !== id));
  }
  return {
    playlists, loading, error, offline, pending, refresh, loadPlaylist, invitations, sentInvitations, names, searchPlaylists,
    syncPending, discardPending,
    createPlaylist: async (name: string) => {
      if (busy.current) throw new Error('Wait for the current playlist change to finish.');
      busy.current = true;
      try { return (await observe(await api.create(name))).id; } catch (cause) { if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500 || cause.code === 'INVALID_RESPONSE')) { await refresh(); throw new Error('Creation could not be confirmed. Check your playlists before creating another one.'); } throw cause; } finally { busy.current = false; }
    },
    editPlaylist: (id: string, details: PlaylistDetails) => mutate(id, playlist => api.update(playlist, { name: details.name.trim(), description: details.description.trim(), visibility: details.private ? 'private' : 'public', editPolicy: details.editPolicy })),
    addSong: (id: string, songId: string) => offline || pendingRef.current.some(item => item.playlistId === id)
      ? queueEdit(id, songId, 'add') : mutate(id, playlist => api.add(playlist, songId)),
    removeSong: (id: string, songId: string) => offline || pendingRef.current.some(item => item.playlistId === id)
      ? queueEdit(id, songId, 'remove') : mutate(id, playlist => api.remove(playlist, songId)),
    moveSong: (id: string, songId: string, direction: -1 | 1) => {
      if (offline || pendingRef.current.some(item => item.playlistId === id)) return Promise.reject(new Error('Reordering needs an online playlist with no pending edits.'));
      return mutate(id, playlist => api.move(playlist, songId, direction));
    },
    deletePlaylist: (id: string) => mutate(id, async playlist => { await api.delete(playlist); version.current++; store(current.current.filter(item => item.id !== id)); }),
    invite: (id: string, recipientId: string) => mutate(id, async playlist => { const result = await api.invite(playlist, recipientId); if (alive.current) setSentInvitations(current => ({ ...current, [id]: { ...current[id], [recipientId]: result.id } })); await loadPlaylist(id); }),
    revoke: (id: string, invitationId: string) => mutate(id, async playlist => { await api.revoke(playlist, invitationId); if (alive.current) setSentInvitations(current => ({ ...current, [id]: Object.fromEntries(Object.entries(current[id] ?? {}).filter(([, value]) => value !== invitationId)) })); await loadPlaylist(id); }),
    loadInvitations, loadOutgoing,
    respondInvitation: async (invitation: PlaylistInvitation, response: 'accepted' | 'declined') => {
      if (busy.current) throw new Error('Wait for the current playlist change to finish.');
      busy.current = true;
      try {
        await api.respond(invitation, response);
        if (alive.current) setInvitations(current => current.filter(item => item.id !== invitation.id));
        await refresh();
      } catch (cause) { await loadInvitations().catch(() => undefined); throw cause; }
      finally { busy.current = false; }
    },
    searchSongs,
    request,
  };
}
const PlaylistsContext = createContext<ReturnType<typeof usePlaylistStore> | null>(null);
export function PlaylistsProvider({ children }: { children: ReactNode }) { const store = usePlaylistStore(); return <PlaylistsContext.Provider value={store}>{children}</PlaylistsContext.Provider>; }
export function usePlaylists() { const value = useContext(PlaylistsContext); if (!value) throw new Error('PlaylistsProvider is required'); return value; }
