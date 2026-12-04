import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, type ComponentProps } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ModalSurface from '../../../components/ModalSurface';
import PopModal, { PopModalPanel } from '../../../components/PopModal';
import { fonts } from '../../../theme/fonts';
import { useAppColors } from '../../../theme/useAppColors';

type Action = {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress?: () => void;
  destructive?: boolean;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onCode?: () => void;
  onNearby?: () => void;
  onInvite?: () => void;
  onEnd?: () => void;
};

export default function RoomHostMenu({ visible, onClose, onEdit, onCode, onNearby, onInvite, onEnd }: Props) {
  const colors = useAppColors();
  const pending = useRef<string | null>(null);
  const actions: Action[] = [
    { label: 'Edit room', icon: 'create', onPress: onEdit },
    { label: 'Room code', icon: 'key', onPress: onCode },
    { label: 'Enable Nearby', icon: 'radio', onPress: onNearby },
    { label: 'Invite people', icon: 'person-add', onPress: onInvite },
    { label: 'End room', icon: 'stop-circle', onPress: onEnd, destructive: true },
  ];

  function choose(action: Action) {
    if (pending.current) return;
    // iOS needs the current modal dismissed before presenting another modal or alert.
    if (Platform.OS === 'ios') pending.current = action.label;
    onClose();
    if (Platform.OS !== 'ios') action.onPress?.();
  }

  function openSelectedAction() {
    const label = pending.current;
    pending.current = null;
    actions.find(action => action.label === label)?.onPress?.();
  }

  return (
    <PopModal visible={visible} transparent onRequestClose={onClose} onDismiss={openSelectedAction}>
      <SafeAreaView style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <PopModalPanel style={styles.panel} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          <ModalSurface solid />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Host settings</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close host settings" onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={24} color={colors.textSecondary} accessible={false} />
            </Pressable>
          </View>
          <ScrollView bounces={false} style={styles.actions}>
            {actions.filter(action => action.onPress).map(action => (
              <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} onPress={() => choose(action)}
                style={({ pressed }) => [styles.row, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.mutedSurface }]}>
                <Ionicons name={action.icon} size={23} color={action.destructive ? colors.primary : colors.text} accessible={false} />
                <Text style={[styles.label, { color: action.destructive ? colors.primary : colors.text }]}>{action.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </PopModalPanel>
      </SafeAreaView>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(35,27,24,0.3)' },
  panel: { width: '100%', maxWidth: 440, maxHeight: '90%', alignSelf: 'center', padding: 14, borderRadius: 28 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8 },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 23 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  actions: { flexGrow: 0 },
  row: { minHeight: 52, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
});
