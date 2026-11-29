import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Text, type StyleProp, type TextStyle } from 'react-native';

/** Presentation only: the complete response remains in conversation history. */
export default function TypewriterReply({ text, animate, style, onComplete }: { text: string; animate: boolean; style: StyleProp<TextStyle>; onComplete?: () => void }) {
  const characters = useMemo(() => Array.from(text), [text]);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(0);
  const cursor = useRef(0);
  const notified = useRef(false);
  useEffect(() => {
    if (!notified.current && (!animate || reduceMotion === true || visible >= characters.length)) {
      notified.current = true;
      onComplete?.();
    }
  }, [animate, reduceMotion, visible, characters.length, onComplete]);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); }).catch(() => { if (mounted) setReduceMotion(true); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useFocusEffect(useCallback(() => {
    if (!animate || reduceMotion !== false || cursor.current >= characters.length) return;
    // Short replies appear character by character; long replies finish within about 3 seconds.
    const step = Math.max(1, Math.ceil(characters.length / 150));
    const timer = setInterval(() => {
      cursor.current = Math.min(characters.length, cursor.current + step);
      setVisible(cursor.current);
      if (cursor.current === characters.length) clearInterval(timer);
    }, 20);
    return () => clearInterval(timer);
  }, [animate, reduceMotion, characters.length]));
  return <Text selectable accessible accessibilityLabel={text} style={style}>
    {!animate || reduceMotion ? text : characters.slice(0, visible).join('')}
  </Text>;
}
