import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useFriendships } from '../../state/FriendshipsContext';
import type { FriendItem, SocialProfile } from '../../api/profileSocial';
import { showToast } from '../../utils/toast';
import { colors } from '../../theme/colors';
import { fonts } from '../../theme/fonts';
import ProfileHeader from './ProfileHeader';
import ProfileLayout from './ProfileLayout';

export default function OtherProfileScreen({ userId }: { userId: string }) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const { api, refresh, send, respond, remove, busy } = useFriendships();
  const [account, setAccount] = useState<SocialProfile | null>(null), [requestItem, setRequestItem] = useState<FriendItem | null>(null), [error, setError] = useState('');
  const active = useRef(false), sequence = useRef(0), pending = useRef(false);
  const load = useCallback(async () => {
    const started = ++sequence.current;
    try {
      const [profile, lists] = await Promise.all([api.profile(userId), refresh()]);
      if (active.current && started === sequence.current) {
        setAccount(profile); setError('');
        setRequestItem([...lists.incoming, ...lists.outgoing].find(item => item.accountId === userId) ?? null);
      }
    } catch (cause) { if (active.current && started === sequence.current) { setAccount(null); setRequestItem(null); setError(cause instanceof Error ? cause.message : 'Could not load profile.'); } }
  }, [api, userId, refresh]);
  useFocusEffect(useCallback(() => {
    active.current = true; setAccount(null); setError(''); void load();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') { setAccount(null); void load(); } });
    return () => { active.current = false; sequence.current++; subscription.remove(); };
  }, [load]));
  async function change(operation: () => Promise<void>, message: string) {
    if (pending.current) return;
    pending.current = true;
    // Drop private fields before a relationship mutation; the following GET must authorize them anew.
    setAccount(null); setError('');
    try { await operation(); if (active.current) showToast('success', message); }
    catch (cause) { if (active.current) showToast('error', 'Could not update friendship', cause instanceof Error ? cause.message : 'Refresh and review before trying again.'); }
    finally { await load(); pending.current = false; }
  }
  if (!account) return <ProfileLayout title="Profile"><View style={styles.details}><Text style={styles.bio}>{error || 'Loading profile…'}</Text>{!!error && <Pressable accessibilityRole="button" onPress={() => { void load(); }}><Text style={styles.requestStatus}>Try again</Text></Pressable>}</View></ProfileLayout>;
  const relationship = account.relationshipStatus;
  const requestSent = relationship === 'outgoing_pending';
  const canAct = !busy && (relationship === 'none' ? account.permissions.canRequestFriendship : relationship === 'friends' ? account.permissions.canRemoveFriend : relationship === 'incoming_pending' ? account.permissions.canRespondToFriendRequest && !!requestItem : relationship === 'outgoing_pending' && !!requestItem);
  function act() {
    if (!account || !canAct) return;
    if (relationship === 'none') { void change(() => send(userId), 'Friend request sent'); return; }
    if (relationship === 'outgoing_pending' && requestItem) {
      Alert.alert('Cancel friend request?', account.displayName, [{ text: 'Keep request', style: 'cancel' }, { text: 'Cancel request', onPress: () => { void change(() => respond(requestItem, 'cancel'), 'Friend request canceled'); } }]);
    } else if (relationship === 'incoming_pending' && requestItem) {
      Alert.alert('Friend request', account.displayName, [{ text: 'Cancel', style: 'cancel' }, { text: 'Decline', onPress: () => { void change(() => respond(requestItem, 'decline'), 'Friend request declined'); } }, { text: 'Accept', onPress: () => { void change(() => respond(requestItem, 'accept'), 'Friend request accepted'); } }]);
    } else if (relationship === 'friends') {
      Alert.alert('Remove friend?', `You and ${account.displayName} will lose access to information shared only with friends.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { void change(() => remove(userId), 'Friend removed'); } }]);
    }
  }
  const actionLabel = relationship === 'friends' ? 'Manage friendship' : relationship === 'incoming_pending' ? 'Respond to friend request' : requestSent ? 'Cancel friend request' : 'Send friend request';
  return <ProfileLayout title="Profile">
    <ProfileHeader profile={account} verified={false} subscriptionActive={false} avatarColor="#FFF0E8" subtitle={account.username ? `@${account.username}` : ''} nameAction={relationship !== 'self' &&
        <Pressable disabled={!canAct} onPress={act} accessibilityRole="button" accessibilityLabel={actionLabel} accessibilityState={{ disabled: !canAct, selected: relationship !== 'none' }} style={({ pressed }) => [styles.requestButton, relationship !== 'none' && styles.requestPending, pressed && styles.pressed]}>
          <Ionicons name={relationship === 'friends' ? 'people' : requestSent ? 'checkmark' : 'person-add'} size={21} color={relationship === 'none' ? '#FFFFFF' : '#C84020'} accessible={false} />
        </Pressable>
    } />
    <View style={styles.details}>
      <View style={styles.connectionRow}>
        <View style={styles.metadata}>
          {!!account.location && <View style={styles.locationRow}>
            <Ionicons name="location" size={16} color={colors.textSecondary} accessible={false} />
            <Text style={styles.location}>{account.location}</Text>
          </View>}
        </View>

      </View>
      {relationship !== 'none' && relationship !== 'self' && <Text accessibilityLiveRegion="polite" style={styles.requestStatus}>{relationship === 'friends' ? 'Friends' : requestSent ? 'Request sent' : 'Friend request received'}</Text>}
      {!!account.bio && <View style={styles.section}>
        <Text style={styles.heading}>About</Text>
        <Text selectable style={styles.bio}>{account.bio}</Text>
      </View>}
      {account.genres.length > 0 && <View style={styles.section}>
        <Text style={styles.heading}>Music taste</Text>
        <View style={styles.tags}>{account.genres.map(genre => <View key={genre} style={styles.tag}><Text style={styles.tagText}>{genre}</Text></View>)}</View>
      </View>}
    </View>
  </ProfileLayout>;
}

const baseStyles = StyleSheet.create({
  details: { paddingHorizontal: 0, paddingTop: 12, paddingBottom: 40 },
  connectionRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  metadata: { flex: 1, gap: 8 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  location: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  requestButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  requestPending: { backgroundColor: '#FFF0E8' },
  pressed: { opacity: 0.7 },
  requestStatus: { fontFamily: fonts.medium, fontSize: 12, color: '#C84020', marginTop: 12, textAlign: 'right' },
  section: { marginTop: 30, gap: 12 },
  heading: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
  bio: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 24, color: colors.textSecondary },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: '#FFF0E8' },
  tagText: { fontFamily: fonts.medium, fontSize: 13, color: '#C84020' },
});
