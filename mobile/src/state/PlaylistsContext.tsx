import { createOperationId } from '../api/operationId';
import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlaylistDetails, Playlist } from '../data/mockPlaylists';
import { ApiError } from '../api/client';
import { PlaylistApi, mergePlaylist, type ServerPlaylist, type PlaylistInvitation } from '../api/playlists';
import { loadPlaylistSong, searchPlaylistSongs } from '../api/playlistSongs';
import { getSong } from '../data/songs';
import { useAuth } from './AuthContext';

function usePlaylistStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const [snapshots, setSnapshots] = useState<ServerPlaylist[]>([]);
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
  const observe = useCallback(async (playlist: ServerPlaylist) => {
    version.current++;
    await Promise.all(playlist.entries.map(async entry => { if (!getSong(entry.songId)) await loadPlaylistSong(request, entry.songId).catch(() => undefined); }));
    if (alive.current) store(mergePlaylist(current.current, playlist));
    return playlist;
  }, [request, store]);
  const refresh = useCallback(() => {
    const started = version.current, sequence = ++refreshSequence.current;
    const isCurrent = () => alive.current && sequence === refreshSequence.current;
    return api.list().then(next => {
      if (!isCurrent()) return;
      if (version.current === started) store(next);
      setError('');
      const missing = [...new Set(next.flatMap(playlist => playlist.entries.map(entry => entry.songId)))]
        .filter(id => !getSong(id));
      if (missing.length) {
        void Promise.allSettled(missing.map(id => loadPlaylistSong(request, id))).then(() => {
          if (isCurrent() && current.current === next) store([...next]);
        });
      }
    }).catch(cause => { if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Could not load playlists.'); })
      .finally(() => { if (isCurrent()) setLoading(false); });
  }, [api, request, store]);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { alive.current = false; subscription.remove(); };
  }, [refresh]);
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
    try { return await observe(await api.get(id)); }
    catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) { version.current++; store(current.current.filter(item => item.id !== id)); }
      throw cause;
    }
  }, [api, observe, store]);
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
    permissions: item.permissions, songIds: item.entries.map(entry => entry.songId) }));
  const searchPlaylists = useCallback(async (query: string) => {
    const result = await api.list(query);
    await Promise.all(result.map(observe));
    return result.map(item => item.id);
  }, [api, observe]);
  const loadInvitations = useCallback(async () => { const next = await api.invitations(); if (alive.current) setInvitations(next); return next; }, [api]);
  const loadOutgoing = useCallback(async (id: string) => { const next = await api.outgoing(id); if (alive.current) setSentInvitations(current => ({ ...current, [id]: Object.fromEntries(next.map(item => [item.inviteeAccountId, item.id])) })); return next; }, [api]);
  const searchSongs = useCallback((query: string, cursor?: string) => searchPlaylistSongs(request, query, cursor), [request]);
  return {
    playlists, loading, error, refresh, loadPlaylist, invitations, sentInvitations, names, searchPlaylists,
    createPlaylist: async (name: string) => {
      if (busy.current) throw new Error('Wait for the current playlist change to finish.');
      busy.current = true;
      try { return (await observe(await api.create(name))).id; } catch (cause) { if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500 || cause.code === 'INVALID_RESPONSE')) { await refresh(); throw new Error('Creation could not be confirmed. Check your playlists before creating another one.'); } throw cause; } finally { busy.current = false; }
    },
    editPlaylist: (id: string, details: PlaylistDetails) => mutate(id, playlist => api.update(playlist, { name: details.name.trim(), description: details.description.trim(), visibility: details.private ? 'private' : 'public', editPolicy: details.editPolicy })),
    addSong: (id: string, songId: string) => mutate(id, playlist => api.add(playlist, songId)),
    removeSong: (id: string, songId: string) => mutate(id, playlist => api.remove(playlist, songId)),
    moveSong: (id: string, songId: string, direction: -1 | 1) => mutate(id, playlist => api.move(playlist, songId, direction)),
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
