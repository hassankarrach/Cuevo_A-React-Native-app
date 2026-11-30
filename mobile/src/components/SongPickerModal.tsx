import { useThemedStyles } from '../theme/useThemedStyles';
import { useAppColors } from '../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { songs, type Song } from '../data/songs';
import { colors } from '../theme/colors';
import { fonts } from '../theme/fonts';
import SearchPickerModal from './SearchPickerModal';

type SearchSongs = (query: string, cursor?: string) => Promise<{ items: Song[]; nextCursor?: string | null }>;
export default function SongPickerModal({ visible, onClose, songIds, onAdd, title = 'Add songs', searchSongs }: {
  visible: boolean; onClose: () => void; songIds: string[]; onAdd: (id: string) => void | Promise<void>; title?: string; searchSongs?: SearchSongs;
}) {
  return <SearchPickerModal visible={visible} onClose={onClose} title={title} placeholder="Search songs or artists">
    {query => <SongResults key={query} query={query} onClose={onClose} songIds={songIds} onAdd={onAdd} title={title} searchSongs={searchSongs} />}
  </SearchPickerModal>;
}
function SongResults({ query, onClose, songIds, onAdd, title, searchSongs }: {
  query: string; onClose: () => void; songIds: string[]; onAdd: (id: string) => void | Promise<void>; title: string; searchSongs?: SearchSongs;
}) {
  const styles = useThemedStyles(baseStyles), colors = useAppColors();
  const [remote, setRemote] = useState<Song[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!searchSongs), [error, setError] = useState(''), [adding, setAdding] = useState(false);
  const busy = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!searchSongs) return;
    let active = true;
    const timer = setTimeout(() => { void searchSongs(query).then(data => { if (active) { setRemote(data.items); setCursor(data.nextCursor ?? null); } }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not search songs.'); }).finally(() => { if (active) setLoading(false); }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, searchSongs, attempt]);
  const results = searchSongs ? remote : songs.filter(song => `${song.title} ${song.artist} ${song.genres.join(' ')}`.toLocaleLowerCase().includes(query));
  async function add(id: string) {
    if (busy.current) return;
    busy.current = true; setAdding(true); setError('');
    try { await onAdd(id); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add song.'); }
    finally { busy.current = false; setAdding(false); }
  }
  return <>
    {loading && <Text style={styles.note}>Loading songs…</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.note}>{error}</Text>}
    {!!error && searchSongs && !cursor && <Pressable accessibilityRole="button" onPress={() => { setLoading(true); setError(''); setAttempt(value => value + 1); }}><Text style={styles.note}>Try again</Text></Pressable>}
    {results.map(song => {
      const added = songIds.includes(song.id);
      return <View key={song.id} style={styles.row}>
        <Pressable style={styles.songLink} accessibilityRole="button" accessibilityLabel={`Open ${song.title} by ${song.artist}`} onPress={() => { onClose(); router.push({ pathname: '/song/[id]', params: { id: song.id } }); }}>
          <Image source={song.cover} style={styles.cover} accessible={false} />
          <View style={styles.copy}><Text numberOfLines={1} style={styles.song}>{song.title}</Text><Text numberOfLines={1} style={styles.artist}>{song.artist}</Text></View>
        </Pressable>
        <Pressable onPress={() => void add(song.id)} disabled={added || adding} accessibilityRole="button" accessibilityLabel={added ? `${song.title}, already added` : `${title === 'Suggest a song' ? 'Suggest' : 'Add'} ${song.title}`} accessibilityState={{ disabled: added || adding }} style={styles.iconButton}>
          <Ionicons name={added ? 'checkmark-circle' : 'add-circle'} size={25} color={added ? '#94877D' : colors.primary} />
        </Pressable>
      </View>;
    })}
    {!loading && !error && results.length === 0 && <Text style={styles.note}>No songs found. Try another title or artist.</Text>}
    {!!cursor && searchSongs && <Pressable accessibilityRole="button" disabled={loading} onPress={() => {
        void searchSongs(query, cursor).then(data => { setRemote(current => [...current, ...data.items.filter(item => !current.some(song => song.id === item.id))]); setCursor(data.nextCursor ?? null); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not load more songs.')).finally(() => setLoading(false));
    }}><Text style={styles.note}>Load more songs</Text></Pressable>}
  </>;
}
const baseStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  songLink: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { width: 46, height: 46, borderRadius: 11 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  song: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  artist: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  note: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, paddingVertical: 20 },
});
