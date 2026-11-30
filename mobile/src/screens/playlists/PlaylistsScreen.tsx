import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { PlaylistListSkeleton } from '../../components/skeletons/ListSkeletons';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlaylists } from '../../state/PlaylistsContext';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import PlaylistCard from './components/PlaylistCard';
import { ApiError } from '../../api/client';

export default function PlaylistsScreen() {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const insets = useSafeAreaInsets();
  const { playlists, loading: initialLoading, error, refresh, searchPlaylists, invitations, loadInvitations, respondInvitation, names, loadPlaylist } = usePlaylists();
  const [search, changeQuery] = useState(''), [searching, setSearching] = useState(false), [ids, setIds] = useState<string[]>([]), [searchError, setSearchError] = useState('');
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
  const results = search.trim() ? ids.flatMap(id => playlists.filter(playlist => playlist.id === id)) : playlists;
  async function openInvitation(invitation: typeof invitations[number]) {
    if (responding.current) return;
    responding.current = true;
    let target;
    try { target = await loadPlaylist(invitation.playlistId); }
    catch (cause) {
      setInvitationError(cause instanceof ApiError && cause.status === 404 ? 'This private playlist invitation cannot be answered yet. Please ask the owner to contact you.' : cause instanceof Error ? cause.message : 'Could not load invitation.');
      return;
    } finally { responding.current = false; }
    const respond = async (response: 'accepted' | 'declined') => {
      if (responding.current) return;
      responding.current = true; setInvitationError('');
      try { await respondInvitation(invitation, response); }
      catch (cause) { setInvitationError(cause instanceof Error ? cause.message : 'Could not respond to invitation.'); }
      finally { responding.current = false; }
    };
    Alert.alert('Playlist invitation', `${target.name} — invited by ${names[invitation.inviterAccountId] ?? 'a member'}. Accept or decline?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Decline', onPress: () => void respond('declined') }, { text: 'Accept', onPress: () => void respond('accepted') }]);
  }
  return <SafeAreaView edges={['left', 'right']} style={styles.screen}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <Text accessibilityRole="header" style={styles.title}>Playlists</Text>
    <Text style={styles.subtitle}>Your favorites. Better together.</Text>
    <View style={styles.search}><Ionicons name="search" size={20} color={colors.textSecondary} /><TextInput keyboardAppearance={colors.dark ? 'dark' : 'light'} value={search} onChangeText={value => { changeQuery(value); setSearching(!!value.trim()); setSearchError(''); }} placeholder="Find a playlist" accessibilityLabel="Find a playlist" placeholderTextColor={colors.textSecondary} style={styles.input} selectionColor={colors.primary} /></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 100 }]}>
      {!!(searchError || error) && <Pressable accessibilityRole="button" onPress={() => { if (search.trim()) { setSearching(true); setSearchError(''); setSearchAttempt(value => value + 1); } else void refresh(); }}><Text accessibilityRole="alert" style={styles.subtitle}>{searchError || error} Tap to retry.</Text></Pressable>}
      {!!invitationError && <Text accessibilityRole="alert" style={styles.subtitle}>{invitationError}</Text>}
      {!search.trim() && invitations.map(invitation => <Pressable key={invitation.id} accessibilityRole="button" onPress={() => { void openInvitation(invitation); }} style={styles.search}><Ionicons name="mail" size={20} color={colors.primary} /><Text style={styles.subtitle}>Invitation from {names[invitation.inviterAccountId] ?? 'a member'} · Review</Text></Pressable>)}
      {loading ? <PlaylistListSkeleton /> : results.map(playlist => <PlaylistCard key={playlist.id} playlist={playlist} />)}
      {!loading && !error && !searchError && results.length === 0 && <Text style={styles.subtitle}>{search.trim() ? 'No playlists match your search.' : 'Create a playlist to start your collection.'}</Text>}
    </ScrollView>
  </SafeAreaView>;
}
const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8', paddingHorizontal: 20, paddingTop: 12 },
  title: { fontFamily: fonts.semibold, fontSize: 31, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSecondary, marginTop: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F1EDE7', borderRadius: 17, paddingHorizontal: 14, marginVertical: 24 },
  input: { flex: 1, minHeight: 52, fontFamily: fonts.input, letterSpacing: 0, fontSize: 14, color: colors.text },
  list: { gap: 14 },
});
