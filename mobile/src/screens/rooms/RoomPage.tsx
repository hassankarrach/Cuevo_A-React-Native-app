import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import TabBarBackdrop from '../../components/navigation/TabBarBackdrop';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import { rankedTracks, type Playback, type Vote } from '../../state/roomQueue';
import type { RoomPlayback } from '../../api/serverRoomPlayback';
import RoomHeaderCard, { type RoomHeaderDetails } from './components/RoomHeaderCard';
import RoomParticipants, { type ParticipantProfile } from './components/RoomParticipants';
import RoomTabs, { type RoomTab } from './components/RoomTabs';
import RoomQueue from './components/RoomQueue';
import RoomHostMenu from './components/RoomHostMenu';
import RoomActivity, { type RoomActivityEvent } from './components/RoomActivity';

const noop = () => {};
type Props = {
  room: RoomHeaderDetails; playback: Playback; role: 'host' | 'participant' | 'visitor';
  participantIds: string[]; hostId?: string; people?: Record<string, ParticipantProfile>;
  activity: RoomActivityEvent[]; activityError?: string; onActivityRetry?: () => void; onActivityMore?: () => void; children?: ReactNode; audio?: ReactNode; notice?: string; onRetry?: () => void;
  onToggle?: () => void; onNext?: () => void; onSeek?: (seconds: number) => void;
  playbackStatus?: RoomPlayback['status']; playbackError?: string;
  canRemoveTrack?: (id: string) => boolean;
  queueLoading?: boolean; queueError?: string; onQueueRetry?: () => void;
  onVote?: (id: string, vote: Vote) => void; onRemove?: (id: string) => void;
  onEdit?: () => void; onCode?: () => void; onNearby?: () => void;
  onSuggest?: () => void; onInvite?: () => void; onEnd?: () => void; onLeave?: () => void; onJoin?: () => void;
};
/** One original room layout, shared by local and server data sources. */
export default function RoomPage({ room, playback, role, participantIds, hostId, people, activity, activityError, onActivityRetry, onActivityMore, children, audio, notice, onRetry, onToggle, onNext, onSeek, onVote, onRemove, onSuggest, onInvite, onEnd, onLeave, onJoin, onEdit, onCode, onNearby, canRemoveTrack, queueLoading, queueError, onQueueRetry, playbackStatus, playbackError }: Props) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();
  const blurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const insets = useSafeAreaInsets();
  const [selectedTab, setSelectedTab] = useState<RoomTab>('queue');
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const { ended, currentId, isPlaying } = playback;
  const canOpenHostSettings = !ended && role === 'host' && !!(onEdit || onCode || onNearby || onInvite || onEnd);
  const tracks = rankedTracks(playback);
  const host = room.host;
  const showActivity = selectedTab === 'activity';
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <BlurTargetView ref={blurTarget} style={styles.body}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingTop: 44, paddingBottom: Math.max(insets.bottom, 16) + 90 }]}>
      {notice ? <View style={styles.participants}><Text accessibilityRole="alert" style={styles.hostTitle}>{notice}</Text>{onRetry && <Pressable accessibilityRole="button" onPress={onRetry} style={styles.invite}><Text style={styles.inviteLabel}>Try again</Text></Pressable>}</View> : <>
      <RoomHeaderCard room={room} playback={playback} isHost={role === 'host'} controlsEnabled={!!onToggle} onToggle={onToggle ?? noop} onNext={onNext ?? noop} onSeek={onSeek} playbackStatus={playbackStatus} />
      {audio}
      {!!playbackError && <Text accessibilityRole="alert" style={styles.playbackNote}>{playbackError}</Text>}
      {playbackStatus === 'error' && <Text style={styles.playbackNote}>{role === 'host' ? 'Audio stopped. Retry playback or skip this track.' : 'Audio stopped on the host’s device.'}</Text>}
      {ended && <Text style={styles.playbackNote}>This room has ended. You can still view its queue and participants.</Text>}
      {!ended && !queueLoading && !currentId && <Text style={styles.playbackNote}>Waiting for the host to start playback.</Text>}
      <View style={styles.participants}>
        <View style={styles.participantsHeading}>
          <Text accessibilityRole="header" style={styles.participantsTitle}>Participants</Text>
          {!ended && onInvite && <Pressable onPress={onInvite} accessibilityRole="button" accessibilityLabel="Invite people to room" style={styles.invite}>
            <Ionicons name="add" size={18} color={colors.primary} /><Text style={styles.inviteLabel}>Invite</Text>
          </Pressable>}
        </View>
        <View style={styles.participantsRow}><RoomParticipants participantIds={participantIds} hostId={hostId} people={people} /></View>
      </View>
      {role !== 'host' && <Text style={styles.playbackNote}>Playback on {host}’s device</Text>}
      {!ended && role === 'visitor' && <Text style={styles.playbackNote}>Join this room to suggest songs and vote.</Text>}
      <RoomTabs selected={selectedTab} onSelect={setSelectedTab} />
      <View style={showActivity ? styles.hidden : undefined}>
        {queueLoading ? <Text style={styles.playbackNote}>Loading queue…</Text>
          : queueError ? <View style={styles.participants}><Text accessibilityRole="alert" style={styles.hostTitle}>{queueError}</Text><Pressable accessibilityRole="button" onPress={onQueueRetry} style={styles.invite}><Text style={styles.inviteLabel}>Try again</Text></Pressable></View>
          : <RoomQueue tracks={tracks} currentId={currentId} ended={ended} canVote={!ended && role !== 'visitor' && !!onVote} onVote={onVote ?? noop} onRemove={onRemove} canRemoveTrack={canRemoveTrack} onSuggest={onSuggest} isPlaying={isPlaying} />}
      </View>
      {showActivity && <RoomActivity events={activity} error={activityError} onRetry={onActivityRetry} onMore={onActivityMore} />}
      </>}
      </ScrollView>
      </BlurTargetView>
      <View style={[styles.header, { top: insets.top }]}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}
        accessibilityRole="button" accessibilityLabel="Back to Home" style={styles.back}>
        <Ionicons name="arrow-back" size={24} color={colors.text} accessible={false} />
      </Pressable>
        <View style={styles.roomTitleRow}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.roomTitle}>{room.name}</Text>
          {room.visibility === 'private' && <Ionicons name="lock-closed" size={15} color={colors.textSecondary} accessibilityLabel="Private room" />}
        </View>
        {canOpenHostSettings && <Pressable accessibilityRole="button" accessibilityLabel="Host settings"
          accessibilityState={{ expanded: hostMenuOpen }} onPress={() => setHostMenuOpen(true)} style={[styles.back, styles.hostMenuButton]}>
          <Ionicons name="ellipsis-horizontal" size={25} color={colors.text} accessible={false} />
        </Pressable>}
        {!ended && role === 'participant' && onLeave && <Pressable accessibilityRole="button" onPress={onLeave} style={styles.leave}><Text style={styles.leaveLabel}>Leave</Text></Pressable>}
      </View>
      <RoomHostMenu visible={hostMenuOpen && canOpenHostSettings} onClose={() => setHostMenuOpen(false)}
        onEdit={canOpenHostSettings ? onEdit : undefined} onCode={canOpenHostSettings ? onCode : undefined}
        onNearby={canOpenHostSettings ? onNearby : undefined}
        onInvite={canOpenHostSettings ? onInvite : undefined} onEnd={canOpenHostSettings ? onEnd : undefined} />
      {children}
      <TabBarBackdrop height={Math.max(insets.bottom, 16) + 110} blurTarget={blurTarget} />
      {!ended && role === 'visitor' && onJoin && <Pressable
        accessibilityRole="button"
        accessibilityLabel="Join room"
        onPress={onJoin}
        style={({ pressed }) => [styles.joinButton, { bottom: Math.max(insets.bottom, 16) }, pressed && styles.joinPressed]}>
        <Text style={styles.joinLabel}>Join room</Text>
        <Ionicons name="arrow-forward" size={21} color="#FFFFFF" accessible={false} />
      </Pressable>}

    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  hidden: { display: 'none' },
  roomTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  roomTitle: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.text },
  hostMenuButton: { marginRight: 8 },
  leave: { padding: 12, marginRight: 8 },
  leaveLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
  playbackNote: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary, marginLeft: 6, marginTop: 14 },
  hostTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  screen: { flex: 1, backgroundColor: '#FFFCF8' },
  body: { flex: 1, paddingLeft: 12 },
  content: { paddingBottom: 24 },
  header: { backgroundColor: '#FFFCF8', position: 'absolute', left: 0, right: 0, zIndex: 2, minHeight: 44, paddingLeft: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  participants: { marginTop: 24, paddingLeft: 6, gap: 8 },
  participantsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 18 },
  invite: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 12 },
  inviteLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  participantsTitle: { fontFamily: fonts.semibold, fontSize: 21, lineHeight: 28, color: colors.text },
  participantsRow: { height: 66 },
  joinButton: { position: 'absolute', left: 20, right: 20, minHeight: 58, borderRadius: 22, paddingHorizontal: 22, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: colors.primary, backgroundImage: 'linear-gradient(135deg, #FF8A50 0%, #FF4D24 80%)', borderWidth: 1, borderColor: '#FFA573', boxShadow: '0px 6px 18px rgba(255,77,36,0.18)' },
  joinLabel: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: '#FFFFFF' },
  joinPressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
