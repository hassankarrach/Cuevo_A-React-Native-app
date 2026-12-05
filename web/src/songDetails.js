import { useEffect, useState } from 'react';
import mobileSongs from '../../mobile/src/data/songs.json';

const files = import.meta.webpackContext('../../mobile/assets/covers', { recursive: true, regExp: /\.jpg$/ });
const covers = new Map(files.keys().map(path => [path.split('/').at(-1), files(path).default.src]));
const providers = new Map(mobileSongs.map(song => [`${song.source.provider}:${song.source.trackId}`, song.coverFile]));

function coverFor(song) {
  for (const source of song.sources ?? []) {
    const url = covers.get(providers.get(`${source.providerName}:${source.providerTrackId}`));
    if (url) return url;
  }
  return undefined;
}

export function useSongDetails(service, songIds) {
  const [songs, setSongs] = useState({});
  const key = [...new Set(songIds)].sort().join(',');
  useEffect(() => {
    let active = true;
    void Promise.all((key ? key.split(',') : []).map(async songId => {
      try {
        const song = await service.request(`/api/v1/songs/${songId}`);
        if (song?.id === songId && typeof song.title === 'string') return [songId, { ...song, cover: coverFor(song) }];
      } catch {
        // Keep unavailable metadata separate from the authoritative playlist entries.
      }
      return [songId, null];
    })).then(items => { if (active) setSongs(Object.fromEntries(items)); });
    return () => { active = false; };
  }, [key, service]);
  return songs;
}
