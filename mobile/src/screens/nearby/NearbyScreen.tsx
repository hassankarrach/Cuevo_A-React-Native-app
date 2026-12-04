import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { useNearbyScan } from './useNearbyScan';
import CurvedPanelTop from '../../components/CurvedPanelTop';
import { NearbyMap } from './components/NearbyMap';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';

export default function NearbyScreen() {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const screenRef = useRef<ComponentRef<typeof View>>(null);
  const radarRef = useRef<ComponentRef<typeof View>>(null);
  const [mapAnchor, setMapAnchor] = useState<{ x: number; y: number }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const panelHeight = height * 0.5 + 24;
  const size = Math.max(100, Math.min(width * 0.69, height * 0.5 - insets.top - 128, 310));
  const { request } = useServerRooms();
  const { phase, rooms: nearbyRooms, error, start, stop } = useNearbyScan(request);
  const searching = phase === 'searching' || phase === 'lookingUp';
  const status = phase === 'searching' ? 'Searching nearby…'
    : phase === 'lookingUp' ? 'Checking room access…'
      : phase === 'paused' ? 'Search paused'
        : error ? 'Scan unavailable'
          : phase === 'results' ? `${nearbyRooms.length} ${nearbyRooms.length === 1 ? 'room' : 'rooms'} nearby` : 'Scan for rooms';
  const [reduceMotion, setReduceMotion] = useState(true);
  const [breath] = useState(() => new Animated.Value(0));
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  useFocusEffect(useCallback(() => {
    const animation = Animated.parallel([
      Animated.loop(Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
        Animated.timing(breath, { toValue: 0, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      ])),
      Animated.loop(Animated.timing(turn, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true, isInteraction: false })),
    ]);
    function update() {
      animation.stop();
      breath.setValue(0);
      turn.setValue(0);
      if (searching && !reduceMotion && AppState.currentState === 'active') animation.start();
    }
    update();
    const subscription = AppState.addEventListener('change', update);
    return () => { subscription.remove(); animation.stop(); };
  }, [breath, turn, searching, reduceMotion]));

  return <View ref={screenRef} style={styles.screen}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <View style={styles.map} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <NearbyMap anchor={mapAnchor} />
      <View style={styles.mapWash} />
    </View>
    <View style={styles.safe}>
      <View style={[styles.header, { paddingTop: insets.top + 12, backgroundColor: colors.surface }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to rooms" onPress={() => router.canGoBack() ? router.back() : router.replace('/rooms')} style={styles.back}><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>Nearby rooms</Text>
        <View style={styles.headerSpacer} />
      </View>
      <View style={styles.center}>
          <View ref={radarRef} onLayout={() => {
            if (screenRef.current) radarRef.current?.measureLayout(screenRef.current, (x, y, w, h) => setMapAnchor({ x: x + w / 2, y: y + h / 2 }));
          }} style={[styles.radarStage, { width: size, height: size }]} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.radarTint} />
            {[1, 0.68, 0.36].map(scale => <View key={scale} style={[styles.ring, { width: size * scale, height: size * scale, borderRadius: size }]} />)}
            <Animated.View style={[styles.pulse, { opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.35] }), transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]} />
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: searching ? 1 : 0, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
              <Svg width="100%" height="100%" viewBox="0 0 300 300">
                <Path d="M150 150 L150 1 A149 149 0 0 1 299 150 Z" fill="#FF8E45" fillOpacity={0.24} />
                <Path d="M150 150 L299 150" stroke="#F3914C" strokeWidth="1" />
              </Svg>
            </Animated.View>
            <View style={styles.youHalo}><View style={styles.youDot}><Ionicons name="musical-note" size={19} color="#fff" /></View></View>
          </View>
        <Text style={styles.attribution}>© OpenStreetMap contributors</Text>
      </View>
      <View style={[styles.panel, { height: panelHeight, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View pointerEvents="none" style={[styles.panelSurface, { backgroundColor: colors.canvas }]}>
          <CurvedPanelTop width={width} fill={colors.canvas} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={searching ? 'Stop searching' : 'Scan nearby'}
          onPress={searching ? stop : () => { void start(); }}
          style={({ pressed }) => [styles.scanButton, pressed && styles.scanPressed]}>
          {searching ? <Ionicons name="close" size={26} color="#FFFFFF" accessible={false} /> : (
            <Svg width={28} height={28} viewBox="0 0 28 28" accessible={false}>
              <Path d="M4 10V7a3 3 0 0 1 3-3h3m8 0h3a3 3 0 0 1 3 3v3m0 8v3a3 3 0 0 1-3 3h-3m-8 0H7a3 3 0 0 1-3-3v-3m4-4h12"
                fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          )}
        </Pressable>
        <View style={styles.panelContent}>
          <View style={styles.panelHeading} accessibilityLiveRegion="polite">
            <Text accessibilityRole="header" style={styles.statusTitle}>{status}</Text>
          </View>
          <ScrollView style={styles.results} contentContainerStyle={styles.resultsContent} showsVerticalScrollIndicator={false}>
            {!!error && <Text accessibilityRole="alert" style={styles.emptyLabel}>{error}</Text>}
            {nearbyRooms.map(room => (
              <Pressable key={room.id} accessibilityRole="button" accessibilityLabel={`Open ${room.name}`} onPress={() => router.push({ pathname: '/room/[id]', params: { id: room.id } })} style={({ pressed }) => [styles.resultRow, pressed && styles.resultPressed]}>
                <View style={styles.resultIcon}><Ionicons name={room.visibility === 'private' ? 'lock-closed' : 'radio'} size={20} color={colors.primary} accessible={false} /></View>
                <View style={styles.resultCopy}>
                  <Text numberOfLines={1} style={styles.roomName}>{room.name}</Text>
                  <Text style={styles.roomDetail}>{room.visibility === 'private' ? 'Private room' : 'Public room'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} accessible={false} />
              </Pressable>
            ))}
            {!nearbyRooms.length && !error && phase === 'results' && <Text style={styles.emptyLabel}>No rooms nearby</Text>}
          </ScrollView>
        </View>
      </View>
    </View>
  </View>;
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F5F1' },
  map: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  mapWash: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(255,253,248,0.16)' },
  safe: { flex: 1 },
  header: { zIndex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, gap: 12 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 21, color: colors.text },
  headerSpacer: { width: 44 },
  center: { flex: 1, minHeight: 0, justifyContent: 'center', alignItems: 'center', gap: 10, paddingBottom: 4 },
  radarStage: { alignItems: 'center', justifyContent: 'center' },
  radarTint: { ...StyleSheet.absoluteFill, borderRadius: 300, backgroundColor: 'rgba(255,194,112,0.18)' },
  ring: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(213,148,69,0.28)' },
  pulse: { ...StyleSheet.absoluteFill, borderRadius: 300, borderWidth: 1, borderColor: '#E7863F', backgroundColor: '#FFD896' },
  youHalo: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.65)', alignItems: 'center', justifyContent: 'center' },
  youDot: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFF', boxShadow: '0 4px 18px rgba(213,93,33,0.25)' },
  panel: { paddingTop: 84, paddingHorizontal: 24 },
  panelSurface: { position: 'absolute', top: 64, left: 0, right: 0, bottom: 0 },
  panelContent: { flex: 1, width: '100%', maxWidth: 552, alignSelf: 'center' },
  panelHeading: { alignItems: 'center', paddingBottom: 12 },
  results: { flex: 1 },
  resultsContent: { paddingBottom: 8 },
  scanButton: { position: 'absolute', top: 12, alignSelf: 'center', zIndex: 1, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, backgroundImage: 'linear-gradient(145deg, #FF8658 0%, #FF4D24 80%)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.65)', alignItems: 'center', justifyContent: 'center', boxShadow: '0px 5px 16px rgba(255,77,36,0.2)' },
  scanPressed: { opacity: 0.85, transform: [{ scale: 0.96 }] },
  resultRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  resultPressed: { opacity: 0.65 },
  resultIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#FFF1E5', alignItems: 'center', justifyContent: 'center' },
  resultCopy: { flex: 1, minWidth: 0, gap: 5 },
  roomName: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  roomDetail: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary },
  emptyLabel: { fontFamily: fonts.regular, fontSize: 13, textAlign: 'center', color: colors.textSecondary },
  statusTitle: { fontFamily: fonts.semibold, fontSize: 17, textAlign: 'center', color: colors.text },
  attribution: { fontFamily: fonts.regular, fontSize: 9, color: '#716460', textAlign: 'center' },
});
