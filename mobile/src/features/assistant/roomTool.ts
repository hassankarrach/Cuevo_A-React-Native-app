import type { Tool } from './assistant';

export type AssistantRoom = { id: string; name: string; genres: string[]; listeners: number; track: string; artist: string };

/** Supply only rooms this account may discover, with display fields rather than whole state objects. */
export function createRoomSearch(getRooms: () => AssistantRoom[]): Tool {
  return {
    declaration: {
      name: 'search_rooms',
      description: 'Search the available room snapshot by name, current track/artist, genre, or listener count. Location and friend activity are unavailable. Lookup only; call show_cards separately to display selected room IDs.',
      parameters: { type: 'OBJECT', properties: {
        query: { type: 'STRING', description: 'Optional text in room name, track, or artist. Omit for all rooms.' },
        genre: { type: 'STRING', description: 'Optional genre; case insensitive.' },
        sort: { type: 'STRING', enum: ['listeners_asc', 'listeners_desc'] },
      } },
    },
    async execute(args) {
      if (Object.keys(args).some(key => !['query', 'genre', 'sort'].includes(key))) return { error: 'Unsupported filter. Location and friend activity are unavailable.' };
      if ((args.query !== undefined && typeof args.query !== 'string') || (args.genre !== undefined && typeof args.genre !== 'string') || (args.sort !== undefined && !['listeners_asc', 'listeners_desc'].includes(String(args.sort)))) return { error: 'Invalid room search arguments.' };
      const query = String(args.query ?? '').trim().toLowerCase();
      const genre = String(args.genre ?? '').trim().toLowerCase();
      const matches = getRooms().filter(room => (!query || [room.name, room.track, room.artist].some(text => text.toLowerCase().includes(query))) && (!genre || room.genres.some(value => value.toLowerCase() === genre)));
      if (args.sort) matches.sort((a, b) => (args.sort === 'listeners_asc' ? a.listeners - b.listeners : b.listeners - a.listeners) || a.id.localeCompare(b.id));
      return { rooms: matches.slice(0, 12).map(({ id, name, genres, listeners, track, artist }) => ({ id, name, genres, listeners, track, artist })), total: matches.length, scope: 'available_app_snapshot', locationAvailable: false, friendActivityAvailable: false };
    },
  };
}
