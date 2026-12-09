import { useActionAlert } from '../../components/ActionAlerts';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurTargetView } from 'expo-blur';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { canEditPlaylistSongs, playlistEditPolicy } from '../../data/mockPlaylists';
import EditPlaylistModal from './components/EditPlaylistModal';
import InvitePeopleModal from '../../components/InvitePeopleModal';
import TabBarBackdrop from '../../components/navigation/TabBarBackdrop';
import { getMockAccount } from '../../data/mockAccounts';
import { getSong, type Song } from '../../data/songs';
import { useLocalProfile } from '../../state/ProfileContext';
import { usePlaylists } from '../../state/PlaylistsContext';
import { useResourceEvents } from '../../state/useResourceEvents';
import { ApiError } from '../../api/client';
import { showToast } from '../../utils/toast';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import RoomParticipants from '../rooms/components/RoomParticipants';
import AddSongsModal from './components/AddSongsModal';
import PlaylistHeader from './components/PlaylistHeader';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  return <PlaylistContent key={`${id}-${attempt}`} id={id} onRetry={() => setAttempt(value => value + 1)} />;
}
function PlaylistContent({ id, onRetry }: { id: string; onRetry: () => void }) {
  const showAlert = useActionAlert();
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const insets = useSafeAreaInsets();
  const blurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const { playlists, loadPlaylist, editPlaylist, addSong, removeSong, moveSong, deletePlaylist, names, offline, pending, syncPending, discardPending } = usePlaylists();
  const { profile } = useLocalProfile();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [revision, setRevision] = useState<string>();
  const playlist = playlists.find(item => item.id === id);
  const pendingHere = pending.filter(edit => edit.playlistId === id);
  const pendingNeedsReview = pendingHere.some(edit => edit.status === 'conflict' || edit.status === 'blocked');
  const refreshPlaylist = useCallback(async () => {
    try {
      const result = await loadPlaylist(id);
      setRevision(result.revision);
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404)) {
        setRevision(undefined);
        setCacheStatus('error');
      }
      throw cause;
    }
  }, [id, loadPlaylist]);
  useFocusEffect(useCallback(() => {
    let active = true;
    setCacheStatus('loading');
    void refreshPlaylist().then(() => { if (active) setCacheStatus('ready'); }).catch(cause => {
      if (active) { setCacheStatus('error'); showToast('error', 'Could not load playlist', cause instanceof Error ? cause.message : 'Please try again.'); }
    });
    return () => { active = false; };
  }, [refreshPlaylist]));
  useResourceEvents('playlist', id, cacheStatus === 'ready' ? revision : undefined, refreshPlaylist);
  async function change(operation: () => Promise<void>, message: string) {
    try { await operation(); showToast('success', message); }
    catch (cause) { showToast('error', 'Could not update playlist', cause instanceof Error ? cause.message : 'Refresh and try again.'); }
  }
  const goBack = () => router.canGoBack() ? router.back() : router.replace('/playlists');
  if (cacheStatus !== 'ready' || !playlist) return <SafeAreaView style={styles.screen}><Pressable onPress={goBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back"><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable><Text style={styles.sectionTitle}>{cacheStatus === 'loading' ? 'Loading playlist…' : cacheStatus === 'error' ? 'Couldn’t load playlist.' : 'Playlist unavailable'}</Text>{cacheStatus === 'error' && <Pressable accessibilityRole="button" accessibilityLabel="Retry loading playlist" style={styles.action} onPress={onRetry}><Ionicons name="refresh" size={20} color={colors.primary} /><Text style={styles.actionLabel}>Try again</Text></Pressable>}</SafeAreaView>;
  const tracks = playlist.songIds.map(getSong).filter((song): song is Song => !!song);
  const unavailableTracks = playlist.songIds.length - tracks.length;
  const creator = playlist.creatorId === 'self' ? profile.displayName : playlist.ownerName ?? getMockAccount(playlist.creatorId)?.displayName ?? 'Creator';
  const canEdit = canEditPlaylistSongs(playlist);
  const isOwner = playlist.permissions?.canManage ?? playlist.creatorId === 'self';
  const policy = playlistEditPolicy(playlist);
  function showSongActions(song: Song) {
    const index = playlist!.songIds.indexOf(song.id);
    showAlert(song.title, 'Edit playlist', [
      ...(index > 0 ? [{ text: 'Move up', onPress: () => void change(() => moveSong(id, song.id, -1), 'Song moved') }] : []),
      ...(index < playlist!.songIds.length - 1 ? [{ text: 'Move down', onPress: () => void change(() => moveSong(id, song.id, 1), 'Song moved') }] : []),
      { text: 'Remove from playlist', style: 'destructive', onPress: () => void change(() => removeSong(id, song.id), 'Song removed from playlist') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <BlurTargetView ref={blurTarget} style={styles.body}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 35 }]}>
        {(offline || pendingHere.length > 0) && <View style={styles.offlineBanner}>
          <Text style={styles.offlineTitle}>{offline ? 'Offline saved copy' : pendingNeedsReview ? 'Pending edits need review' : 'Pending playlist edits'}</Text>
          <Text style={styles.offlineCopy}>{pendingHere.length} pending {pendingHere.length === 1 ? 'change' : 'changes'}{offline ? ' · reconnect to sync' : pendingNeedsReview ? ' · the server playlist or permissions changed' : ' · waiting to sync'}.</Text>
          {!!pendingHere.length && !offline && <Pressable accessibilityRole="button" onPress={() => {
            const details = pendingHere.map(edit => `${edit.kind === 'add' ? 'Add' : 'Remove'} ${getSong(edit.songId)?.title ?? 'song'}`).join('\n');
            showAlert('Review pending edits', `${details}\n\nThe current server playlist may have changed. Apply these edits to its latest version?`, [
              { text: 'Keep pending', style: 'cancel' },
              { text: 'Apply', onPress: () => { void syncPending(true); } },
              ...(!pendingHere.some(edit => edit.status === 'sent') ? [{ text: 'Discard', style: 'destructive' as const, onPress: () => { void discardPending(id); } }] : []),
            ]);
          }}><Text style={styles.actionLabel}>Review and sync</Text></Pressable>}
        </View>}
        <PlaylistHeader playlist={playlist} creator={creator} />
        <Text style={styles.description}>{playlist.description}</Text>
        <View style={styles.sectionHeading}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Collaborators</Text>
          {isOwner && <Pressable onPress={() => setInviteOpen(true)} accessibilityRole="button" accessibilityLabel="Invite collaborators" style={styles.action}><Ionicons name="add" size={18} color={colors.primary} /><Text style={styles.actionLabel}>Invite</Text></Pressable>}
        </View>
        <View style={styles.participants}><RoomParticipants participantIds={[...new Set([playlist.creatorId, ...playlist.collaboratorIds])]} hostId={playlist.creatorId} hostLabel="playlist owner" people={{ ...names, self: profile.displayName }} /></View>
        <Text style={styles.permission}>{policy === 'owner' ? 'Only the creator can edit songs' : policy === 'collaborators' ? 'Invited collaborators can edit songs' : 'Everyone with access can edit songs'}</Text>
        <View style={[styles.sectionHeading, styles.songsHeading]}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Songs</Text>
          {canEdit && <Pressable onPress={() => setAddOpen(true)} accessibilityRole="button" style={styles.action}><Ionicons name="add" size={18} color={colors.primary} /><Text style={styles.actionLabel}>Add songs</Text></Pressable>}
        </View>
        {!!unavailableTracks && <Text style={styles.artist}>{unavailableTracks} songs are temporarily unavailable.</Text>}
        {tracks.map(song => <View key={song.id} style={styles.songRow}>
          <Pressable style={styles.songCard} accessibilityRole="button" accessibilityLabel={`Open ${song.title} by ${song.artist}`} onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.id } })}>
            <Image source={song.cover} style={styles.songCover} accessible={false} />
            <View style={styles.songCopy}><Text numberOfLines={1} style={styles.songTitle}>{song.title}</Text><Text numberOfLines={1} style={styles.artist}>{song.artist}</Text><Text style={styles.duration}>{song.duration}</Text></View>
          </Pressable>
          {canEdit && <Pressable onPress={() => showSongActions(song)} accessibilityRole="button" accessibilityLabel={`Options for ${song.title}`} style={styles.more}><Ionicons name="ellipsis-horizontal" size={21} color={colors.textSecondary} /></Pressable>}
        </View>)}
        {isOwner && <Pressable accessibilityRole="button" accessibilityLabel="Delete playlist" style={styles.action} onPress={() => showAlert('Delete playlist?', 'This permanently deletes the playlist. Songs remain in the catalog.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void deletePlaylist(id).then(goBack).catch(cause => showToast('error', 'Could not delete playlist', cause instanceof Error ? cause.message : 'Please try again.')); } }])}><Text style={styles.actionLabel}>Delete playlist</Text></Pressable>}
        {playlist.songIds.length === 0 && <View style={styles.empty}><Ionicons name="albums" size={36} color={colors.primary} /><Text style={styles.songTitle}>Make room for your favorites.</Text><Text style={styles.artist}>Add a song to start this playlist.</Text></View>}
      </ScrollView>
    </BlurTargetView>
    <View style={[styles.topBar, { top: insets.top }]}>
      <Pressable onPress={goBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to playlists"><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable>
      <Text style={styles.topLabel}>{isOwner ? 'Your playlist' : 'Shared playlist'}</Text>
      {isOwner && <Pressable onPress={() => setEditOpen(true)} accessibilityRole="button" accessibilityLabel="Edit playlist" style={styles.editButton}><Ionicons name="create" size={20} color={colors.primary} /><Text style={styles.actionLabel}>Edit</Text></Pressable>}
    </View>
    <TabBarBackdrop height={Math.max(insets.bottom, 16) + 35} blurTarget={blurTarget} />
    {editOpen && isOwner && <EditPlaylistModal playlist={playlist} onClose={() => setEditOpen(false)} onSave={async details => {
      await editPlaylist(id, details);
      setEditOpen(false);
      setTimeout(() => showToast('success', 'Playlist updated', details.name), 500);
    }} />}
    <InvitePeopleModal playlistId={id} visible={inviteOpen} onClose={() => setInviteOpen(false)} memberIds={playlist.collaboratorIds} title="Invite collaborators" />
    <AddSongsModal visible={addOpen} onClose={() => setAddOpen(false)} songIds={playlist.songIds} onAdd={songId => addSong(id, songId)} />
  </SafeAreaView>;
}
const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8' },
  body: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 44 },
  topBar: { backgroundColor: '#FFFCF8', position: 'absolute', left: 0, right: 0, minHeight: 44, paddingLeft: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, flex: 1 },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 16 },
  description: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 21, color: colors.textSecondary, marginTop: 16, marginBottom: 14, paddingHorizontal: 2 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 21, lineHeight: 28, color: colors.text },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 12 },
  actionLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  participants: { height: 66 },
  permission: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary, marginTop: 8 },
  songsHeading: { marginTop: 24, marginBottom: 8 },
  songRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 },
  songCard: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 4, paddingRight: 10, borderRadius: 23, borderWidth: 1, borderColor: '#EEEAE4', backgroundColor: '#FFFFFF' },
  songCover: { width: 70, height: 70, borderRadius: 19 },
  songCopy: { flex: 1, minWidth: 0, gap: 4 },
  songTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  artist: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  duration: { fontFamily: fonts.regular, fontSize: 10, color: colors.textSecondary },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  offlineBanner: { backgroundColor: '#FFF0E4', borderColor: '#FFD9BF', borderWidth: 1, borderRadius: 16, padding: 14, gap: 7, marginBottom: 15 },
  offlineTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  offlineCopy: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.textSecondary },
});
