import { openDatabaseAsync } from 'expo-sqlite';

let databasePromise: ReturnType<typeof openDatabaseAsync> | null = null;
// SQLite creates this file in the app's private storage if it doesn't exist.
export async function openPlaylistDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = openDatabaseAsync('cuevo-playlists.db').then(async database => {
    // Reuse one connection while the app is running. The schema persists across restarts.
    await database.execAsync(`
    CREATE TABLE IF NOT EXISTS cached_playlists (
      account_id TEXT NOT NULL,
      playlist_id TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      server_revision TEXT,
      cached_at TEXT NOT NULL,
      PRIMARY KEY (account_id, playlist_id)
    );
    CREATE TABLE IF NOT EXISTS server_playlist_snapshots (
      account_id TEXT NOT NULL, playlist_id TEXT NOT NULL, snapshot_json TEXT NOT NULL, revision TEXT NOT NULL,
      cached_at TEXT NOT NULL, PRIMARY KEY (account_id, playlist_id)
    );
    CREATE TABLE IF NOT EXISTS playlist_pending_edits (
      account_id TEXT NOT NULL, operation_id TEXT NOT NULL PRIMARY KEY,
      playlist_id TEXT NOT NULL, kind TEXT NOT NULL, song_id TEXT NOT NULL,
      entry_id TEXT, base_revision TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE INDEX IF NOT EXISTS ix_playlist_pending_account ON playlist_pending_edits (account_id, playlist_id, created_at);
    CREATE TABLE IF NOT EXISTS cached_catalog_songs (
      account_id TEXT NOT NULL, song_id TEXT NOT NULL, song_json TEXT NOT NULL,
      PRIMARY KEY (account_id, song_id)
    );
    `);

    return database;
  }).catch(error => { databasePromise = null; throw error; });
  return databasePromise;
}
