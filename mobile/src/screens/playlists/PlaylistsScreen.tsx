import { useActionAlert } from '../../components/ActionAlerts';
import PlaylistFilters, { playlistSortOptions, type PlaylistSort, type PlaylistVisibility } from './components/PlaylistFilters';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { PlaylistListSkeleton } from '../../components/skeletons/ListSkeletons';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlaylists } from '../../state/PlaylistsContext';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import PlaylistCard from './components/PlaylistCard';

export default function PlaylistsScreen() {
  const showAlert = useActionAlert();
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const insets = useSafeAreaInsets();
  const { playlists, loading: initialLoading, error, offline, pending, refresh, searchPlaylists, invitations, loadInvitations, respondInvitation, discardPending, names } = usePlaylists();
  const [search, changeQuery] = useState(''), [searching, setSearching] = useState(false), [ids, setIds] = useState<string[]>([]), [searchError, setSearchError] = useState('');
  const [sort, setSort] = useState<PlaylistSort>('default');
  const [visibility, setVisibility] = useState<PlaylistVisibility>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const hasFilters = sort !== 'default' || visibility !== 'all';
  const [invitationError, setInvitationError] = useState('');
  const responding = useRef(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    void refresh();
    setInvitationError('');
    void loadInvitations().catch(cause => setInvitationError(cause instanceof Error ? cause.message : 'Could not load invitations.'));
  }, [refresh, loadInvitations]));
  useEffect(() => {
    if (!search.trim()) return;
    let active = true;
    const timer = setTimeout(() => { void searchPlaylists(search).then(next => { if (active) setIds(next); }).catch(cause => { if (active) setSearchError(cause instanceof Error ? cause.message : 'Search unavailable.'); }).finally(() => { if (active) setSearching(false); }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [search, searchPlaylists, searchAttempt]);
  const loading = initialLoading || (!!search.trim() && searching);
  const matches = search.trim() ? ids.flatMap(id => playlists.filter(playlist => playlist.id === id)) : playlists;
  const results = matches.filter(playlist => visibility === 'all' || playlist.private === (visibility === 'private'));
  if (sort === 'name') results.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'songs-desc') results.sort((a, b) => b.songIds.length - a.songIds.length);
  else if (sort === 'songs-asc') results.sort((a, b) => a.songIds.length - b.songIds.length);
  async function openInvitation(invitation: typeof invitations[number]) {
    if (responding.current) return;
    responding.current = true;
    responding.current = false;
    const respond = async (response: 'accepted' | 'declined') => {
      if (responding.current) return;
      responding.current = true; setInvitationError('');
      try { await respondInvitation(invitation, response); }
      catch (cause) { setInvitationError(cause instanceof Error ? cause.message : 'Could not respond to invitation.'); }
      finally { responding.current = false; }
    };
    showAlert('Playlist invitation', `Invited by ${names[invitation.inviterAccountId] ?? 'a member'}. Accept or decline?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Decline', onPress: () => void respond('declined') }, { text: 'Accept', onPress: () => void respond('accepted') }]);
  }
  return <SafeAreaView edges={['left', 'right']} style={styles.screen}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <Text accessibilityRole="header" style={styles.title}>Playlists</Text>
    <View style={styles.searchRow}><View style={[styles.search, styles.searchField]}><Ionicons name="search" size={20} color={colors.textSecondary} /><TextInput keyboardAppearance={colors.dark ? 'dark' : 'light'} value={search} onChangeText={value => { changeQuery(value); setSearching(!!value.trim()); setSearchError(''); }} placeholder="Find a playlist" accessibilityLabel="Find a playlist" placeholderTextColor={colors.textSecondary} style={styles.input} selectionColor={colors.primary} /></View><Pressable onPress={() => { Keyboard.dismiss(); setFilterOpen(true); }} accessibilityRole="button" accessibilityLabel={`Filter playlists, ${playlistSortOptions.find(item => item.value === sort)?.label}, ${visibility}`} style={styles.filterButton}><Ionicons name="filter" size={25} color={hasFilters ? colors.primary : colors.text} />{hasFilters && <View style={styles.dot} />}</Pressable></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 100 }]}>
      {offline && <Text style={styles.subtitle}>Offline · showing saved playlists. Online search and invitations are unavailable.</Text>}
      {!!pending.length && <Text style={styles.subtitle}>{pending.length} playlist {pending.length === 1 ? 'edit' : 'edits'} pending sync.</Text>}
      {[...new Set(pending.filter(edit => !playlists.some(playlist => playlist.id === edit.playlistId)).map(edit => edit.playlistId))].map(id =>
        <Pressable key={id} accessibilityRole="button" onPress={() => showAlert('Unavailable playlist', 'This playlist cannot currently be read. Its pending edits were kept, but they cannot sync. Discard them?', [
          { text: 'Keep', style: 'cancel' }, { text: 'Discard edits', style: 'destructive', onPress: () => { void discardPending(id); } },
        ])}><Text style={styles.subtitle}>Pending edits for an unavailable playlist · Review</Text></Pressable>)}
      {!!(searchError || error) && <Pressable accessibilityRole="button" onPress={() => { if (search.trim()) { setSearching(true); setSearchError(''); setSearchAttempt(value => value + 1); } else void refresh(); }}><Text accessibilityRole="alert" style={styles.subtitle}>{searchError || error} Tap to retry.</Text></Pressable>}
      {!!invitationError && <Text accessibilityRole="alert" style={styles.subtitle}>{invitationError}</Text>}
      {!search.trim() && invitations.map(invitation => <Pressable key={invitation.id} accessibilityRole="button" onPress={() => { void openInvitation(invitation); }} style={styles.search}><Ionicons name="mail" size={20} color={colors.primary} /><Text style={styles.subtitle}>Invitation from {names[invitation.inviterAccountId] ?? 'a member'} · Review</Text></Pressable>)}
      {loading ? <PlaylistListSkeleton /> : results.map(playlist => <PlaylistCard key={playlist.id} playlist={playlist} />)}
      {!loading && !error && !searchError && results.length === 0 && <Text style={styles.subtitle}>{hasFilters ? 'No playlists match your filters.' : search.trim() ? 'No playlists match your search.' : 'Create a playlist to start your collection.'}</Text>}
    </ScrollView>
    <PlaylistFilters visible={filterOpen} onClose={() => setFilterOpen(false)} sort={sort} setSort={setSort} visibility={visibility} setVisibility={setVisibility} />
  </SafeAreaView>;
}
const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8', paddingHorizontal: 20, paddingTop: 12 },
  title: { fontFamily: fonts.semibold, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSecondary, marginTop: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F1EDE7', borderRadius: 17, paddingHorizontal: 14, marginVertical: 24 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 24 },
  searchField: { flex: 1, minWidth: 0, marginVertical: 0 },
  filterButton: { width: 44, height: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D1CBC5', borderRadius: 14 },
  dot: { position: 'absolute', right: 4, top: 4, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  input: { flex: 1, minHeight: 52, fontFamily: fonts.input, letterSpacing: 0, fontSize: 14, color: colors.text },
  list: { gap: 14 },
});
