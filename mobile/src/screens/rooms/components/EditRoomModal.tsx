import PopModal, { PopModalPanel } from '../../../components/PopModal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ModalSurface from '../../../components/ModalSurface';
import PrimaryButton from '../../../components/PrimaryButton';
import { useAppColors } from '../../../theme/useAppColors';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';
import type { RoomDetails } from '../../../api/roomLifecycle';
import { useServerRooms } from '../../../state/ServerRoomsContext';

export default function EditRoomModal({ room, onClose, onSave }: { room: RoomDetails; onClose: () => void; onSave: (details: RoomDetails) => Promise<void> }) {
  const styles = useThemedStyles(baseStyles), colors = useAppColors(), insets = useSafeAreaInsets();
  const [name, setName] = useState(room.name), [description, setDescription] = useState(room.description), [visibility, setVisibility] = useState(room.visibility);
  const [genre, setGenre] = useState(room.genre ?? null), [genres, setGenres] = useState<string[]>([]);
  const { loadGenres } = useServerRooms();
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  useEffect(() => { void loadGenres().then(setGenres).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not load genres.')); }, [loadGenres]);
  const pending = useRef(false);
  const close = () => { if (!pending.current) onClose(); };
  async function save() {
    if (pending.current) return;
    if (!name.trim()) { setError('Enter a room name.'); return; }
    pending.current = true; setSaving(true); setError('');
    try { await onSave({ name: name.trim(), description: description.trim(), visibility, genre }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save room.'); }
    finally { pending.current = false; setSaving(false); }
  }
  return <PopModal transparent onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 20) }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Cancel room edits" />
      <PopModalPanel style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={close}>
        <ModalSurface />
        <View style={styles.header}><Text style={styles.title} accessibilityRole="header">Edit room</Text><Pressable style={styles.close} onPress={close} accessibilityRole="button" accessibilityLabel="Close room editor"><Ionicons name="close" size={24} color={colors.textSecondary} /></Pressable></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <Text style={styles.label}>Room name</Text><TextInput editable={!saving} keyboardAppearance={colors.dark ? 'dark' : 'light'} accessibilityLabel="Room name" value={name} onChangeText={setName} maxLength={100} style={styles.input} />
          <Text style={styles.label}>Description</Text><TextInput editable={!saving} keyboardAppearance={colors.dark ? 'dark' : 'light'} accessibilityLabel="Room description" value={description} onChangeText={setDescription} maxLength={1000} multiline style={[styles.input, styles.description]} />
          <Text style={styles.label}>Visibility</Text>
          <View accessibilityRole="radiogroup">{(['public', 'private'] as const).map(option => <Pressable key={option} disabled={saving} onPress={() => setVisibility(option)} style={styles.option} accessibilityRole="radio" accessibilityState={{ checked: visibility === option, disabled: saving }}><Ionicons name={visibility === option ? 'checkmark-circle' : 'ellipse'} size={22} color={visibility === option ? colors.primary : colors.textSecondary} /><Text style={styles.label}>{option === 'public' ? 'Public' : 'Private'}</Text></Pressable>)}</View>
          <Text style={styles.label}>Genre</Text>
          <View accessibilityRole="radiogroup">{[null, ...genres].map(option => <Pressable key={option ?? 'none'} disabled={saving} onPress={() => setGenre(option)} style={styles.option} accessibilityRole="radio" accessibilityState={{ checked: genre === option, disabled: saving }}><Ionicons name={genre === option ? 'checkmark-circle' : 'ellipse'} size={22} color={genre === option ? colors.primary : colors.textSecondary} /><Text style={styles.label}>{option ?? 'All genres'}</Text></Pressable>)}</View>
          {visibility === 'private' && room.visibility === 'public' && <Text style={styles.label}>Only accepted invitees will keep access. Other participants will be removed.</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <PrimaryButton disabled={saving} label={saving ? 'Saving…' : 'Save changes'} onPress={() => { void save(); }} />
        </ScrollView>
      </PopModalPanel>
    </KeyboardAvoidingView>
  </PopModal>;
}
const baseStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(35,27,24,0.3)' },
  sheet: { width: '100%', maxWidth: 440, alignSelf: 'center', maxHeight: '90%', borderRadius: 28, padding: 20 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  title: { flex: 1, fontFamily: fonts.semibold, fontSize: 23, color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  form: { gap: 12, paddingBottom: 20 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 20, color: colors.textSecondary },
  input: { minHeight: 52, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#F1EEEA', fontFamily: fonts.input, fontSize: 15, color: colors.text },
  description: { minHeight: 90, textAlignVertical: 'top' },
  option: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12 },
  error: { fontFamily: fonts.regular, fontSize: 13, color: '#B93D1B' },
});
