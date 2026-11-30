export type RoomGenre = 'disco' | 'rnb' | 'pop' | 'music';

export const roomPalettes = {
  disco: { label: '#FF4D24', light: '#FFDFC6', dark: '#493027', glow: '255,118,65' },
  rnb: { label: '#797FBD', light: '#DFD0FF', dark: '#342D46', glow: '157,112,238' },
  pop: { label: '#E9AD47', light: '#FFEDC1', dark: '#423A27', glow: '232,179,62' },
  music: { label: '#A494C4', light: '#E5E0F6', dark: '#32303C', glow: '159,144,196' },
};

export function roomVisualGenre(genres: string[]): RoomGenre {
  const genre = genres.join(' ').toLowerCase();
  return /disco|dance/.test(genre) ? 'disco' : /r&b|soul/.test(genre) ? 'rnb' : /pop|indie/.test(genre) ? 'pop' : 'music';
}
