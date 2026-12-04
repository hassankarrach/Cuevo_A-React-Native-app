import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ModalSurface from '../../../components/ModalSurface';
import PopModal, { PopModalPanel } from '../../../components/PopModal';
import PrimaryButton from '../../../components/PrimaryButton';
import { useServerRooms } from '../../../state/ServerRoomsContext';
import { useAppColors } from '../../../theme/useAppColors';
import { fonts } from '../../../theme/fonts';

export default function RoomDiscoveryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const colors = useAppColors();
  const { enableDiscovery, disableDiscovery } = useServerRooms();
  const [identifier, setIdentifier] = useState<string>();
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  function close() {
    if (!pending.current) onClose();
  }

  async function change(enable: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (enable) {
        setIdentifier(await enableDiscovery(id));
        setDisabled(false);
      } else {
        await disableDiscovery(id);
        setIdentifier(undefined);
        setDisabled(true);
      }
    } catch (cause) {
      setIdentifier(undefined);
      setDisabled(false);
      setError(cause instanceof Error ? cause.message : 'Could not confirm the discovery change.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <PopModal transparent onRequestClose={close}>
      <SafeAreaView style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <PopModalPanel style={styles.panel} accessibilityViewIsModal onAccessibilityEscape={close}>
          <ModalSurface solid />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Nearby discovery</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close Nearby discovery" onPress={close} disabled={busy} style={styles.close}>
              <Ionicons name="close" size={24} color={colors.textSecondary} accessible={false} />
            </Pressable>
          </View>
          <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.content}>
            <Text style={[styles.copy, { color: colors.textSecondary }]}>
              Enable Nearby creates or retrieves this room’s discovery ID. A Bluetooth broadcaster must send that ID before nearby phones can detect the room.
            </Text>
            {!!identifier && <View style={styles.identifier}>
              <Text style={[styles.copy, { color: colors.textSecondary }]}>Discovery ID</Text>
              <Text selectable style={[styles.copy, { color: colors.text }]}>{identifier}</Text>
            </View>}
            {disabled && <Text accessibilityLiveRegion="polite" style={[styles.copy, { color: colors.text }]}>Nearby discovery disabled.</Text>}
            {!!error && <Text accessibilityRole="alert" style={[styles.copy, { color: colors.primary }]}>{error}</Text>}
            {!identifier && <PrimaryButton label={busy ? 'Updating…' : 'Enable Nearby'} disabled={busy} onPress={() => { void change(true); }} />}
            {!disabled && <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void change(false); }} style={styles.secondary}>
              <Text style={[styles.copy, { color: colors.primary }]}>Disable Nearby</Text>
            </Pressable>}
          </ScrollView>
        </PopModalPanel>
      </SafeAreaView>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(35,27,24,0.3)' },
  panel: { width: '100%', maxWidth: 440, maxHeight: '90%', alignSelf: 'center', padding: 18, borderRadius: 28 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 23 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0 },
  content: { gap: 14, paddingTop: 6, paddingBottom: 4 },
  identifier: { gap: 4 },
  copy: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 21 },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
