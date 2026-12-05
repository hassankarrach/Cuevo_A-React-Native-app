import { useActionAlert } from '../../../components/ActionAlerts';
import PopModal, { PopModalPanel } from '../../../components/PopModal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ModalSurface from '../../../components/ModalSurface';
import PrimaryButton from '../../../components/PrimaryButton';
import { useServerRooms } from '../../../state/ServerRoomsContext';
import type { RoomJoinCode } from '../../../api/roomLifecycle';
import { useAppColors } from '../../../theme/useAppColors';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';

export default function RoomCodeModal({ id, isPrivate, onClose, onChanged }: { id: string; isPrivate: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const showAlert = useActionAlert();
  const styles = useThemedStyles(baseStyles), colors = useAppColors();
  const { rotateCode, revokeCode } = useServerRooms();
  const [code, setCode] = useState<RoomJoinCode | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const close = () => { if (!pending.current) onClose(); };
  async function change(revoke: boolean) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setCode(null);
    try { if (revoke) await revokeCode(id); else setCode(await rotateCode(id)); await onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not change room code.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <PopModal transparent onRequestClose={close}>
    <View style={styles.overlay}><Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close room code" />
      <PopModalPanel style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={close}><ModalSurface />
        <View style={styles.header}><Text style={styles.title}>Room code</Text><Pressable style={styles.close} onPress={close} accessibilityRole="button" accessibilityLabel="Close room code"><Ionicons name="close" size={24} color={colors.textSecondary} /></Pressable></View>
        {isPrivate && <Text style={styles.copy}>People must accept your invitation before using a code to join this private room.</Text>}
        {code && <><Text selectable accessibilityLabel={`Room code ${code.code}`} style={styles.code}>{code.code}</Text><Text style={styles.copy}>Expires {new Date(code.expiresAt).toLocaleString()}</Text></>}
        {!!error && <Text accessibilityRole="alert" style={styles.copy}>{error}</Text>}
        <PrimaryButton disabled={busy} label={busy ? 'Updating…' : code ? 'Replace code' : 'Generate new code'} onPress={() => showAlert('Generate a new code?', 'The previous code will stop working.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Generate', onPress: () => { void change(false); } }])} />
        <Pressable disabled={busy} style={styles.revoke} accessibilityRole="button" onPress={() => showAlert('Disable room code?', 'The current code will stop working immediately.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Disable', style: 'destructive', onPress: () => { void change(true); } }])}><Text style={styles.copy}>Disable current code</Text></Pressable>
      </PopModalPanel>
    </View>
  </PopModal>;
}
const baseStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(35,27,24,0.3)' },
  sheet: { width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: 28, padding: 20, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 23, color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  copy: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.textSecondary },
  code: { fontFamily: fonts.semibold, fontSize: 30, letterSpacing: 5, color: colors.primary, textAlign: 'center' },
  revoke: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
