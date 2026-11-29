import type { Tool } from './assistant';

export type SongInfo = { id: string; title: string; artist: string; album: string; genres: string[] };
export type ProfileInfo = { id: string; displayName: string; username: string };
export type PlaylistInfo = { id: string; name: string; description: string; songIds: string[] };
export type Cards = { roomIds: string[]; playlistIds: string[]; songIds: string[]; profileIds: string[] };
export const emptyCards = (): Cards => ({ roomIds: [], playlistIds: [], songIds: [], profileIds: [] });
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function createLibraryTools(getSongs: () => SongInfo[], getProfiles: () => ProfileInfo[], getPlaylists: () => PlaylistInfo[]): Tool[] {
  const search = (name: string, description: string, getItems: () => Record<string, unknown>[], keywords: (item: Record<string, unknown>) => string): Tool => ({
    declaration: { name, description, parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' }, limit: { type: 'INTEGER', minimum: 1, maximum: 12 } } } },
    async execute(args) {
      if (Object.keys(args).some(key => !['query', 'limit'].includes(key)) || (args.query !== undefined && typeof args.query !== 'string') || (args.limit !== undefined && (!Number.isInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 12))) return { error: 'Invalid search arguments.' };
      const terms = normalize(String(args.query ?? '')).split(/\s+/).filter(Boolean);
      const matches = getItems().filter(item => terms.every(term => normalize(keywords(item)).includes(term)));
      return { items: matches.slice(0, Number(args.limit ?? 8)), total: matches.length, scope: 'available_app_snapshot' };
    },
  });
  return [
    search('search_songs', 'Find catalog songs by title, artist, album or genre. Lookup only; call show_cards separately when the user wants song cards.', () => getSongs().map(({ id, title, artist, album, genres }) => ({ id, title, artist, album, genres })), item => `${item.title} ${item.artist} ${item.album} ${(item.genres as string[]).join(' ')}`),
    search('search_profiles', 'Find profiles by display name or username in the available app snapshot. Lookup only; call show_cards separately to display profile cards.', () => getProfiles().map(({ id, displayName, username }) => ({ id, displayName, username })), item => `${item.displayName} ${item.username}`),
    {
      declaration: { name: 'get_playlist_details', description: 'Read an accessible playlist description and its actual songs. Use for follow-up explanations and track-list questions. This does not display cards. Paginate with offset when there are more songs.', parameters: { type: 'OBJECT', properties: { playlistId: { type: 'STRING' }, offset: { type: 'INTEGER', minimum: 0 }, limit: { type: 'INTEGER', minimum: 1, maximum: 20 } }, required: ['playlistId'] } },
      async execute(args) {
        if (Object.keys(args).some(key => !['playlistId', 'offset', 'limit'].includes(key)) || typeof args.playlistId !== 'string' || (args.offset !== undefined && (!Number.isInteger(args.offset) || Number(args.offset) < 0)) || (args.limit !== undefined && (!Number.isInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 20))) return { error: 'Invalid playlist detail arguments.' };
        const playlist = getPlaylists().find(item => item.id === args.playlistId);
        if (!playlist) return { error: 'Playlist unavailable.' };
        const offset = Number(args.offset ?? 0), limit = Number(args.limit ?? 10);
        const catalog = new Map(getSongs().map(song => [song.id, song]));
        const page = playlist.songIds.slice(offset, offset + limit);
        return { id: playlist.id, name: playlist.name, description: playlist.description, totalTracks: playlist.songIds.length,
          songs: page.flatMap(id => { const song = catalog.get(id); return song ? [{ id: song.id, title: song.title, artist: song.artist, album: song.album, genres: song.genres }] : []; }),
          unavailableTracks: page.filter(id => !catalog.has(id)).length, offset, nextOffset: offset + limit < playlist.songIds.length ? offset + limit : null };
      },
    },
  ];
}

/** Browsing data never implies displaying it. The model must explicitly select cards. */
export function createShowCards(getAvailable: () => Cards, shown: Cards): Tool {
  return {
    declaration: { name: 'show_cards', description: 'Display only selected resource cards. Call for discovery/recommendations, or explicit selection/redisplay requests. Never call just to explain a resource or list playlist songs. One requested item means exactly one ID. Previously shown IDs are suppressed for discovery.', parameters: { type: 'OBJECT', properties: {
      reason: { type: 'STRING', enum: ['discovery', 'selection', 'redisplay'] },
      ...Object.fromEntries(['roomIds', 'playlistIds', 'songIds', 'profileIds'].map(key => [key, { type: 'ARRAY', items: { type: 'STRING' }, maxItems: 6 }])),
    }, required: ['reason'] } },
    async execute(args) {
      const keys = ['roomIds', 'playlistIds', 'songIds', 'profileIds'] as const;
      if (Object.keys(args).some(key => !['reason', ...keys].includes(key)) || !['discovery', 'selection', 'redisplay'].includes(String(args.reason))) return { error: 'Invalid card selection.' };
      const available = getAvailable(), cards = emptyCards();
      for (const key of keys) {
        const ids = args[key] ?? [];
        if (!Array.isArray(ids) || ids.length > 6 || ids.some(id => typeof id !== 'string' || !available[key].includes(id))) return { error: 'A selected resource is unavailable. Search again.' };
        cards[key] = [...new Set(ids)].filter(id => args.reason !== 'discovery' || !shown[key].includes(id));
      }
      return { cards };
    },
  };
}

export function cardsFromResults(results: { name: string; data: Record<string, unknown> }[]): Cards {
  const cards = emptyCards();
  for (const result of results.filter(result => result.name === 'show_cards' && !result.data.error)) {
    const selected = result.data.cards as Partial<Cards> | undefined;
    if (!selected) continue;
    for (const key of Object.keys(cards) as (keyof Cards)[]) {
      const ids = selected[key];
      if (Array.isArray(ids)) cards[key] = [...new Set([...cards[key], ...ids.filter((id): id is string => typeof id === 'string')])].slice(0, 6);
    }
  }
  return cards;
}
