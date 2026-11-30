import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

const paths = [ [-66, -74], [-38, -100], [0, -88], [40, -103], [68, -70], [-76, -15], [76, -23] ];

export default function RoomMusicNotes({ color }: { color: string }) {
  const [progress] = useState(() => paths.map(() => new Animated.Value(0)));
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useFocusEffect(useCallback(() => {
    progress.forEach(value => value.setValue(0));
    if (reduceMotion) return;
    let active = true;
    const animations = progress.map((value, index) => {
      const animation = Animated.timing(value, {
        toValue: 1, duration: 4200, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
      });
      const emit = () => {
        if (!active) return;
        value.setValue(0);
        animation.start(({ finished }) => { if (active && finished) emit(); });
      };
      const timer = setTimeout(emit, index * 430);
      return { animation, timer };
    });
    return () => {
      active = false;
      animations.forEach(({ animation, timer }) => { clearTimeout(timer); animation.stop(); });
      progress.forEach(value => value.setValue(0));
    };
  }, [progress, reduceMotion]));
  return <View pointerEvents="none" accessible={false} style={styles.layer}>
    {paths.map(([x, y], index) => <Animated.View key={index} style={[styles.note, {
      opacity: progress[index].interpolate({ inputRange: [0, 0.25, 0.65, 1], outputRange: [0, 0.34, 0.22, 0] }),
      transform: [
        { translateX: progress[index].interpolate({ inputRange: [0, 1], outputRange: [0, x] }) },
        { translateY: progress[index].interpolate({ inputRange: [0, 1], outputRange: [0, y] }) },
        { rotate: progress[index].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${index % 2 ? 22 : -22}deg`] }) },
        { scale: progress[index].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }) },
      ],
    }]}><Ionicons name={index % 2 ? 'musical-note' : 'musical-notes'} size={index % 3 ? 14 : 17} color={color} /></Animated.View>)}
  </View>;
}
const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  note: { position: 'absolute', left: '50%', top: '82%', marginLeft: -8, marginTop: -8 },
});
