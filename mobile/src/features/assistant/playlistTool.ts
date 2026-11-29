import type { Tool } from './assistant';

export type AssistantPlaylist = { id: string; name: string; description: string; genres: string[]; tracks: number };

/** Getter supplies only public playlists or playlists this account owns/collaborates on. */
export function createPlaylistSearch(getPlaylists: () => AssistantPlaylist[]): Tool {
  return {
    declaration: {
      name: 'search_playlists',
      description: 'Find accessible playlists in the current app snapshot by name, description or genre. Lookup only; call show_cards separately to display selected playlist IDs. Use get_playlist_details for songs or explanations. Cannot create, edit or follow playlists.',
      parameters: { type: 'OBJECT', properties: {
        query: { type: 'STRING', description: 'Optional text in playlist name or description.' },
        genre: { type: 'STRING', description: 'Optional exact genre, case insensitive.' },
        sort: { type: 'STRING', enum: ['tracks_desc', 'tracks_asc'] },
      } },
    },
    async execute(args) {
      if (Object.keys(args).some(key => !['query', 'genre', 'sort'].includes(key))
        || (args.query !== undefined && typeof args.query !== 'string')
        || (args.genre !== undefined && typeof args.genre !== 'string')
        || (args.sort !== undefined && !['tracks_desc', 'tracks_asc'].includes(String(args.sort)))) return { error: 'Invalid playlist search arguments.' };
      const query = String(args.query ?? '').trim().toLowerCase();
      const genre = String(args.genre ?? '').trim().toLowerCase();
      const matches = getPlaylists().filter(playlist => (!query || [playlist.name, playlist.description].some(text => text.toLowerCase().includes(query)))
        && (!genre || playlist.genres.some(value => value.toLowerCase() === genre)));
      if (args.sort) matches.sort((a, b) => (args.sort === 'tracks_desc' ? b.tracks - a.tracks : a.tracks - b.tracks) || a.id.localeCompare(b.id));
      return { playlists: matches.slice(0, 12).map(({ id, name, description, genres, tracks }) => ({ id, name, description, genres, tracks })), total: matches.length, scope: 'available_app_snapshot' };
    },
  };
}
