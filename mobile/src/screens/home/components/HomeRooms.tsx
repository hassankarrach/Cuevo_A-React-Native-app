import { useAppColors, type AppColors } from '../../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { discoverRooms, type RoomSort } from '../../../state/roomDiscovery';
import { useServerRooms } from '../../../state/ServerRoomsContext';
import { fonts } from '../../../theme/fonts';
import RoomListeners from './RoomListeners';
import LiveIndicator from './LiveIndicator';
import RoomMusicNotes from './RoomMusicNotes';
import { roomPalettes } from './roomPalette';
import RoomVinyl from './RoomVinyl';

const cardPalette = roomPalettes.disco;

function bottomGlow(dark: boolean) {
  return `linear-gradient(0deg, ${dark ? cardPalette.light : '#FFF8EC'} 0%, ${cardPalette.light} 5%, ${cardPalette.label} 17%, rgba(${cardPalette.glow},0.5) 36%, transparent 100%)`;
}

function cardTint(colors: AppColors) {
  return {
    backgroundImage: `linear-gradient(170deg, ${colors.dark ? cardPalette.dark : cardPalette.light} 0%, ${colors.surface} 65%, ${colors.surface} 100%)`,
    borderBottomColor: colors.dark ? cardPalette.dark : cardPalette.light,
  };
}

export default function HomeRooms({ grid = false, query = '', genre = 'all', sort = 'default', roomIds }: { grid?: boolean; query?: string; genre?: string; sort?: RoomSort; roomIds?: string[] }) {
  const colors = useAppColors();
  const { width } = useWindowDimensions();
  const wideGrid = grid && Platform.OS === 'web' && width >= 900;
  const styles = makeStyles(colors);
  const topBorderColor = colors.dark ? '#79717F' : '#FFFFFF';
  const { rooms: serverRooms, loading, error, refresh } = useServerRooms();
  const remoteRooms = Object.values(serverRooms).filter(room => room.status === 'active' && room.permissions.canRead).map(room => ({
    id: room.id, name: room.name, genres: ['Music'], track: 'Music room', artist: room.viewerRole === 'host' ? 'Hosted by you' : `${room.visibility === 'private' ? 'Private' : 'Public'} room`, listeners: room.participantsCount,
    visibility: room.visibility, role: room.viewerRole === 'member' ? 'participant' : room.viewerRole, ended: false, participantIds: [] as string[], server: true, eligible: true,
  }));
  const sampleRooms = discoverRooms(remoteRooms, roomIds ? '' : query, genre, sort);
  // AI results reuse this exact carousel, in the order returned by the search.
  const displayedRooms = roomIds === undefined ? sampleRooms : grid ? sampleRooms.filter(room => roomIds.includes(room.id)) : roomIds.flatMap(id => {
    const room = sampleRooms.find(room => room.id === id);
    return room && !room.ended && room.eligible ? [room] : [];
  });
  if (!grid && roomIds !== undefined && !displayedRooms.length) return null;
  const Container = grid ? View : ScrollView;
  return (
    <View style={[grid ? styles.gridSection : styles.section, roomIds !== undefined && styles.results]}>
      {!grid && roomIds === undefined && <View style={styles.header}>
        <View style={styles.headingRow}>
          <Text accessibilityRole="header" style={styles.title}>Rooms</Text>
        </View>
        <Pressable onPress={() => router.navigate('/rooms')} accessibilityRole="button"
          accessibilityLabel="View all rooms" style={styles.viewAll}>
          <Text style={styles.viewAllLabel}>View all</Text>
        </Pressable>
      </View>}
      {roomIds === undefined && loading && <Text style={styles.viewAllLabel}>Loading rooms…</Text>}
      {roomIds === undefined && !!error && <Pressable accessibilityRole="button" onPress={() => { void refresh(); }}><Text accessibilityRole="alert" style={styles.viewAllLabel}>{error} Tap to retry.</Text></Pressable>}
      {!loading && (roomIds !== undefined || !error) && displayedRooms.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>No rooms found</Text><Text style={styles.emptyCopy}>Try another search or change your filters.</Text></View>}
      <Container {...(grid ? { style: [styles.grid, wideGrid && styles.wideGrid] } : { horizontal: true, showsHorizontalScrollIndicator: false, style: styles.carousel, contentContainerStyle: styles.cards })}>
        {displayedRooms.map((room) => (
          <Pressable key={room.id} style={[styles.card, cardTint(colors), grid && styles.gridCard, wideGrid && styles.wideGridCard]} accessibilityRole="button"
            onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/room/[id]', params: { id: room.id } }); }}
            accessibilityLabel={`Room, ${room.ended ? 'Ended' : room.role === 'participant' ? 'Joined' : room.role === 'host' ? 'Host' : 'Visitor'}, ${room.name}, ${room.visibility === 'private' ? 'private' : 'public'}. ${room.server ? room.artist : `Playing ${room.track} by ${room.artist}`}. ${room.listeners} listening.`}>
            <View pointerEvents="none" accessible={false} style={styles.decorationClip}>
              <Image accessible={false} source={require('../../../../assets/decorations/login-ribbon-gray.png')} resizeMode="contain" style={styles.ribbon} />
            </View>
            <Svg pointerEvents="none" width="100%" height={2} style={styles.topBorder} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Defs><LinearGradient id="room-top-border" x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor={topBorderColor} stopOpacity={0} />
                <Stop offset="50%" stopColor={topBorderColor} stopOpacity={1} />
                <Stop offset="100%" stopColor={topBorderColor} stopOpacity={0} />
              </LinearGradient></Defs>
              <Rect x={0} y={0} width="100%" height={2} fill="url(#room-top-border)" />
            </Svg>
            <View style={styles.roomTitleRow}>
              <Text numberOfLines={1} style={styles.roomName}>{room.name}</Text>
              {room.visibility === 'private' && <Ionicons name="lock-closed" size={12} color={colors.textSecondary} accessible={false} />}
            </View>
            <Text numberOfLines={1} style={styles.track}>{room.track}</Text>
            <Text numberOfLines={1} style={styles.artist}>{room.artist}</Text>
            <View pointerEvents="none" accessible={false} style={styles.disc}><RoomVinyl genre="disco" size={132} /></View>
            <RoomMusicNotes color={cardPalette.label} />
            <View pointerEvents="none" style={[styles.participantGlow, { backgroundImage: bottomGlow(colors.dark) }]} />
            <View style={styles.listeners}><LiveIndicator /><RoomListeners showLive={false} total={room.listeners} participantIds={room.participantIds} /></View>
          </Pressable>
        ))}
      </Container>
    </View>
  );
}

const makeStyles = (colors: AppColors) => StyleSheet.create({
  results: { marginTop: 0 },
  empty: { paddingVertical: 40, alignItems: 'center', gap: 8 },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
  emptyCopy: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
  gridSection: { marginTop: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridCard: { width: '48%' },
  wideGrid: { justifyContent: 'flex-start', columnGap: '2.5%' },
  wideGridCard: { width: '23%' },
  section: { marginTop: 24, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.semibold, fontSize: 21, lineHeight: 28, color: colors.text },
  viewAll: { minHeight: 44, justifyContent: 'center', paddingLeft: 16 },
  viewAllLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  carousel: { marginHorizontal: -20 },
  cards: { gap: 12, paddingHorizontal: 20, paddingVertical: 4 },
  card: { width: 164, height: 164, overflow: 'hidden', padding: 2, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 1.3, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 0, borderColor: colors.border, boxShadow: colors.dark ? '0px 5px 14px rgba(0,0,0,0.16)' : '0px 5px 14px rgba(110,95,135,0.07)' },
  topBorder: { position: 'absolute', top: 0, left: 0, right: 0 },
  ribbon: { position: 'absolute', width: 180, height: 161, right: -20, bottom: -30, opacity: 0.14 },
  decorationClip: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: 25 },
  roomTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12, marginTop: 2, marginBottom: 19 },
  roomName: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text, textAlign: 'center' },
  track: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.text, textAlign: 'center', paddingHorizontal: 10 },
  artist: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: colors.textSecondary, textAlign: 'center', paddingHorizontal: 10 },
  participantGlow: { position: 'absolute', height: 25, left: -1.5, right: -1.5, bottom: -1.5, borderBottomLeftRadius: 25, borderBottomRightRadius: 25 },
  listeners: { position: 'absolute', bottom: 8, left: 10, right: 10, alignItems: 'center' },
  disc: { position: 'absolute', width: 136, height: 136, borderRadius: 68, padding: 2, backgroundColor: colors.surface, left: '50%', marginLeft: -68, bottom: -68 },
});
