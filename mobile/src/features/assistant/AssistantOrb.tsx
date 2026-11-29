import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useState } from 'react';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../theme/fonts';
import { useAppColors } from '../../theme/useAppColors';

export default function AssistantOrb() {
  const colors = useAppColors();
  const background = colors.dark ? colors.canvas : '#FFFFFF';
  const clearBackground = colors.dark ? 'rgba(12,13,12,0)' : 'rgba(255,255,255,0)';
  const [hasFrame, setHasFrame] = useState(false);
  const player = useVideoPlayer(require('../../../assets/illustrations/orb.mp4'), instance => {
    instance.loop = true;
    instance.muted = true;
    instance.audioMixingMode = 'mixWithOthers';
  });
  useFocusEffect(useCallback(() => {
    function update() {
      if (AppState.currentState === 'active') player.play();
      else player.pause();
    }
    update();
    const subscription = AppState.addEventListener('change', update);
    return () => { subscription.remove(); player.pause(); };
  }, [player]));
  return <View style={styles.container}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden style={[styles.surface, { backgroundColor: background }]}>
    <VideoView player={player} nativeControls={false} contentFit="cover" surfaceType="textureView"
      onFirstFrameRender={() => setHasFrame(true)} style={[styles.video, { opacity: hasFrame ? 1 : 0 }]} />
      {hasFrame && colors.dark && <View style={styles.invert} />}
      {hasFrame && <View style={styles.orange} />}
      <View style={[styles.edgeFade, { backgroundImage: `radial-gradient(circle closest-side at 50% 50%, ${clearBackground} 62%, ${clearBackground} 72%, ${background} 100%)` }]} />
    </View>
    <View pointerEvents="none" style={styles.brand} accessibilityLabel="Cuevo AI">
      <View style={styles.logoFrame}><Image source={require('../../../assets/brand/cuevo-flow-wordmark.png')} resizeMode="contain" style={styles.logo} accessible={false} /></View>
      <View style={styles.badge}><Text style={styles.badgeText}>AI</Text></View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', flex: 1, minHeight: 140, maxHeight: 320, alignSelf: 'center', justifyContent: 'center' },
  surface: { width: '116%', maxWidth: 420, height: '100%', alignSelf: 'center', backgroundColor: '#FFFFFF', isolation: 'isolate' },
  brand: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  logoFrame: { width: 118, height: 32, alignItems: 'center', justifyContent: 'center' },
  logo: { position: 'absolute', width: 164, height: 54.67, tintColor: '#FFFFFF' },
  badge: { height: 27, minWidth: 35, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 8, backgroundColor: '#FFFFFF', backgroundImage: 'linear-gradient(145deg, #FFFFFF 10%, #FFE4D5 100%)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', boxShadow: '0px 3px 10px rgba(110,29,5,0.16)' },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.5, color: '#C43D20' },
  invert: { ...StyleSheet.absoluteFill, backgroundColor: '#FFFFFF', mixBlendMode: 'difference' },
  orange: { ...StyleSheet.absoluteFill, backgroundColor: '#FF4D24', mixBlendMode: 'color' },
  edgeFade: { ...StyleSheet.absoluteFill },
  video: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
});
