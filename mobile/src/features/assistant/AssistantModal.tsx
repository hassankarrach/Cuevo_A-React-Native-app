import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '../../theme/fonts';
import { useAppColors, type AppColors } from '../../theme/useAppColors';

const suggestions = ['Find a room for tonight', 'Something chill to listen to', 'Help me build a playlist'];

// UI shell only: model requests will be connected in the next slice.
export default function AssistantModal({ onClose }: { onClose: () => void }) {
  const colors = useAppColors();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<string[]>([]);
  function close() { Keyboard.dismiss(); onClose(); }
  function submit() {
    if (!draft.trim()) return;
    setMessages(current => [...current, draft.trim()]);
    setDraft('');
  }
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close} onShow={() => input.current?.focus()}>
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12), paddingLeft: insets.left, paddingRight: insets.right }]} accessibilityViewIsModal onAccessibilityEscape={close}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <View style={styles.brand}><Ionicons name="sparkles" size={21} color={colors.primary} /><Text style={styles.headerTitle}>Cuevo assistant</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close assistant" onPress={close} style={styles.close}><Ionicons name="close" size={25} color={colors.text} /></Pressable>
        </View>
        <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={styles.conversation} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 ? <View style={styles.welcome}>
            <View style={styles.heroIcon}><Ionicons name="sparkles" size={36} color={colors.primary} /></View>
            <Text style={styles.title}>Where should the{'\n'}music take you?</Text>
            <Text style={styles.subtitle}>Rooms, songs, and your next great playlist.{'\n'}Start with whatever’s on your mind.</Text>
            <View style={styles.suggestions}>{suggestions.map(text => <Pressable key={text} accessibilityRole="button" onPress={() => { setDraft(text); input.current?.focus(); }} style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
              <Text style={styles.suggestionText}>{text}</Text><Ionicons name="arrow-up" size={17} color={colors.textSecondary} />
            </Pressable>)}</View>
          </View> : messages.map((text, index) => <View key={index} style={styles.message}><Text style={styles.messageText}>{text}</Text></View>)}
        </ScrollView>
        <View style={styles.composerArea}><View style={styles.composer}>
          <TextInput ref={input} value={draft} onChangeText={setDraft} placeholder="Ask Cuevo anything…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Message Cuevo assistant" multiline maxLength={2000} style={styles.input} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !draft.trim() }} disabled={!draft.trim()} onPress={submit} style={[styles.send, !draft.trim() && styles.disabled]}><Ionicons name="arrow-up" size={23} color="#FFFFFF" /></Pressable>
        </View></View>
      </KeyboardAvoidingView>
    </View>
  </Modal>;
}
const makeStyles = (colors: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas }, fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headerTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  conversation: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24, gap: 14 },
  welcome: { flex: 1, justifyContent: 'center', paddingVertical: 16 },
  heroIcon: { width: 74, height: 74, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mutedSurface, marginBottom: 24 },
  title: { fontFamily: fonts.semibold, fontSize: 32, lineHeight: 39, letterSpacing: -1, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSecondary, marginTop: 14 },
  suggestions: { gap: 10, marginTop: 30 },
  suggestion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 15, backgroundColor: colors.surface },
  suggestionText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text }, pressed: { opacity: 0.7 },
  composerArea: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', padding: 7, paddingLeft: 16, borderRadius: 27, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text, minHeight: 42, maxHeight: 140, paddingTop: 10, paddingBottom: 10, paddingRight: 10 },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, disabled: { opacity: 0.35 },
  message: { alignSelf: 'flex-end', maxWidth: '88%', borderRadius: 22, borderBottomRightRadius: 7, backgroundColor: colors.primary, paddingHorizontal: 17, paddingVertical: 12 },
  messageText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: '#FFFFFF' },
});
