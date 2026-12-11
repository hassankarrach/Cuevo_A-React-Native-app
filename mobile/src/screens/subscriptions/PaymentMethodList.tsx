import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useBilling } from '../../state/BillingContext';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';

export default function PaymentMethodList({ removable = false }: { removable?: boolean }) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const { methods, selectedMethod, loading, error, selectMethod, removeMethod } = useBilling();
  return <View style={styles.list}>
    {loading && <Text style={styles.note}>Loading payment methods…</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.note}>{error}</Text>}
    {!loading && methods.length === 0 && <Text style={styles.note}>No payment methods added yet.</Text>}
    {methods.map(method => {
      const selected = method.id === selectedMethod?.id;
      return <View key={method.id} style={[styles.card, selected && styles.selected]}>
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`Card ending in ${method.lastFour}`} onPress={() => { void selectMethod(method.id).catch(() => undefined); }} style={styles.method}>
          <View style={styles.icon}><Ionicons name="card" size={23} color={colors.primary} accessible={false} /></View>
          <View style={styles.copy}>
            <Text style={styles.title}>•••• {method.lastFour}</Text>
            <Text style={styles.note}>{selected ? 'Selected' : 'Tap to select'}</Text>
          </View>
          {selected && <Ionicons name="checkmark-circle" size={21} color={colors.primary} accessible={false} />}
        </Pressable>
        {removable && <Pressable style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove card ending in ${method.lastFour}`} onPress={() => Alert.alert('Remove payment method?', `Ending in ${method.lastFour}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { void removeMethod(method.id).catch(() => undefined); } }])}><Ionicons name="trash" size={18} color={colors.textSecondary} accessible={false} /></Pressable>}
      </View>;
    })}
  </View>;
}
const baseStyles = StyleSheet.create({
  list: { gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#EEE5DB', borderRadius: 18, backgroundColor: '#FFFFFF' },
  selected: { borderColor: '#FFB493', backgroundColor: '#FFF5ED' },
  method: { flex: 1, minWidth: 0, minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFE7D8', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  note: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 17, color: colors.textSecondary },
  remove: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
