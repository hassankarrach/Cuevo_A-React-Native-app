export type RoomGenre = 'disco' | 'rnb' | 'pop' | 'music';

export const roomPalettes = {
  disco: { label: '#168F9D', light: '#C9F6EE', dark: '#173D48', glow: '70,205,207' },
  rnb: { label: '#8154B5', light: '#E8D7FF', dark: '#38264C', glow: '174,120,228' },
  pop: { label: '#E68E56', light: '#FFE7C2', dark: '#64432D', glow: '255,183,96' },
  music: { label: '#FF4D24', light: '#FFDFC6', dark: '#493027', glow: '255,118,65' },
};

export function roomVisualGenre(genres: string[]): RoomGenre {
  const genre = genres.join(' ').toLowerCase();
  return /afrobeats|fitness|house|disco|dance/.test(genre) ? 'disco'
    : /r&b|hip-hop|jazz|soul/.test(genre) ? 'rnb'
    : /pop|indie/.test(genre) ? 'pop'
    : 'music';
}
