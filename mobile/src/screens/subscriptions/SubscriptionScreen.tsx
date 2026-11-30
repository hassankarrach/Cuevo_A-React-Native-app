import { useThemedStyles } from '../../theme/useThemedStyles';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import SubscriptionBackground from './SubscriptionBackground';

import { useBilling } from '../../state/BillingContext';
import PrimaryButton from '../../components/PrimaryButton';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';

// Illustration controls — save this file to see changes with Fast Refresh.
const illustrationLayout = {
  scale: 1.3,       // 1 = current size; 1.2 = 20% larger
  x: 0,           // positive moves right; negative moves left
  y: 80,           // positive moves down; negative moves up
  rotation: 0,    // degrees, clockwise
  overlap: 64,    // how far the headline tucks beneath the illustration
};

// Headline controls — independent of the illustration and other content.
const headlineLayout = {
  x: 0,       // positive moves right; negative moves left
  y: -160,     // negative moves up; positive moves down
  scale: 1,   // size multiplier
};

const benefits = [
  { icon: 'albums' as const, label: 'More space for your playlists' },
  { icon: 'radio' as const, label: 'More rooms to bring people together' },
  { icon: 'people' as const, label: 'All the ways you already collaborate' },
];

export default function SubscriptionScreen() {
  const styles = useThemedStyles(baseStyles);

  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const artworkSize = Math.min(width - 44, height * 0.26);
  const { selectedMethod } = useBilling();
  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <SubscriptionBackground />
    <View style={styles.hero}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.heroSafe}>
        <View style={styles.closeRow}>
          <View style={styles.badge}>
            <Ionicons name="sparkles" size={14} color={colors.primary} accessible={false} />
            <Text style={styles.badgeLabel}>Cuevo Plus</Text>
          </View>

          <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} accessibilityRole="button" accessibilityLabel="Close Cuevo Plus" style={styles.close}>
            <Ionicons name="close" size={25} color={colors.text} accessible={false} />
          </Pressable>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.heroContent}>
          <Image source={require('../../../assets/illustrations/cuevo-plus-reaching.png')} accessible={false} resizeMode="contain" style={[styles.illustration, {
            width: artworkSize,
            height: artworkSize,
            marginBottom: -illustrationLayout.overlap,
            transform: [
              { translateX: illustrationLayout.x },
              { translateY: illustrationLayout.y },
              { rotate: `${illustrationLayout.rotation}deg` },
              { scale: illustrationLayout.scale },
            ],
          }]} />
          <Text accessibilityRole="header" style={[styles.headline, {
            transform: [
              { translateX: headlineLayout.x },
              { translateY: headlineLayout.y },
              { scale: headlineLayout.scale },
            ],
          }]}>More music.{'\n'}<Text style={styles.headlineAccent}>More together.</Text></Text>
          <View style={styles.benefits}>
            {benefits.map(benefit => <View key={benefit.icon} style={styles.benefit}>
              <Ionicons name={benefit.icon} size={18} color={colors.primary} accessible={false} />
              <Text style={styles.benefitLabel}>{benefit.label}</Text>
            </View>)}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
    <View style={[styles.footer, { backgroundColor: '#FFFCF8', paddingBottom: Math.max(insets.bottom, 20) + 12, paddingLeft: Math.max(insets.left, 20), paddingRight: Math.max(insets.right, 20) }]}>
      <Svg pointerEvents="none" accessible={false} width={width} height={64} viewBox={`0 0 ${width} 64`} style={styles.footerCurve}>
        <Path d={`M0 26 Q12 0 32 0 H${width * 0.23} C${width * 0.32} 0 ${width * 0.34} 36 ${width * 0.5} 36 S${width * 0.68} 0 ${width * 0.77} 0 H${width - 32} Q${width} 0 ${width} 26 V64 H0 Z`} fill="#FFFCF8" />
      </Svg>
      <View accessibilityLabel="99 DH" style={styles.priceRow}><Text style={styles.price}>99</Text><Text style={styles.currency}>DH</Text></View>
      <Text style={[styles.planBadgeLabel, { color: '#A35D39' }]}>YOUR NEXT UPGRADE</Text>
      <Text style={[styles.planName, { color: '#231B18' }]}>Cuevo Plus</Text>
      <PrimaryButton label="Continue" onPress={() => selectedMethod ? router.push('/subscribe') : router.push({ pathname: '/payment', params: { from: 'subscription' } })} showArrow />
    </View>
  </View>;
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8' },
  hero: { flex: 1, minHeight: 0, overflow: 'hidden' },
  heroSafe: { flex: 1 },
  closeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 16, paddingTop: 4 },
  close: { position: 'absolute', right: 16, top: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heroContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 22, paddingTop: 0, paddingBottom: 36 },
  illustration: { zIndex: 3 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#FFE1CE' },
  badgeLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },
  headline: { zIndex: 2, fontFamily: fonts.bold, fontSize: 38, lineHeight: 46, letterSpacing: -1.5, color: colors.text, textAlign: 'center', marginTop: 0 },
  headlineAccent: { color: colors.primary },
  benefits: { alignItems: 'stretch', gap: 8, marginTop: 'auto', paddingTop: 18, width: '100%' },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 9, width: '100%', minHeight: 42, paddingHorizontal: 15, paddingVertical: 9, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.74)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' },
  benefitLabel: { flex: 1, textAlign: 'left', fontFamily: fonts.medium, fontSize: 12, lineHeight: 18, color: colors.text },
  footer: { backgroundColor: '#FFFCF8', paddingTop: 40, marginTop: 40 },
  footerCurve: { position: 'absolute', top: -40, left: 0 },
  planBadgeLabel: { fontFamily: fonts.semibold, fontSize: 10, lineHeight: 16, letterSpacing: 1.8, color: '#A35D39', textAlign: 'center' },
  priceRow: { position: 'absolute', top: -42, left: 0, right: 0, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 5 },
  price: { fontFamily: fonts.bold, fontSize: 54, lineHeight: 66, letterSpacing: -2.5, color: '#FF6B2C' },
  currency: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, color: '#FF6B2C' },
  planName: { fontFamily: fonts.regular, fontSize: 12, color: colors.text, textAlign: 'center', marginTop: 6, marginBottom: 22 },
});
