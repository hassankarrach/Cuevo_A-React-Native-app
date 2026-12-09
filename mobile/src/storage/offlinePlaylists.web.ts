import type { ServerPlaylist } from '../api/playlists';
import type { Song } from '../data/songs';

export type PendingPlaylistEdit = {
  accountId: string; operationId: string; playlistId: string; kind: 'add' | 'remove';
  songId: string; entryId: string | null; baseRevision: string;
  createdAt: string; status: 'pending' | 'sent' | 'conflict' | 'blocked';
};

// The offline bonus is native-only. Browser playlists still use the online API.
export async function saveServerPlaylist(_accountId: string, _playlist: ServerPlaylist) {}
export async function cachedServerPlaylists(_accountId: string): Promise<ServerPlaylist[]> { return []; }
export async function removeServerPlaylist(_accountId: string, _playlistId: string) {}
export async function saveKnownSongs(_accountId: string, _songs: Song[]) {}
export async function cachedKnownSongs(_accountId: string, _query: string): Promise<Song[]> { return []; }
export async function pendingPlaylistEdits(_accountId: string): Promise<PendingPlaylistEdit[]> { return []; }
export async function addPendingPlaylistEdit(_edit: PendingPlaylistEdit) { throw new Error('Offline playlist editing is available in the mobile app.'); }
export async function setPendingEditStatus(_accountId: string, _operationId: string, _status: PendingPlaylistEdit['status']) {}
export async function setPendingEditRequest(_accountId: string, _operationId: string, _revision: string) {}
export async function advancePendingBase(_accountId: string, _playlistId: string, _revision: string) {}
export async function removePendingPlaylistEdit(_accountId: string, _operationId: string) {}
export async function clearPendingPlaylistEdits(_accountId: string, _playlistId: string) {}
export async function clearOfflineAccount(_accountId: string) {}
