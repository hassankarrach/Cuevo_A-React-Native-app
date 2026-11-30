import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
  // Only an uncached first mount gets a minimum skeleton duration.
  const [minimumElapsed, setMinimumElapsed] = useState(() => !roomsLoading && !playlistsLoading);
  useEffect(() => {
    if (minimumElapsed) return;
    const timer = setTimeout(() => setMinimumElapsed(true), 2000);
    return () => clearTimeout(timer);
  }, [minimumElapsed]);
  const loading = roomsLoading || playlistsLoading || !minimumElapsed;
  useFocusEffect(useCallback(() => {
    void refreshRooms(); void refreshPlaylists();
  }, [refreshRooms, refreshPlaylists]));
  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.sections, { paddingBottom: 65 + Math.max(insets.bottom, 16) + 24 }]}>
        <View style={styles.hero}><HomeHero /></View>
        {loading ? <HomeSkeleton /> : <>
          <HomeRooms />
          <HomePlaylists />
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: AppColors) => StyleSheet.create({
  hero: { marginTop: 10 },
  sections: { flexGrow: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: 20 },
});
