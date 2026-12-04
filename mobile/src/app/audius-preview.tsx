import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent, useEventListener } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppColors } from '../theme/useAppColors';
import { fonts } from '../theme/fonts';

const source = { uri: 'https://api.audius.co/v1/tracks/yNxE28E/stream', contentType: 'progressive' } as const;

export default function AudiusPreviewRoute() {
  return __DEV__ ? <AudiusPreview /> : null;
}

function AudiusPreview() {
  const colors = useAppColors();
  const player = useVideoPlayer(source, instance => { instance.timeUpdateEventInterval = 0.25; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const progress = useEvent(player, 'timeUpdate');
  const currentTime = progress?.currentTime ?? player.currentTime;
  const [completed, setCompleted] = useState(false);
  useEventListener(player, 'playToEnd', () => setCompleted(true));

  const ready = status === 'readyToPlay';
  const message = error?.message ?? (status === 'error' ? 'Unable to load the Audius stream.'
    : completed ? 'Playback finished' : isPlaying ? 'Playing' : !ready ? 'Loading stream…'
      : currentTime > 0 ? 'Paused' : 'Ready to play');

  function toggle() {
    if (isPlaying) {
      player.pause();
      return;
    }
    setCompleted(false);
    if (completed) player.replay();
    else player.play();
  }

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}>
      <Ionicons name="arrow-back" size={26} color={colors.text} />
    </Pressable>
    <View style={styles.content}>
      <Text style={[styles.title, { color: colors.text }]}>Audius playback test</Text>
      <Text style={[styles.label, { color: colors.text }]}>Mercy In The Dirt · yaneisy</Text>
      <Text accessibilityLiveRegion="polite" style={[styles.label, { color: colors.textSecondary }]}>{message}</Text>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{currentTime.toFixed(1)} / {player.duration.toFixed(1)} s</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? 'Pause' : 'Play'} disabled={!ready && !isPlaying}
        onPress={toggle} style={[styles.play, { backgroundColor: colors.primary, opacity: ready || isPlaying ? 1 : 0.45 }]}>
        <Ionicons name={isPlaying ? 'pause' : 'play'} size={26} color="#FFFFFF" />
      </Pressable>
      <Pressable accessibilityRole="button" disabled={!ready || player.duration <= 5}
        onPress={() => { setCompleted(false); player.seekBy(player.duration - 5 - player.currentTime); }} style={styles.seek}>
        <Text style={[styles.label, { color: colors.primary }]}>Seek to last 5 seconds</Text>
      </Pressable>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  back: { alignSelf: 'flex-start', padding: 16 },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingHorizontal: 24 },
  title: { fontFamily: fonts.bold, fontSize: 24 },
  label: { fontFamily: fonts.medium, fontSize: 15, textAlign: 'center' },
  play: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center' },
  seek: { padding: 10 },
});
