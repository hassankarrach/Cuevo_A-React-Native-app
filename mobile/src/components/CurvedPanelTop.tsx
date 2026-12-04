import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export default function CurvedPanelTop({ width, fill }: { width: number; fill: string }) {
  return (
    <Svg pointerEvents="none" accessible={false} width={width} height={64} viewBox={`0 0 ${width} 64`} style={styles.curve}>
      <Path d={`M0 26 Q12 0 32 0 H${width * 0.23} C${width * 0.32} 0 ${width * 0.34} 36 ${width * 0.5} 36 S${width * 0.68} 0 ${width * 0.77} 0 H${width - 32} Q${width} 0 ${width} 26 V64 H0 Z`} fill={fill} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  curve: { position: 'absolute', top: -40, left: 0 },
});
