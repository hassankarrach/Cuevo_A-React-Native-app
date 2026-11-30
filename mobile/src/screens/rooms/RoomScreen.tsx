import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getMockAccount } from '../../data/mockAccounts';
import InvitePeopleModal from '../../components/InvitePeopleModal';
import SongPickerModal from '../../components/SongPickerModal';
import { getSong } from '../../data/songs';
import { useMockRooms, type RoomRole } from '../../state/MockRoomsContext';
import { useLocalProfile } from '../../state/ProfileContext';
import { showToast } from '../../utils/toast';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import { isServerRoomId } from '../../api/serverRooms';
import ServerRoomScreen from './ServerRoomScreen';
import RoomPage from './RoomPage';
import { queueSongId, rankedTracks } from '../../state/roomQueue';
import { type RoomActivityEvent } from './components/RoomActivity';
import { type RoomHeaderDetails } from './components/RoomHeaderCard';

type Role = RoomRole;
const roomDetails: Record<string, RoomHeaderDetails & { role: Role; trackIndex: number }> = {
  'kitchen-disco': { name: 'Kitchen Disco', host: 'You', genres: 'Disco · Pop', participants: 12, role: 'host', trackIndex: 0 },
  'late-nights': { name: 'Late Nights', host: 'Sara', genres: 'R&B · Soul', participants: 8, role: 'participant', trackIndex: 4 },
  'on-repeat': { name: 'On Repeat', host: 'Amine', genres: 'Pop · Indie', participants: 24, role: 'visitor', trackIndex: 3 },
};

export default function RoomScreen() {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const { id } = useLocalSearchParams<{ id: string }>();
  const { rooms } = useMockRooms();
  if (isServerRoomId(id)) return <ServerRoomScreen key={id} id={id} />;
  if (!rooms[id]) return <SafeAreaView style={styles.screen}><Pressable onPress={() => router.replace('/rooms')} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to rooms"><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable><Text style={styles.hostTitle}>Room unavailable</Text></SafeAreaView>;
  return <RoomPreview key={id} id={id} />;
}

function RoomPreview({ id }: { id: string }) {
  const { profile } = useLocalProfile();
  const initialRoom = roomDetails[id] ?? { name: 'Music room', host: 'Host', genres: 'Music · Together', participants: 0, role: 'visitor' as Role, trackIndex: 0 };
  const { rooms, setJoined, updateQueue } = useMockRooms();
  const membership = rooms[id];
  const role = membership?.role ?? 'visitor';
  const isCreatedRoom = !!membership?.name;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const playback = membership.playback;
  const { isPlaying, ended, currentId } = playback;
  const tracks = rankedTracks(playback);
  const participantIds = membership?.participantIds ?? [];
  const host = membership?.hostId === 'self' ? profile.displayName : getMockAccount(membership?.hostId ?? '')?.displayName ?? initialRoom.host;
  const room = { ...initialRoom, name: membership?.name ?? initialRoom.name, genres: membership.genre ?? initialRoom.genres, visibility: membership.visibility ?? 'public', host, participants: participantIds.length };
  const eventId = useRef(1);
  const [activity, setActivity] = useState<RoomActivityEvent[]>(() => [{
    id: 0, message: ended ? 'This room has ended' : isCreatedRoom ? `${profile.displayName} created the room` : `Room opened`, timestamp: Date.now(), icon: 'musical-notes',
  }]);

  const addActivity = useCallback((message: string, icon: RoomActivityEvent['icon']) => {
    const event = { id: eventId.current++, message, timestamp: Date.now(), icon };
    setActivity(current => [event, ...current].slice(0, 60));
  }, []);

  function changeMembership(joined: boolean) {
    setJoined(id, joined);
    showToast(joined ? 'success' : 'info', joined ? 'Joined room' : 'Left room', room.name);
    addActivity(`${profile.displayName} ${joined ? 'joined the party' : 'left the party'}`, joined ? 'person-add' : 'exit');
  }

  function togglePlayback() {
    if (!tracks.length || ended || role !== 'host') return;
    updateQueue(id, { type: 'toggle' });
    addActivity(`${profile.displayName} ${isPlaying ? 'paused' : 'started'} playback`, isPlaying ? 'pause' : 'play');
  }
  function nextSong() {
    if (!currentId || ended || role !== 'host') return;
    updateQueue(id, { type: 'next' });
    addActivity(tracks.length > 1 ? `${profile.displayName} advanced to “${tracks[1].title}”` : 'Queue finished. The room stays open for more songs.', 'play-skip-forward');
  }
  function removeSong(trackId: string) {
    const track = tracks.find(track => track.id === trackId);
    if (!track || ended || role !== 'host') return;
    Alert.alert('Remove song?', track.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        updateQueue(id, { type: 'remove', id: trackId });
        addActivity(`${profile.displayName} removed “${track.title}”`, 'trash');
        showToast('info', 'Song removed', track.title);
      } },
    ]);
  }
  function endRoom() {
    Alert.alert('End this room?', 'The room will stay available to view. Joining, suggestions, voting and playback will close.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End room', style: 'destructive', onPress: () => {
        updateQueue(id, { type: 'end' });
        addActivity(`${profile.displayName} ended the room`, 'stop-circle');
        showToast('info', 'Room ended', 'You can still view this room.');
      } },
    ]);
  }
  const suggest = () => {
    if (!ended && role !== 'visitor') setSuggestOpen(true);
  };
  function suggestSong(songId: string) {
    if (ended || role === 'visitor' || tracks.some(track => queueSongId(track) === songId)) return;
    const song = getSong(songId);
    if (!song) return;
    updateQueue(id, { type: 'suggest', songId, addedBy: profile.displayName });
    addActivity(`${profile.displayName} suggested “${song.title}”`, 'add-circle');
    showToast('success', 'Song added to queue', song.title);
  }

  return <RoomPage room={room} playback={playback} role={role} participantIds={participantIds} hostId={membership?.hostId} activity={activity}
    onToggle={togglePlayback} onNext={nextSong} onSeek={seconds => { if (!ended && role === 'host') updateQueue(id, { type: 'seek', seconds }); }}
    onVote={(trackId, vote) => updateQueue(id, { type: 'vote', id: trackId, vote })}
    onRemove={!ended && role === 'host' ? removeSong : undefined} onSuggest={!ended && role !== 'visitor' ? suggest : undefined}
    onInvite={() => setInviteOpen(true)} onEnd={endRoom} onLeave={() => changeMembership(false)} onJoin={() => changeMembership(true)}>
    <SongPickerModal visible={suggestOpen && !ended && role !== 'visitor'} onClose={() => setSuggestOpen(false)} title="Suggest a song" songIds={tracks.map(queueSongId)} onAdd={suggestSong} />
    <InvitePeopleModal visible={inviteOpen} onClose={() => setInviteOpen(false)} memberIds={participantIds} title="Invite to room" />
  </RoomPage>;
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hostTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
});
