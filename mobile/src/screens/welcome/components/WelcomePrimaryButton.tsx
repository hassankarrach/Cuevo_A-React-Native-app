import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import { useAppColors } from '../../../theme/useAppColors';
import { fonts } from '../../../theme/fonts';

const HANDLE = 50;
const INSET = 3;

export default function WelcomePrimaryButton({ onPress, blurTarget }: { onPress: () => void; blurTarget?: RefObject<ComponentRef<typeof View> | null> }) {
  const colors = useAppColors();
  const [width, setWidth] = useState(0), [reduceMotion, setReduceMotion] = useState(true);
  const [position] = useState(() => new Animated.Value(0));
  const completed = useRef(false), mounted = useRef(true), startX = useRef(0), cancelled = useRef(false);
  const travel = Math.max(0, width - HANDLE - INSET * 2);
  useEffect(() => {
    mounted.current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted.current) setReduceMotion(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted.current = false; subscription.remove(); position.stopAnimation(); };
  }, [position]);
  const reset = useCallback(() => {
    completed.current = false;
    if (reduceMotion) position.setValue(0);
    else Animated.spring(position, { toValue: 0, damping: 22, stiffness: 250, mass: 0.7, useNativeDriver: true }).start();
  }, [position, reduceMotion]);
  const finish = useCallback(() => {
    if (completed.current || !travel) return;
    completed.current = true;
    const proceed = () => {
      if (!mounted.current) return;
      onPress();
      // Opening account setup does not leave a completed handle behind on return.
      position.setValue(0); completed.current = false;
    };
    if (reduceMotion) { position.setValue(travel); proceed(); }
    else Animated.timing(position, { toValue: travel, duration: 150, useNativeDriver: true }).start(({ finished }) => { if (finished) proceed(); });
  }, [onPress, position, reduceMotion, travel]);
  return <View
    accessible accessibilityRole="button" accessibilityLabel="Get started"
    accessibilityHint="Swipe the arrow to the right, or double tap to get started."
    accessibilityActions={[{ name: 'activate', label: 'Get started' }]}
    onAccessibilityTap={finish} onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'activate') finish(); }}
    onLayout={event => { const next = event.nativeEvent.layout.width; if (next !== width) { position.stopAnimation(); position.setValue(0); completed.current = false; setWidth(next); } }}
    style={styles.shadow}
  >
    <View style={[styles.track, { backgroundColor: colors.glass, borderColor: colors.glassBorder }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={45} tint="light" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.glass }]} />
        <View style={styles.sheen} />
      </View>
      <Animated.View pointerEvents="none" style={[styles.copy, { opacity: position.interpolate({ inputRange: [0, Math.max(1, travel * 0.65)], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Swipe to get started</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.textSecondary} />
      </Animated.View>
      <Animated.View
        onStartShouldSetResponder={event => !completed.current && travel > 0 && event.nativeEvent.touches.length === 1}
        onResponderGrant={event => { startX.current = event.nativeEvent.pageX; cancelled.current = false; position.stopAnimation(); position.setValue(0); }}
        onResponderMove={event => {
          if (event.nativeEvent.touches.length > 1) { cancelled.current = true; reset(); return; }
          if (!completed.current && !cancelled.current) position.setValue(Math.min(travel, Math.max(0, event.nativeEvent.pageX - startX.current)));
        }}
        onResponderRelease={event => { if (!cancelled.current && event.nativeEvent.pageX - startX.current >= travel * 0.8) finish(); else reset(); }}
        onResponderTerminate={reset} onResponderTerminationRequest={() => true}
        accessible={false} style={[styles.handle, { transform: [{ translateX: position }] }]}>
        <View pointerEvents="none" style={styles.handleLight} />
        <Ionicons name="arrow-forward" size={26} color="#FFFFFF" />
      </Animated.View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  shadow: { height: 56, borderRadius: 28, boxShadow: '0px 7px 22px rgba(71,43,26,0.08)' },
  track: { flex: 1, borderRadius: 28, borderWidth: 1.5, overflow: 'hidden' },
  sheen: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.4), rgba(255,255,255,0) 60%)' },
  copy: { ...StyleSheet.absoluteFill, left: HANDLE + INSET + 12, right: 14, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  label: { fontFamily: fonts.medium, fontSize: 15, letterSpacing: 0.15 },
  handle: { position: 'absolute', left: INSET - 1.5, top: INSET - 1.5, width: HANDLE, height: HANDLE, borderRadius: HANDLE / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#FF4D24', backgroundImage: 'linear-gradient(145deg, #FF8658 0%, #FF4D24 80%)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.65)', boxShadow: '0px 3px 9px rgba(255,77,36,0.2)' },
  handleLight: { ...StyleSheet.absoluteFill, backgroundImage: 'radial-gradient(ellipse farthest-corner at 30% 0%, rgba(255,255,255,0.3), transparent 75%)' },
});
