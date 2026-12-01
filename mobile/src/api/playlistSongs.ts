import { songs, registerPlaylistSong, type Song } from '../data/songs';
import { isUuid, type PlaylistRequest } from './playlists';

export function parsePlaylistSong(value: unknown): Song {
  const data = value as { id?: unknown; title?: unknown; artist?: unknown; album?: unknown; durationMs?: unknown; genres?: unknown; releaseDate?: unknown; sources?: unknown } | null;
  if (!data || !isUuid(data.id) || typeof data.title !== 'string' || typeof data.artist !== 'string' || !Number.isInteger(data.durationMs) || Number(data.durationMs) < 0 || !Array.isArray(data.genres) || !data.genres.every(genre => typeof genre === 'string') || !Array.isArray(data.sources)) throw new Error('The service returned an invalid song.');
  const sources = data.sources.filter(item => item && typeof item === 'object') as { providerName?: string; providerTrackId?: string; referenceUrl?: string; retrievedOn?: string }[];
  const source = sources.find(item => item && typeof item === 'object' && typeof item.providerName === 'string' && typeof item.providerTrackId === 'string') as { providerName: string; providerTrackId: string; referenceUrl?: string; retrievedOn?: string } | undefined;
  // Provider identity may select bundled artwork; never infer a server ID from a title.
  const local = songs.find(song => sources.some((item: { providerName?: string; providerTrackId?: string }) => item.providerName === song.source.provider && item.providerTrackId === song.source.trackId));
  const durationMs = Number(data.durationMs);
  return { id: data.id, title: data.title, artist: data.artist, album: typeof data.album === 'string' ? data.album : '', durationMs,
    duration: `${Math.floor(durationMs / 60000)}:${String(Math.floor(durationMs / 1000) % 60).padStart(2, '0')}`, genre: data.genres[0] ?? '', genres: data.genres,
    releaseDate: typeof data.releaseDate === 'string' ? data.releaseDate : '', coverFile: local?.coverFile ?? '', artworkUrl: local?.artworkUrl ?? '',
    cover: local?.cover ?? require('../../assets/avatars/cuevo-mascot.png'),
    source: { provider: source?.providerName ?? '', trackId: source?.providerTrackId ?? '', url: source?.referenceUrl ?? '', retrievedOn: source?.retrievedOn ?? '' } };
}
export async function loadPlaylistSong(request: PlaylistRequest, id: string) {
  if (!isUuid(id)) throw new Error('This song is unavailable.');
  const song = parsePlaylistSong(await request(`/api/v1/songs/${encodeURIComponent(id)}`));
  if (song.id !== id) throw new Error('The service returned the wrong song.');
  registerPlaylistSong(song); return song;
}
export async function searchPlaylistSongs(request: PlaylistRequest, query: string, cursor?: string) {
  const data = await request(`/api/v1/songs?q=${encodeURIComponent(query)}&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`) as { items?: unknown[]; nextCursor?: string | null };
  if (!data || !Array.isArray(data.items) || (data.nextCursor !== null && (typeof data.nextCursor !== 'string' || !data.nextCursor))) throw new Error('Song search is unavailable.');
  const results = data.items.map(parsePlaylistSong); results.forEach(registerPlaylistSong);
  return { items: results, nextCursor: data.nextCursor };
}
