import { useAppColors, type AppColors } from '../../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import NativeMaskedView from '@react-native-masked-view/masked-view';
import { router } from 'expo-router';
import type { ComponentType, ReactElement } from 'react';
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { discoverRooms, type RoomSort } from '../../../state/roomDiscovery';
import { useServerRooms } from '../../../state/ServerRoomsContext';
import { fonts } from '../../../theme/fonts';
import RoomListeners from './RoomListeners';
import LiveIndicator from './LiveIndicator';
import RoomMusicNotes from './RoomMusicNotes';
import { roomPalettes, roomVisualGenre, type RoomGenre } from './roomPalette';
import RoomVinyl from './RoomVinyl';

const MaskedView = NativeMaskedView as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;
const roomArtwork = {
  music: require('../../../../assets/rooms/music-v3.png'),
  disco: require('../../../../assets/rooms/disco-v2.png'),
  rnb: require('../../../../assets/rooms/rnb-v2.png'),
  pop: require('../../../../assets/rooms/pop-v2.png'),
};
const roomGradientLayers: Record<RoomGenre, readonly [string, string, string]> = {
  music: [
    'radial-gradient(ellipse farthest-corner at 15% 20%, rgba(255,115,53,0.55) 0%, rgba(255,115,53,0.2) 45%, rgba(255,115,53,0) 80%)',
    'radial-gradient(ellipse farthest-corner at 85% 10%, rgba(255,202,157,0.62) 0%, rgba(255,170,110,0.24) 42%, rgba(255,170,110,0) 78%)',
    'radial-gradient(ellipse farthest-corner at 65% 110%, rgba(255,99,68,0.6) 0%, rgba(255,99,68,0.22) 48%, rgba(255,99,68,0) 85%)',
  ],
  disco: [
    'radial-gradient(ellipse farthest-corner at 15% 20%, rgba(70,205,207,0.58) 0%, rgba(70,205,207,0.2) 45%, rgba(70,205,207,0) 80%)',
    'radial-gradient(ellipse farthest-corner at 85% 10%, rgba(201,246,238,0.68) 0%, rgba(140,226,218,0.26) 42%, rgba(140,226,218,0) 78%)',
    'radial-gradient(ellipse farthest-corner at 65% 110%, rgba(35,157,180,0.62) 0%, rgba(35,157,180,0.22) 48%, rgba(35,157,180,0) 85%)',
  ],
  rnb: [
    'radial-gradient(ellipse farthest-corner at 15% 20%, rgba(174,120,228,0.58) 0%, rgba(174,120,228,0.2) 45%, rgba(174,120,228,0) 80%)',
    'radial-gradient(ellipse farthest-corner at 85% 10%, rgba(232,215,255,0.66) 0%, rgba(196,156,237,0.26) 42%, rgba(196,156,237,0) 78%)',
    'radial-gradient(ellipse farthest-corner at 65% 110%, rgba(116,72,177,0.62) 0%, rgba(116,72,177,0.22) 48%, rgba(116,72,177,0) 85%)',
  ],
  pop: [
    'radial-gradient(ellipse farthest-corner at 15% 20%, rgba(255,183,96,0.58) 0%, rgba(255,183,96,0.2) 45%, rgba(255,183,96,0) 80%)',
    'radial-gradient(ellipse farthest-corner at 85% 10%, rgba(255,231,194,0.68) 0%, rgba(255,205,148,0.26) 42%, rgba(255,205,148,0) 78%)',
    'radial-gradient(ellipse farthest-corner at 65% 110%, rgba(230,142,86,0.62) 0%, rgba(230,142,86,0.22) 48%, rgba(230,142,86,0) 85%)',
  ],
};

function bottomGlow(genre: RoomGenre, dark: boolean) {
  const palette = roomPalettes[genre];
  return `linear-gradient(0deg, ${dark ? palette.light : '#FFF8EC'} 0%, ${palette.light} 5%, ${palette.label} 17%, rgba(${palette.glow},0.5) 36%, transparent 100%)`;
}

export default function HomeRooms({ grid = false, query = '', genre = 'all', sort = 'default', roomIds }: { grid?: boolean; query?: string; genre?: string; sort?: RoomSort; roomIds?: string[] }) {
  const colors = useAppColors();
  const { width } = useWindowDimensions();
  const wideGrid = grid && Platform.OS === 'web' && width >= 900;
  const styles = makeStyles(colors);
  const { rooms: serverRooms, loading, error, refresh } = useServerRooms();
  const remoteRooms = Object.values(serverRooms).filter(room => room.status === 'active' && room.permissions.canRead).map(room => ({
    id: room.id, name: room.name, genres: room.genre ? [room.genre] : [], track: room.genre || 'Music room', artist: room.viewerRole === 'host' ? 'Hosted by you' : `${room.visibility === 'private' ? 'Private' : 'Public'} room`, listeners: room.participantsCount,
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
      {roomIds === undefined && !!error && <Pressable accessibilityRole="button" onPress={() => { void refresh(); }}><Text accessibilityRole="alert" style={styles.viewAllLabel}>{error} Tap to retry.</Text></Pressable>}
      {!loading && (roomIds !== undefined || !error) && displayedRooms.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>No rooms found</Text><Text style={styles.emptyCopy}>Try another search or change your filters.</Text></View>}
      <Container {...(grid ? { style: [styles.grid, wideGrid && styles.wideGrid] } : { horizontal: true, showsHorizontalScrollIndicator: false, style: styles.carousel, contentContainerStyle: styles.cards })}>
        {displayedRooms.map((room) => {
          const visualGenre = roomVisualGenre(room.genres);
          const palette = roomPalettes[visualGenre];
          const genreLabel = room.genres[0] || 'Music';
          return (
          <Pressable key={room.id} style={[styles.card, grid && styles.gridCard, wideGrid && styles.wideGridCard]} accessibilityRole="button"
            onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/room/[id]', params: { id: room.id } }); }}
            accessibilityLabel={`Room, ${room.ended ? 'Ended' : room.role === 'participant' ? 'Joined' : room.role === 'host' ? 'Host' : 'Visitor'}, ${room.name}, ${room.visibility === 'private' ? 'private' : 'public'}, ${genreLabel}. ${room.listeners} listening.`}>
            <MaskedView style={styles.maskedInnerCard} maskElement={
              <Svg width="100%" height="100%" viewBox="0 0 148 192" preserveAspectRatio="none">
                <Path d="M20 0 H128 A20 20 0 0 1 148 20 V65 C148 74 136 77 136 87 V115 C136 125 148 128 148 137 V172 A20 20 0 0 1 128 192 H20 A20 20 0 0 1 0 172 V20 A20 20 0 0 1 20 0 Z" fill="#FFFFFF" />
              </Svg>
            }>
            <View style={styles.innerCard}>
            <Image accessible={false} source={roomArtwork[visualGenre]} resizeMode="cover" style={styles.artwork} />
            <View pointerEvents="none" style={[styles.artworkMask, { backgroundColor: palette.label }]}>
              {roomGradientLayers[visualGenre].map((backgroundImage, index) => <View key={index} style={[styles.meshLayer, { backgroundImage }]} />)}
            </View>
            <View pointerEvents="none" accessible={false} style={styles.decorationClip}>
              <Image accessible={false} source={require('../../../../assets/decorations/login-ribbon-gray.png')} resizeMode="contain" style={styles.ribbon} />
            </View>
            <View style={styles.roomTitleRow}>
              <Text numberOfLines={3} style={styles.roomName}>{room.name}</Text>
            </View>
            </View>
            </MaskedView>
            <Text numberOfLines={1} style={[styles.genreLabel, { color: palette.dark }]}>{genreLabel}</Text>
            <View pointerEvents="none" accessible={false} style={styles.disc}><RoomVinyl genre={visualGenre} size={148} /></View>
            <RoomMusicNotes color={palette.label} />
            <View pointerEvents="none" style={[styles.participantGlow, { backgroundImage: bottomGlow(visualGenre, colors.dark) }]} />
            <View style={styles.listeners}><RoomListeners showLive={false} total={room.listeners} participantIds={room.participantIds} /></View>
            {room.visibility === 'private' && <View style={styles.privateIcon}><Ionicons name="lock-closed" size={15} color="#FFFFFF" accessible={false} /></View>}
            <View style={styles.live}><LiveIndicator /></View>
          </Pressable>
          );
        })}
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
  card: { width: 164, height: 208, overflow: 'hidden', padding: 4, borderRadius: 26, backgroundColor: colors.dark ? colors.mutedSurface : colors.surface, borderWidth: 1.3, borderColor: colors.dark ? colors.border : '#D9D9D9', boxShadow: colors.dark ? '0px 5px 14px rgba(0,0,0,0.16)' : '0px 5px 14px rgba(110,95,135,0.07)' },
  maskedInnerCard: { flex: 1 },
  innerCard: { flex: 1, backgroundColor: colors.surface },
  artwork: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  artworkMask: { ...StyleSheet.absoluteFill, opacity: 0.86, isolation: 'isolate' },
  meshLayer: { ...StyleSheet.absoluteFill },
  genreLabel: { position: 'absolute', right: -27, top: 98, width: 70, lineHeight: 14, textAlign: 'center', transform: [{ rotate: '90deg' }], fontFamily: fonts.semibold, fontSize: 10 },
  ribbon: { position: 'absolute', width: 180, height: 161, right: -20, bottom: -30, opacity: 0.14 },
  decorationClip: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: 25 },
  roomTitleRow: { position: 'absolute', top: 51, left: 8, right: 8, alignItems: 'center', paddingHorizontal: 8 },
  roomName: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: '#FFFFFF', textAlign: 'center' },
  participantGlow: { position: 'absolute', height: 25, left: -1.5, right: -1.5, bottom: -1.5, borderBottomLeftRadius: 25, borderBottomRightRadius: 25 },
  listeners: { position: 'absolute', top: 10, left: 10, alignItems: 'center' },
  privateIcon: { position: 'absolute', top: 14, right: 14 },
  live: { position: 'absolute', bottom: 8, left: 10 },
  disc: { position: 'absolute', width: 152, height: 152, borderRadius: 76, padding: 2, backgroundColor: '#FFFFFF', left: '50%', marginLeft: -76, bottom: -76 },
});
