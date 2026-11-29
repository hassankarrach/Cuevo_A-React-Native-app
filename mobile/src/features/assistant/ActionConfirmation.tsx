import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { fonts } from '../../theme/fonts';
import type { ActionProposal } from './actionService';

export default function ActionConfirmation({ proposal, disabled, onConfirm, onCancel }: { proposal: ActionProposal; disabled: boolean; onConfirm: () => void; onCancel: () => void }) {
  const colors = useAppColors();
  const styles = makeStyles(colors);
  const pending = proposal.state === 'pending';
  const success = proposal.state === 'succeeded';
  const labels = { pending: 'Review action', executing: 'Working…', succeeded: 'Completed', cancelled: 'Cancelled', failed: 'Could not complete', uncertain: 'Check result before trying again', expired: 'Expired' };
  return <View style={styles.card}>
    <View style={styles.heading}><Ionicons name={success ? 'checkmark-circle' : pending ? 'flash' : 'information-circle'} size={21} color={colors.primary} accessible={false} /><Text accessibilityLiveRegion="polite" style={styles.status}>{labels[proposal.state]}</Text></View>
    <Text style={styles.title}>{proposal.title}</Text>
    {proposal.details.map((detail, index) => <Text key={index} selectable style={styles.detail}>{detail}</Text>)}
    {!!proposal.message && <Text accessibilityLiveRegion="polite" style={styles.detail}>{proposal.message}</Text>}
    {pending && <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Cancel ${proposal.title}`} onPress={onCancel} disabled={disabled} style={[styles.button, styles.cancel, disabled && styles.disabled]}><Text style={styles.cancelText}>Cancel</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Confirm ${proposal.title}`} accessibilityState={{ disabled }} onPress={onConfirm} disabled={disabled} style={[styles.button, disabled && styles.disabled]}><Text style={styles.confirmText}>Confirm</Text></Pressable>
    </View>}
  </View>;
}
const makeStyles = (colors: AppColors) => StyleSheet.create({
  card: { gap: 8, padding: 16, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  status: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  detail: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  button: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary },
  cancel: { backgroundColor: colors.mutedSurface },
  confirmText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },
  cancelText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  disabled: { opacity: 0.45 },
});
