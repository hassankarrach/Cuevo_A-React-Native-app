import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import AssistantModal from '../../features/assistant/AssistantModal';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import HomeSkeleton from './components/HomeSkeleton';
import HomeHero from './components/HomeHero';
import HomeRooms from './components/HomeRooms';
import HomePlaylists from './components/HomePlaylists';

// Temporary loading preview; replace the timer with real data readiness later.
const HOME_LOADING_DELAY_MS = 2000;

export default function HomeScreen() {
  const colors = useAppColors();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [assistantOpen, setAssistantOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    setLoading(true);
    const timer = setTimeout(() => setLoading(false), HOME_LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []));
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
      <Pressable onPress={() => setAssistantOpen(true)} accessibilityRole="button" accessibilityLabel="Open Cuevo assistant" style={({ pressed }) => [styles.assistant, { bottom: 78 + Math.max(insets.bottom, 16) }, pressed && { opacity: 0.75 }]}><Ionicons name="sparkles" size={25} color="#FFFFFF" /></Pressable>
      {assistantOpen && <AssistantModal onClose={() => setAssistantOpen(false)} />}
    </SafeAreaView>
  );
}

const makeStyles = (colors: AppColors) => StyleSheet.create({
  assistant: { position: 'absolute', right: 20, width: 54, height: 54, borderRadius: 27, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 5px 18px rgba(255,77,36,0.22)' },
  hero: { marginTop: 10 },
  sections: { flexGrow: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: 20 },
});
