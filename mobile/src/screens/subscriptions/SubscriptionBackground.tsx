import { StyleSheet, View } from 'react-native';

// Feathered, overlapping ellipses form a soft diagonal ribbon of brand color.
export default function SubscriptionBackground() {
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden style={styles.background}>
    <View style={styles.peachCloud} />
    <View style={styles.coralCloud} />
    <View style={styles.orangeRibbon} />
    <View style={styles.apricotTail} />
  </View>;
}

const styles = StyleSheet.create({
  background: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: '#FFFEFC' },
  peachCloud: {
    position: 'absolute', top: '-12%', left: '-22%', width: '104%', height: '85%',
    transform: [{ rotate: '-16deg' }],
    backgroundImage: 'radial-gradient(ellipse closest-side at 50% 50%, rgba(255,190,153,0.78) 0%, rgba(255,205,176,0.68) 28%, rgba(255,222,204,0.4) 55%, rgba(255,238,225,0.12) 78%, transparent 100%)',
  },
  coralCloud: {
    position: 'absolute', top: '10%', right: '-31%', width: '110%', height: '94%',
    transform: [{ rotate: '16deg' }],
    backgroundImage: 'radial-gradient(ellipse closest-side at 50% 50%, rgba(255,112,78,0.62) 0%, rgba(255,143,111,0.5) 32%, rgba(255,184,153,0.28) 58%, rgba(255,217,192,0.08) 80%, transparent 100%)',
  },
  orangeRibbon: {
    position: 'absolute', top: '41%', right: '-8%', width: '65%', height: '64%',
    transform: [{ rotate: '32deg' }],
    backgroundImage: 'radial-gradient(ellipse closest-side at 50% 50%, rgba(255,77,36,0.82) 0%, rgba(255,102,57,0.64) 27%, rgba(255,147,98,0.35) 53%, rgba(255,191,146,0.12) 76%, transparent 100%)',
  },
  apricotTail: {
    position: 'absolute', top: '62%', right: '10%', width: '79%', height: '45%',
    transform: [{ rotate: '40deg' }],
    backgroundImage: 'radial-gradient(ellipse closest-side at 50% 50%, rgba(255,157,85,0.5) 0%, rgba(255,186,132,0.3) 40%, rgba(255,215,176,0.1) 72%, transparent 100%)',
  },
});
