import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { fonts } from '../../theme/fonts';

/** Displays the authorized API snapshot, without resolving a server ID through demo state. */
export default function ActionResourceDetails({ data, type, onClose }: { data: Record<string, unknown>; type: string; onClose: () => void }) {
  const colors = useAppColors(), styles = makeStyles(colors), insets = useSafeAreaInsets();
  const labels: Record<string, string> = { description: 'About', bio: 'Bio', username: 'Username', location: 'Location', visibility: 'Visibility', privacy: 'Privacy', status: 'Status', participantsCount: 'Listeners', editPolicy: 'Editing', preferredGenres: 'Music preferences' };
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.header}><Text style={styles.kind}>{type}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close details" onPress={onClose} style={styles.close}><Ionicons name="close" size={25} color={colors.text} /></Pressable></View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>{String(data.name ?? data.displayName ?? 'Details')}</Text>
        {Object.entries(labels).filter(([key]) => data[key] !== undefined && data[key] !== null && data[key] !== '').map(([key, label]) => <View key={key} style={styles.field}><Text style={styles.label}>{label}</Text><Text selectable style={styles.value}>{Array.isArray(data[key]) ? (data[key] as unknown[]).join(', ') : String(data[key])}</Text></View>)}
        {Array.isArray(data.entries) && <Text style={styles.value}>{data.entries.length} tracks</Text>}
      </ScrollView>
    </View>
  </Modal>;
}
const makeStyles = (colors: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kind: { fontFamily: fonts.semibold, color: colors.primary, textTransform: 'capitalize', fontSize: 14 },
  close: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 24, gap: 20 },
  title: { fontFamily: fonts.semibold, color: colors.text, fontSize: 26 },
  field: { gap: 5 },
  label: { fontFamily: fonts.semibold, color: colors.textSecondary, fontSize: 12 },
  value: { fontFamily: fonts.regular, color: colors.text, fontSize: 15, lineHeight: 22 },
});
