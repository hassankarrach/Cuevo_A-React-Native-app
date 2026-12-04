import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useServerRooms } from '../../state/ServerRoomsContext';
import { usePlaylists } from '../../state/PlaylistsContext';
import HomeSkeleton from './components/HomeSkeleton';
import HomeHero from './components/HomeHero';
import HomeRooms from './components/HomeRooms';
import HomePlaylists from './components/HomePlaylists';

export default function HomeScreen() {
  const colors = useAppColors();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const { loading: roomsLoading, refresh: refreshRooms } = useServerRooms();
  const { loading: playlistsLoading, refresh: refreshPlaylists } = usePlaylists();
  useFocusEffect(useCallback(() => {
    void refreshRooms(); void refreshPlaylists();
  }, [refreshRooms, refreshPlaylists]));
  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.sections, { paddingBottom: 65 + Math.max(insets.bottom, 16) + 24 }]}>
        <View style={styles.hero}><HomeHero /></View>
        {roomsLoading ? <HomeSkeleton section="rooms" /> : <HomeRooms />}
        {playlistsLoading ? <HomeSkeleton section="playlists" /> : <HomePlaylists />}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: AppColors) => StyleSheet.create({
  hero: { marginTop: 10 },
  sections: { flexGrow: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: 20 },
});
