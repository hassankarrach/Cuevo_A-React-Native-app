import type { ServerPlaylist } from '../api/playlists';
import { parsePlaylist, isUuid } from '../api/playlists';
import type { Song } from '../data/songs';
import { registerPlaylistSong } from '../data/songs';
import { openPlaylistDatabase } from './database';

export type PendingPlaylistEdit = {
  accountId: string; operationId: string; playlistId: string; kind: 'add' | 'remove';
  songId: string; entryId: string | null; baseRevision: string;
  createdAt: string; status: 'pending' | 'sent' | 'conflict' | 'blocked';
};

export async function saveServerPlaylist(accountId: string, playlist: ServerPlaylist) {
  const db = await openPlaylistDatabase();
  await db.runAsync(`INSERT INTO server_playlist_snapshots (account_id, playlist_id, snapshot_json, revision, cached_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (account_id, playlist_id) DO UPDATE SET
      snapshot_json = excluded.snapshot_json, revision = excluded.revision, cached_at = excluded.cached_at
    WHERE CAST(excluded.revision AS INTEGER) >= CAST(server_playlist_snapshots.revision AS INTEGER)`,
    accountId, playlist.id, JSON.stringify(playlist), playlist.revision, new Date().toISOString());
}
export async function cachedServerPlaylists(accountId: string): Promise<ServerPlaylist[]> {
  const db = await openPlaylistDatabase();
  const rows = await db.getAllAsync<{ snapshot_json: string }>('SELECT snapshot_json FROM server_playlist_snapshots WHERE account_id = ? ORDER BY cached_at DESC', accountId);
  return rows.flatMap(row => { try { return [parsePlaylist(JSON.parse(row.snapshot_json))]; } catch { return []; } });
}
export async function removeServerPlaylist(accountId: string, playlistId: string) {
  const db = await openPlaylistDatabase();
  await db.runAsync('DELETE FROM server_playlist_snapshots WHERE account_id = ? AND playlist_id = ?', accountId, playlistId);
}
export async function saveKnownSongs(accountId: string, songs: Song[]) {
  const db = await openPlaylistDatabase();
  for (const song of songs) {
    if (!isUuid(song.id)) continue;
    await db.runAsync('INSERT OR REPLACE INTO cached_catalog_songs (account_id, song_id, song_json) VALUES (?, ?, ?)', accountId, song.id, JSON.stringify(song));
  }
}
export async function cachedKnownSongs(accountId: string, query: string): Promise<Song[]> {
  const db = await openPlaylistDatabase();
  const rows = await db.getAllAsync<{ song_json: string }>('SELECT song_json FROM cached_catalog_songs WHERE account_id = ?', accountId);
  const results = rows.flatMap(row => { try { const song = JSON.parse(row.song_json) as Song; return isUuid(song.id) && typeof song.title === 'string' && typeof song.artist === 'string' ? [song] : []; } catch { return []; } });
  results.forEach(registerPlaylistSong);
  const term = query.trim().toLocaleLowerCase();
  return results.filter(song => `${song.title} ${song.artist} ${song.album}`.toLocaleLowerCase().includes(term)).slice(0, 50);
}
export async function pendingPlaylistEdits(accountId: string): Promise<PendingPlaylistEdit[]> {
  const db = await openPlaylistDatabase();
  return db.getAllAsync<PendingPlaylistEdit>(`SELECT account_id AS accountId, operation_id AS operationId, playlist_id AS playlistId,
    kind, song_id AS songId, entry_id AS entryId, base_revision AS baseRevision, created_at AS createdAt, status
    FROM playlist_pending_edits WHERE account_id = ? ORDER BY created_at, operation_id`, accountId);
}
export async function addPendingPlaylistEdit(edit: PendingPlaylistEdit) {
  const db = await openPlaylistDatabase();
  await db.runAsync(`INSERT INTO playlist_pending_edits
    (account_id, operation_id, playlist_id, kind, song_id, entry_id, base_revision, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, edit.accountId, edit.operationId, edit.playlistId, edit.kind,
    edit.songId, edit.entryId, edit.baseRevision, edit.createdAt, edit.status);
}
export async function setPendingEditStatus(accountId: string, operationId: string, status: PendingPlaylistEdit['status']) {
  const db = await openPlaylistDatabase();
  await db.runAsync('UPDATE playlist_pending_edits SET status = ? WHERE account_id = ? AND operation_id = ?', status, accountId, operationId);
}
export async function setPendingEditRequest(accountId: string, operationId: string, revision: string) {
  const db = await openPlaylistDatabase();
  await db.runAsync('UPDATE playlist_pending_edits SET base_revision = ?, status = ? WHERE account_id = ? AND operation_id = ?', revision, 'sent', accountId, operationId);
}
export async function advancePendingBase(accountId: string, playlistId: string, revision: string) {
  const db = await openPlaylistDatabase();
  await db.runAsync("UPDATE playlist_pending_edits SET base_revision = ? WHERE account_id = ? AND playlist_id = ? AND status = 'pending'", revision, accountId, playlistId);
}
export async function removePendingPlaylistEdit(accountId: string, operationId: string) {
  const db = await openPlaylistDatabase();
  await db.runAsync('DELETE FROM playlist_pending_edits WHERE account_id = ? AND operation_id = ?', accountId, operationId);
}
export async function clearPendingPlaylistEdits(accountId: string, playlistId: string) {
  const db = await openPlaylistDatabase();
  await db.runAsync('DELETE FROM playlist_pending_edits WHERE account_id = ? AND playlist_id = ?', accountId, playlistId);
}
export async function clearOfflineAccount(accountId: string) {
  const db = await openPlaylistDatabase();
  await db.withExclusiveTransactionAsync(async txn => {
    await txn.runAsync('DELETE FROM playlist_pending_edits WHERE account_id = ?', accountId);
    await txn.runAsync('DELETE FROM server_playlist_snapshots WHERE account_id = ?', accountId);
    await txn.runAsync('DELETE FROM cached_catalog_songs WHERE account_id = ?', accountId);
  });
}
