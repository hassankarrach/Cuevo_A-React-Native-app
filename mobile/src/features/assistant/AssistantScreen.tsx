import { uuid } from 'expo';
import { useAuth } from '../../state/AuthContext';
import { ApiError } from '../../api/client';
import { readProfile } from '../../api/profile';
import { ActionService } from './actionService';
import ActionConfirmation from './ActionConfirmation';
import ActionResourceDetails from './ActionResourceDetails';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '../../theme/fonts';
import { useAppColors, type AppColors } from '../../theme/useAppColors';

import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BlurTargetView, BlurView } from 'expo-blur';

import AssistantOrb from './AssistantOrb';
import TypewriterReply from './TypewriterReply';
import LoginDecoration from '../../screens/login/components/LoginDecoration';

import { createGeminiGenerate, runTurn, type Content } from './assistant';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { usePlaylists } from '../../state/PlaylistsContext';
import { getSong, songs } from '../../data/songs';
import { createPlaylistSearch } from './playlistTool';
import HomePlaylists from '../../screens/home/components/HomePlaylists';
import HomeRooms from '../../screens/home/components/HomeRooms';
import { createRoomSearch } from './roomTool';
import { useMockRooms } from '../../state/MockRoomsContext';
import { roomGenres } from '../../state/roomDiscovery';
import { rankedTracks } from '../../state/roomQueue';

import { mockAccounts } from '../../data/mockAccounts';
import { useLocalProfile } from '../../state/ProfileContext';
import { createLibraryTools, createShowCards, cardsFromResults, emptyCards, type Cards } from './resourceTools';
import AssistantSearchResults from './AssistantSearchResults';

const suggestions = ['Find a room for tonight', 'Something chill to listen to', 'Show me popular rooms'];

// Local demo credentials load from the ignored Expo environment file.
export default function AssistantScreen() {
  const colors = useAppColors();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const screen = useRef<ComponentRef<typeof View>>(null);
  const blurTarget = useRef<ComponentRef<typeof View>>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'model'; text: string; cards?: Cards; revealDone?: boolean; proposalIds?: string[] }[]>([]);
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim() ?? '';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const history = useRef<Content[]>([]);
  const active = useRef<AbortController | null>(null);
  const { rooms } = useMockRooms();
  const { getRooms: getServerRooms, observe: observeServerRoom } = useServerRooms();
  const { playlists } = usePlaylists();
  const { profile, saveProfile } = useLocalProfile();
  const { account, requestForAccount } = useAuth();
  const [, refreshActions] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionResource, setActionResource] = useState<{ type: string; data: Record<string, unknown> } | null>(null);
  const [actions] = useState(() => new ActionService(async (path, options) => { if (typeof requestForAccount !== 'function') throw new ApiError('Reload the app to initialize the updated session client, then request this action again.', 'CLIENT_NOT_READY', 0); const result = await requestForAccount(account!.id, path, options); observeServerRoom(result); if (result && typeof result === 'object' && 'items' in result && Array.isArray(result.items)) result.items.forEach(observeServerRoom); return result; }, account!.id, () => account!.id, uuid.v4, () => refreshActions(value => value + 1)));
  useEffect(() => { actions.activate(); return () => actions.dispose(); }, [actions]);
  const profileSnapshot = useRef(profile);
  useEffect(() => { profileSnapshot.current = profile; }, [profile]);
  const playlistSnapshot = useRef(playlists);
  useEffect(() => { playlistSnapshot.current = playlists; }, [playlists]);
  const roomSnapshot = useRef(rooms);
  useEffect(() => { roomSnapshot.current = rooms; }, [rooms]);
  useEffect(() => () => { active.current?.abort(); }, []);
  useFocusEffect(useCallback(() => () => { active.current?.abort(); actions.cancelPending(); Keyboard.dismiss(); }, [actions]));
  function close() { active.current?.abort(); Keyboard.dismiss(); router.navigate('/home'); }
  async function submit() {
    const message = draft.trim();
    if (!message || active.current || actionBusy) return;
    if (!apiKey.trim()) { setError('The assistant connection is not configured. Reload the app or check the local environment.'); return; }
    if (history.current.length >= 80) { setError('Start a new chat to continue.'); return; }
    const controller = new AbortController();
    active.current = controller; setPending(true); setError(''); setDraft('');
    setMessages(current => [...current, { role: 'user', text: message }]);
    const names: Record<string, string> = { 'kitchen-disco': 'Kitchen Disco', 'late-nights': 'Late Nights', 'on-repeat': 'On Repeat' };
    const getLocalRooms = () => Object.entries(roomSnapshot.current)
      .filter(([id, room]) => (room.name || names[id]) && !room.playback.ended && (room.visibility !== 'private' || room.role !== 'visitor'))
      .map(([id, room]) => {
        const track = room.playback.tracks.find(track => track.id === room.playback.currentId) ?? rankedTracks(room.playback)[0];
        return { id, name: room.name ?? names[id], genres: roomGenres(id, room.genre), listeners: room.participantIds.length, track: track?.title ?? 'No songs yet', artist: track?.artist ?? '' };
      });
    const getRooms = () => [...getServerRooms().filter(room => room.status === 'active' && room.permissions.canRead).map(room => ({ id: room.id, name: room.name, genres: ['Music'], listeners: room.participantsCount, track: '', artist: '' })), ...getLocalRooms()];
    const tool = createRoomSearch(getRooms);
    const getPlaylists = () => playlistSnapshot.current.filter(playlist => !playlist.private || playlist.creatorId === 'self' || playlist.collaboratorIds.includes('self'));
    const playlistTool = createPlaylistSearch(() => getPlaylists().map(playlist => ({ id: playlist.id, name: playlist.name, description: playlist.description,
      tracks: playlist.songIds.length, genres: [...new Set(playlist.songIds.flatMap(id => getSong(id)?.genres ?? []))] })));
    const getProfiles = () => mockAccounts.map(account => {
      const person = account.id === 'self' ? profileSnapshot.current : account;
      return { id: account.id, displayName: person.displayName, username: person.username };
    });
    const libraryTools = createLibraryTools(() => songs, getProfiles, getPlaylists);
    const shown = emptyCards();
    for (const previous of messages) for (const key of Object.keys(shown) as (keyof Cards)[]) shown[key].push(...(previous.cards?.[key] ?? []));
    const showCards = createShowCards(() => ({ roomIds: getRooms().map(room => room.id), playlistIds: getPlaylists().map(playlist => playlist.id), songIds: songs.map(song => song.id), profileIds: getProfiles().map(person => person.id) }), shown);
    const proposedIds: string[] = [];
    const actionTools = actions.tools(id => { if (!proposedIds.includes(id)) proposedIds.push(id); });
    try {
      const result = await runTurn(history.current, message, [tool, playlistTool, ...libraryTools, showCards, ...actionTools], createGeminiGenerate(apiKey.trim()), controller.signal);
      if (controller.signal.aborted) { for (const id of proposedIds) actions.cancel(id); return; }
      history.current = result.history;
      setMessages(current => [...current.map(item => item.proposalIds?.some(id => proposedIds.includes(id)) ? { ...item, proposalIds: item.proposalIds.filter(id => !proposedIds.includes(id)) } : item), { role: 'model', text: result.text, cards: cardsFromResults(result.results), proposalIds: proposedIds }]);
    } catch (cause) {
      for (const id of proposedIds) actions.cancel(id);
      if (!controller.signal.aborted) {
        setMessages(current => current.slice(0, -1)); setDraft(message);
        setError(cause instanceof Error ? cause.message : 'Could not send your message. Try again.');
      }
    } finally {
      if (active.current === controller) { active.current = null; setPending(false); }
    }
  }
  async function confirmAction(id: string) {
    if (actionBusy || active.current) return;
    setActionBusy(true); setError('');
    try {
      const outcome = await actions.confirm(id);
      history.current = [...history.current, { role: 'user', parts: [{ text: `App action receipt: ${JSON.stringify(outcome.proposal)}. This is the actual execution status. Do not claim success for any other pending action.` }] }];
      if (outcome.proposal.state === 'succeeded' && outcome.proposal.destination && outcome.result && typeof outcome.result === 'object') setActionResource({ type: outcome.proposal.destination.type, data: outcome.result as Record<string, unknown> });
      if (outcome.proposal.state === 'succeeded' && ['update_profile', 'update_profile_privacy', 'update_music_preferences'].includes(outcome.proposal.action)) {
        try { const updated = await readProfile((path, options) => requestForAccount(account!.id, path, options)); if (updated) saveProfile(updated); } catch { setError('The change completed. Reopen your profile to refresh its display.'); }
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not complete the action.'); }
    finally { setActionBusy(false); }
  }
  return <View ref={screen} onLayout={() => screen.current?.measureInWindow((_x, y) => setKeyboardOffset(y))} style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 16), paddingLeft: insets.left, paddingRight: insets.right }]} onAccessibilityEscape={close}>
      <LoginDecoration />
      {actionResource && <ActionResourceDetails {...actionResource} onClose={() => setActionResource(null)} />}
      <KeyboardAvoidingView style={styles.fill} keyboardVerticalOffset={keyboardOffset} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <BlurTargetView ref={blurTarget} style={styles.fill}><ScrollView ref={scroll} style={styles.fill} contentContainerStyle={[styles.conversation, messages.length === 0 && styles.emptyConversation]} scrollEnabled={messages.length > 0} bounces={messages.length > 0} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 ? <View style={styles.welcome}>
            <AssistantOrb />
            <View style={styles.suggestions}>{suggestions.map(text => <Pressable key={text} accessibilityRole="button" onPress={() => { setDraft(text); input.current?.focus(); }} style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
              <Text style={styles.suggestionText}>{text}</Text><Ionicons name="arrow-up" size={17} color={colors.textSecondary} />
            </Pressable>)}</View>
          </View> : messages.map((message, index) => <View key={index} style={styles.turn}>
            <View style={[styles.message, message.role === 'model' && styles.reply]}>
              {message.role === 'model' ? <TypewriterReply text={message.text} animate={index === messages.length - 1} onComplete={() => setMessages(current => current[index]?.revealDone ? current : current.map((item, itemIndex) => itemIndex === index ? { ...item, revealDone: true } : item))} style={[styles.messageText, { color: colors.text }]} /> : <Text selectable style={styles.messageText}>{message.text}</Text>}
            </View>
            {message.role === 'model' && (message.revealDone || index < messages.length - 1) && !!message.cards?.roomIds.length && <HomeRooms roomIds={message.cards.roomIds} />}
            {message.role === 'model' && (message.revealDone || index < messages.length - 1) && !!message.cards?.playlistIds.length && <HomePlaylists playlistIds={message.cards.playlistIds} />}
            {message.role === 'model' && (message.revealDone || index < messages.length - 1) && message.cards && (!!message.cards.songIds.length || !!message.cards.profileIds.length) && <AssistantSearchResults songIds={message.cards.songIds} profileIds={message.cards.profileIds} />}
            {(message.revealDone || index < messages.length - 1) && message.proposalIds?.map(id => { const proposal = actions.get(id); return proposal ? <ActionConfirmation key={id} proposal={proposal} disabled={actionBusy || pending} onConfirm={() => void confirmAction(id)} onCancel={() => { actions.cancel(id); history.current = [...history.current, { role: 'user', parts: [{ text: `App action receipt: ${JSON.stringify(actions.get(id))}` }] }]; }} /> : null; })}
          </View>)}
          {pending && <Text accessibilityLiveRegion="polite" style={styles.subtitle}>Cuevo is thinking…</Text>}
        </ScrollView></BlurTargetView>
        {!!error && <Text accessibilityRole="alert" style={[styles.subtitle, styles.error]}>{error}</Text>}
        <View style={styles.composerArea}>
          <View style={styles.composer}>
          <BlurView pointerEvents="none" blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={45} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <TextInput ref={input} value={draft} editable={!pending && !actionBusy} onChangeText={setDraft} placeholder="Ask Cuevo anything…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Message Cuevo assistant" multiline maxLength={2000} style={styles.input} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: pending || actionBusy }} disabled={pending || actionBusy} onPress={submit} style={({ pressed }) => [styles.send, pressed && styles.sendPressed, (pending || actionBusy) && styles.disabled]}><Ionicons name="arrow-up" size={25} color="#FFFFFF" /></Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>;
}
const makeStyles = (colors: AppColors) => StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: colors.dark ? colors.canvas : '#FFFFFF' }, fill: { flex: 1 },
  conversation: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 0, gap: 14 },
  emptyConversation: { flex: 1, paddingTop: 8, paddingBottom: 12 },
  welcome: { flex: 1, alignItems: 'center', gap: 10 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.textSecondary, marginTop: 14 },
  suggestions: { width: '100%', gap: 8 },
  suggestion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: colors.surface },
  suggestionText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text }, pressed: { opacity: 0.7 },
  composerArea: { paddingHorizontal: 20, paddingTop: 0, paddingBottom: 0 },
  error: { marginHorizontal: 20 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', minHeight: 60, padding: 7, paddingLeft: 16, borderRadius: 30, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.glassBorder, backgroundColor: colors.glass, boxShadow: '0px 7px 22px rgba(71,43,26,0.08)' },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text, minHeight: 42, maxHeight: 140, paddingTop: 10, paddingBottom: 10, paddingRight: 10 },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, backgroundImage: 'linear-gradient(145deg, #FF8658 0%, #FF4D24 80%)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.65)', alignItems: 'center', justifyContent: 'center', boxShadow: '0px 5px 16px rgba(255,77,36,0.2)' },
  sendPressed: { opacity: 0.8 },
  disabled: { opacity: 0.35 },
  turn: { gap: 10 },
  message: { borderWidth: 1, borderColor: 'rgba(255,185,145,0.8)', alignSelf: 'flex-end', maxWidth: '88%', borderRadius: 22, borderBottomRightRadius: 7, backgroundColor: colors.primary, paddingHorizontal: 17, paddingVertical: 12 },
  reply: { borderColor: colors.dark ? '#383838' : '#E2DDD6', alignSelf: 'flex-start', backgroundColor: colors.mutedSurface, borderBottomRightRadius: 22, borderBottomLeftRadius: 7 },
  messageText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: '#FFFFFF' },
});
