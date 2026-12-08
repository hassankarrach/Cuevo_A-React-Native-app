import ProfilePhoto from '../../components/ProfilePhoto';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import UtilityPage from '../settings/UtilityPage';
import { useFriendships } from '../../state/FriendshipsContext';
import type { FriendItem } from '../../api/profileSocial';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import { fonts } from '../../theme/fonts';
import { colors } from '../../theme/colors';
import { showToast } from '../../utils/toast';

export default function FriendsScreen() {
  const styles = useThemedStyles(baseStyles), colors = useAppColors();
  const { friends, incoming, outgoing, loading, error, busy, refresh, respond, remove } = useFriendships();
  const pending = useRef(false);
  useFocusEffect(useCallback(() => { void refresh().catch(() => undefined); }, [refresh]));
  async function change(operation: () => Promise<void>, message: string) {
    if (pending.current) return;
    pending.current = true;
    try { await operation(); showToast('success', message); }
    catch (cause) { showToast('error', 'Could not update friendship', cause instanceof Error ? cause.message : 'Refresh and review before trying again.'); }
    finally { pending.current = false; }
  }
  function manage(item: FriendItem, kind: 'friends' | 'incoming' | 'outgoing') {
    const name = item.displayName || item.username || 'Account';
    if (kind === 'incoming') Alert.alert('Friend request', name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Decline', onPress: () => { void change(() => respond(item, 'decline'), 'Friend request declined'); } }, { text: 'Accept', onPress: () => { void change(() => respond(item, 'accept'), 'Friend request accepted'); } }]);
    else Alert.alert(kind === 'friends' ? 'Remove friend?' : 'Cancel friend request?', name, [{ text: 'Keep', style: 'cancel' }, { text: kind === 'friends' ? 'Remove' : 'Cancel request', style: 'destructive', onPress: () => { void change(() => kind === 'friends' ? remove(item.accountId) : respond(item, 'cancel'), kind === 'friends' ? 'Friend removed' : 'Friend request canceled'); } }]);
  }
  return <UtilityPage title="Friends">
    {loading && <Text style={styles.note}>Loading friends…</Text>}
    {!!error && <Pressable accessibilityRole="button" onPress={() => { void refresh().catch(() => undefined); }}><Text accessibilityRole="alert" style={styles.note}>{error} Tap to retry.</Text></Pressable>}
    {([{ kind: 'incoming', title: 'Incoming requests', items: incoming }, { kind: 'outgoing', title: 'Sent requests', items: outgoing }, { kind: 'friends', title: 'Friends', items: friends }] as const).map(section => <View key={section.kind} style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{section.title}</Text>
      {!loading && !error && !section.items.length && <Text style={styles.note}>{section.kind === 'friends' ? 'Your friends will appear here.' : 'No pending requests.'}</Text>}
      {section.items.map(item => <View key={item.id} style={styles.row}>
        <Pressable style={styles.person} accessibilityRole="button" accessibilityLabel={`View ${item.displayName || item.username || 'account'} profile`} onPress={() => router.push({ pathname: '/profile', params: { userId: item.accountId } })}>
          <View style={styles.avatar}><ProfilePhoto accountId={item.accountId}><Text style={styles.initial}>{(item.displayName || item.username || '?').charAt(0)}</Text></ProfilePhoto></View>
          <View style={styles.copy}><Text numberOfLines={1} style={styles.name}>{item.displayName || 'Account'}</Text>{!!item.username && <Text style={styles.note}>@{item.username}</Text>}</View>
        </Pressable>
        <Pressable disabled={busy} style={styles.action} onPress={() => manage(item, section.kind)} accessibilityRole="button" accessibilityLabel={`${section.kind === 'incoming' ? 'Review request from' : section.kind === 'friends' ? 'Manage friendship with' : 'Cancel request to'} ${item.displayName || item.username || 'account'}`}><Ionicons name={section.kind === 'incoming' ? 'person-add' : section.kind === 'friends' ? 'ellipsis-horizontal' : 'close-circle'} size={23} color={colors.primary} /></Pressable>
      </View>)}
    </View>)}
  </UtilityPage>;
}
const baseStyles = StyleSheet.create({
  section: { padding: 18, borderRadius: 22, backgroundColor: '#FFFFFF', gap: 12 },
  title: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  person: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { overflow: 'hidden', width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0E8' },
  initial: { fontFamily: fonts.semibold, fontSize: 18, color: colors.primary },
  copy: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  note: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.textSecondary },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
