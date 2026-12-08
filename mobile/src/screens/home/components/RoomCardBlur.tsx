import { useThemedStyles } from '../../../theme/useThemedStyles';
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, FeGaussianBlur, Filter, LinearGradient, Path, Stop } from 'react-native-svg';

/** A blurred wave of color, rendered behind the card's sharp content. */
export default function RoomCardBlur({ colors }: { colors: readonly [string, string, string] }) {
  const styles = useThemedStyles(baseStyles);

  const id = useId().replace(/:/g, '');
  const gradient = `roomTint${id}`;
  const blur = `roomBlur${id}`;

  return (
    <View pointerEvents="none" accessible={false} style={styles.background}>
      <Svg width="100%" height="100%" viewBox="0 0 164 110" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="70%">
            <Stop offset="0" stopColor={colors[0]} stopOpacity="0.85" />
            <Stop offset="0.52" stopColor={colors[1]} stopOpacity="0.75" />
            <Stop offset="1" stopColor={colors[2]} stopOpacity="0.8" />
          </LinearGradient>
          <Filter id={blur} x="-50%" y="-50%" width="200%" height="200%">
            <FeGaussianBlur stdDeviation="14" />
          </Filter>
        </Defs>
        <Path
          d="M-30 -35 H194 V42 C152 10 123 15 92 40 C59 68 28 14 -30 51 Z"
          fill={`url(#${gradient})`}
          filter={`url(#${blur})`}
        />
      </Svg>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  background: { position: 'absolute', top: 0, left: 0, right: 0, height: 110, overflow: 'hidden' },
});
