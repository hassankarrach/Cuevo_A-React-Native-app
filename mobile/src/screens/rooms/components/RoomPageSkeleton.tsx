import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SkeletonPulse } from '../../../components/skeletons/CardSkeletons';
import { useAppColors } from '../../../theme/useAppColors';

export default function RoomPageSkeleton() {
  const colors = useAppColors();
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}>
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
      <View style={[styles.bone, styles.title]} />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <SkeletonPulse label="Loading room">
        <View style={styles.card}>
          <View style={[styles.bone, styles.cover]} />
          <View style={[styles.bone, styles.cardTitle]} />
          <View style={[styles.bone, styles.cardCopy]} />
          <View style={styles.controls}><View style={[styles.bone, styles.control]} /><View style={[styles.bone, styles.play]} /><View style={[styles.bone, styles.control]} /></View>
        </View>
        <View style={[styles.bone, styles.sectionTitle]} />
        <View style={styles.people}>{[0, 1, 2, 3].map(index => <View key={index} style={[styles.bone, styles.avatar]} />)}</View>
        <View style={styles.tabs}><View style={[styles.bone, styles.tab]} /><View style={[styles.bone, styles.tab]} /></View>
        {[0, 1, 2].map(index => <View key={index} style={styles.track}><View style={[styles.bone, styles.art]} /><View style={styles.trackCopy}><View style={[styles.bone, styles.trackTitle]} /><View style={[styles.bone, styles.trackArtist]} /></View></View>)}
      </SkeletonPulse>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFCF8' },
  header: { height: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingTop: 20, paddingHorizontal: 18, paddingBottom: 110 },
  bone: { backgroundColor: '#EAE5DF', borderRadius: 8 },
  title: { width: 132, height: 18 },
  card: { minHeight: 330, padding: 18, borderRadius: 26, borderWidth: 1, borderColor: '#EEEAE4', backgroundColor: '#FFFFFF', alignItems: 'center' },
  cover: { width: 144, height: 144, borderRadius: 20, marginTop: 6 },
  cardTitle: { width: '62%', height: 18, marginTop: 18 },
  cardCopy: { width: '38%', height: 12, marginTop: 10 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 20 },
  control: { width: 25, height: 25, borderRadius: 13 },
  play: { width: 44, height: 44, borderRadius: 22 },
  sectionTitle: { width: 120, height: 22, marginTop: 26 },
  people: { flexDirection: 'row', gap: 10, marginTop: 16 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  tabs: { flexDirection: 'row', gap: 22, marginTop: 28, marginBottom: 15 },
  tab: { width: 78, height: 18 },
  track: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 48, height: 48, borderRadius: 10 },
  trackCopy: { flex: 1, gap: 8 },
  trackTitle: { width: '64%', height: 14 },
  trackArtist: { width: '38%', height: 10 },
});
