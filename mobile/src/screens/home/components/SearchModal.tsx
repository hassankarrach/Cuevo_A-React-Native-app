import { useThemedStyles } from '../../../theme/useThemedStyles';
import { useAppColors } from '../../../theme/useAppColors';
import SearchResultsSkeleton from './SearchResultsSkeleton';
import SearchResultRow, { ArtworkImage } from './SearchResultRow';
import ModalSurface from '../../../components/ModalSurface';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useServerRooms } from '../../../state/ServerRoomsContext';
import { usePlaylists } from '../../../state/PlaylistsContext';
import { useFriendships } from '../../../state/FriendshipsContext';
import { useAuth } from '../../../state/AuthContext';
import PlaylistCover from '../../playlists/components/PlaylistCover';
import { getSong, type Song } from '../../../data/songs';
import { searchPlaylistPage, type ServerPlaylist } from '../../../api/playlists';
import { searchPlaylistSongs } from '../../../api/playlistSongs';
import { useLocalProfile } from '../../../state/ProfileContext';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';

const SEARCH_LOADING_DELAY_MS = 250;

const defaultCover = require('../../../../assets/covers/notification-default.jpg');
const defaultAvatar = require('../../../../assets/avatars/cuevo-mascot.png');
const roomBackgrounds: Record<string, string> = {
  'kitchen-disco': 'linear-gradient(145deg, #FFB86B 0%, #FF6A36 45%, #D83B25 100%)',
  'late-nights': 'linear-gradient(145deg, #C3C9F5 0%, #797FBD 45%, #3C466F 100%)',
  'on-repeat': 'linear-gradient(145deg, #FFE69A 0%, #E9AD47 45%, #B67530 100%)',
};




export default function SearchModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const insets = useSafeAreaInsets();
  const { profile } = useLocalProfile();
  const { account } = useAuth();
  const { friends, incoming, outgoing, refresh: refreshFriends } = useFriendships();
  const [query, setQuery] = useState('');
  const [readyQuery, setReadyQuery] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { rooms, searchRooms } = useServerRooms();
  const [roomIds, setRoomIds] = useState<string[]>([]), [roomError, setRoomError] = useState('');
  const { request } = usePlaylists();
  const [playlistResults, setPlaylistResults] = useState<ServerPlaylist[]>([]), [songResults, setSongResults] = useState<Song[]>([]);
  const [playlistCursor, setPlaylistCursor] = useState<string | null>(null), [songCursor, setSongCursor] = useState<string | null>(null);
  const [playlistError, setPlaylistError] = useState(''), [songError, setSongError] = useState('');
  const [retry, setRetry] = useState(0), [paging, setPaging] = useState('');
  const currentSearch = useRef({ active: false });
  const generation = useRef(0), pagePending = useRef(false);
  const seenSongCursors = useRef(new Set<string>()), seenPlaylistCursors = useRef(new Set<string>());
  const people = [...new Map([...friends, ...incoming, ...outgoing].map(person => [person.accountId, { id: person.accountId, displayName: person.displayName || person.username || 'Account', username: person.username || '' }])).values()];
  if (account && profile.username) people.unshift({ id: account.id, displayName: profile.displayName, username: profile.username });
  const search = query.trim().toLowerCase();
  const loading = visible && !!search && readyQuery !== query;
  useEffect(() => { if (visible) void refreshFriends().catch(() => undefined); }, [visible, refreshFriends]);
  useEffect(() => {
    if (!visible || !query.trim()) return;
    let active = true;
    const scope = { active: true }; currentSearch.current = scope;
    const started = ++generation.current;
    const timer = setTimeout(() => {
      setPaging(''); pagePending.current = false;
      seenSongCursors.current.clear(); seenPlaylistCursors.current.clear();
      void Promise.allSettled([searchRooms(query), searchPlaylistPage(request, query), searchPlaylistSongs(request, query.trim())]).then(([roomPage, playlistPage, songPage]) => {
        if (!active || started !== generation.current) return;
        if (roomPage.status === 'fulfilled') { setRoomIds(roomPage.value); setRoomError(''); }
        else { setRoomIds([]); setRoomError(message(roomPage.reason, 'Could not search rooms.')); }
        if (playlistPage.status === 'fulfilled') { setPlaylistResults(playlistPage.value.items); setPlaylistCursor(playlistPage.value.nextCursor); setPlaylistError(''); }
        else { setPlaylistResults([]); setPlaylistCursor(null); setPlaylistError(message(playlistPage.reason, 'Could not search playlists.')); }
        if (songPage.status === 'fulfilled') { setSongResults(songPage.value.items); setSongCursor(songPage.value.nextCursor); setSongError(''); }
        else { setSongResults([]); setSongCursor(null); setSongError(message(songPage.reason, 'Could not search songs.')); }
        setReadyQuery(query);
      });
    }, SEARCH_LOADING_DELAY_MS);
    return () => { active = false; scope.active = false; clearTimeout(timer); };
  }, [visible, query, searchRooms, request, retry]);
  function message(cause: unknown, fallback: string) { return cause instanceof Error ? cause.message : fallback; }
  async function loadMore(type: 'song' | 'playlist') {
    const cursor = type === 'song' ? songCursor : playlistCursor;
    if (!cursor || pagePending.current || loading) return;
    pagePending.current = true; setPaging(type); const started = generation.current, scope = currentSearch.current;
    try {
      if (type === 'song') {
        const page = await searchPlaylistSongs(request, query.trim(), cursor);
        if (started !== generation.current || !scope.active) return;
        if (page.nextCursor && (page.nextCursor === cursor || seenSongCursors.current.has(page.nextCursor))) throw new Error('Song search returned a repeated page. Retry the search.');
        seenSongCursors.current.add(cursor);
        setSongResults(current => [...current, ...page.items.filter(item => !current.some(old => old.id === item.id))]); setSongCursor(page.nextCursor); setSongError('');
      } else {
        const page = await searchPlaylistPage(request, query, cursor);
        if (started !== generation.current || !scope.active) return;
        if (page.nextCursor && (page.nextCursor === cursor || seenPlaylistCursors.current.has(page.nextCursor))) throw new Error('Playlist search returned a repeated page. Retry the search.');
        seenPlaylistCursors.current.add(cursor);
        setPlaylistResults(current => [...current, ...page.items.filter(item => !current.some(old => old.id === item.id))]); setPlaylistCursor(page.nextCursor); setPlaylistError('');
      }
    } catch (cause) { if (started === generation.current && scope.active) (type === 'song' ? setSongError : setPlaylistError)(message(cause, 'Could not load more results.')); }
    finally { if (started === generation.current && scope.active) { pagePending.current = false; setPaging(''); } }
  }
  function changeQuery(value: string) {
    generation.current++;
    setReadyQuery(null);
    setQuery(value);
  }
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const terms = normalize(search).split(/\s+/).filter(Boolean);
  const results = search ? [
    ...roomIds.flatMap(id => { const room = rooms[id]; return room && room.status === 'active' && room.permissions.canRead ? [{ id, name: room.name, detail: 'Room', keywords: room.name, type: 'room' as const }] : []; }),
    ...playlistResults.map(playlist => ({ id: playlist.id, name: playlist.name, detail: 'Playlist', keywords: `${playlist.name} ${playlist.description}`, type: 'playlist' as const })),
    ...songResults.map(song => ({ id: song.id, name: song.title, detail: `Song · ${song.artist}`, keywords: `${song.title} ${song.artist} ${song.album} ${song.genres.join(' ')}`, type: 'song' as const })),
    ...people.map(person => ({ id: person.id, name: person.displayName, detail: `Profile · @${person.username}`, keywords: `${person.displayName} ${person.username}`, type: 'profile' as const })),
  ].filter(item => item.type !== 'profile' || terms.every(term => normalize(item.keywords).includes(term))) : [];

  const sections = ([['room', 'Rooms'], ['playlist', 'Playlists'], ['song', 'Songs'], ['profile', 'Profiles']] as const)
    .map(([type, title]) => ({ type, title, items: results.filter(item => item.type === type) }))
    .filter(section => section.items.length > 0);

  function renderArtwork(item: typeof results[number]) {
    if (item.type === 'profile') {
      const person = item.id === account?.id ? profile : null;
      return <ArtworkImage key={person?.avatarUri ?? 'default-avatar'} source={person?.avatarUri ? { uri: person.avatarUri } : defaultAvatar} fallback={defaultAvatar} />;
    }
    if (item.type === 'song') return <ArtworkImage source={getSong(item.id)?.cover ?? defaultCover} fallback={defaultCover} />;
    if (item.type === 'playlist') {
      const playlist = playlistResults.find(playlist => playlist.id === item.id);
      if (playlist?.entries.some(entry => !!getSong(entry.songId))) return <PlaylistCover songIds={playlist.entries.map(entry => entry.songId)} size={46} />;
    }
    if (item.type === 'room' && roomBackgrounds[item.id]) return <View style={[styles.artwork, { backgroundImage: roomBackgrounds[item.id] }]} />;
    return <ArtworkImage source={defaultCover} fallback={defaultCover} />;
  }

  function openResult(item: typeof results[number]) {
    close();
    if (item.type === 'song') router.push({ pathname: '/song/[id]', params: { id: item.id } });
    else if (item.type === 'profile') router.push({ pathname: '/profile', params: { userId: item.id } });
    else router.push({ pathname: item.type === 'room' ? '/room/[id]' : '/playlist/[id]', params: { id: item.id } });
  }

  function close() {
    Keyboard.dismiss();
    changeQuery('');
    onClose();
  }

  return <Modal visible={visible} transparent animationType="slide" onShow={() => input.current?.focus()} onRequestClose={close}>
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]} accessibilityViewIsModal onAccessibilityEscape={close}>
      <ModalSurface solid radius={0} />
        <View style={styles.header}>
          <View style={styles.search}>
            <Ionicons name="search" size={22} color={colors.textSecondary} accessible={false} />
            <TextInput keyboardAppearance={colors.dark ? 'dark' : 'light'} ref={input} value={query} onChangeText={changeQuery} placeholder="Search anything…" placeholderTextColor={colors.textSecondary}
              maxLength={100} accessibilityLabel="Search rooms, playlists, songs and profiles" autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={styles.input} />
            {query.length > 0 && <Pressable onPress={() => { changeQuery(''); input.current?.focus(); }} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.iconButton}>
              <Ionicons name="close-circle" size={20} color={colors.textSecondary} accessible={false} />
            </Pressable>}
          </View>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close search" style={styles.iconButton}>
            <Ionicons name="close" size={25} color={colors.text} accessible={false} />
          </Pressable>
        </View>
      <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 76}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.results}>
          {!search && <Text style={styles.hint}>Search rooms, playlists, songs and profiles.</Text>}
          {loading && <SearchResultsSkeleton />}
          {!loading && !!(roomError || playlistError || songError) && <View><Text accessibilityRole="alert" style={styles.hint}>{[roomError, playlistError, songError].filter(Boolean).join('\n')}</Text><Pressable accessibilityRole="button" onPress={() => { setReadyQuery(null); setRetry(current => current + 1); }} style={styles.more}><Text style={styles.moreText}>Retry</Text></Pressable></View>}
          {!!search && !loading && results.length === 0 && !roomError && !playlistError && !songError && <Text style={styles.hint}>No results found. Try another name, artist or username.</Text>}
          {!loading && sections.map(section => <View key={section.type} style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>{section.title}</Text>
            {section.items.map(item => <SearchResultRow key={`${item.type}-${item.id}`} item={item} artwork={renderArtwork(item)} onPress={() => openResult(item)} />)}
            {((section.type === 'song' && songCursor) || (section.type === 'playlist' && playlistCursor)) && <Pressable disabled={!!paging} accessibilityRole="button" onPress={() => void loadMore(section.type as 'song' | 'playlist')} style={styles.more}><Text style={styles.moreText}>{paging === section.type ? 'Loading…' : 'Load more'}</Text></Pressable>}
          </View>)}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  </Modal>;
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 12 },
  search: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 4, borderRadius: 16, backgroundColor: '#F1EEEA' },
  input: { flex: 1, minWidth: 0, minHeight: 52, fontFamily: fonts.input, letterSpacing: 0, fontSize: 14, color: colors.text },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  results: { paddingHorizontal: 20, paddingBottom: 24 },
  hint: { paddingVertical: 28, fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
  more: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  moreText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  section: { marginTop: 12 },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text, marginBottom: 6 },
  artwork: { width: 46, height: 46, borderRadius: 9, backgroundColor: '#F1EEEA' },
});
