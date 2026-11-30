import { useThemedStyles } from '../theme/useThemedStyles';
import { useAppColors } from '../theme/useAppColors';
import AccountBadges from './AccountBadges';
import SearchPickerModal from './SearchPickerModal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { mockAccounts } from '../data/mockAccounts';
import { colors } from '../theme/colors';
import { showToast } from '../utils/toast';
import { fonts } from '../theme/fonts';
import { useServerRooms } from '../state/ServerRoomsContext';
import { useAuth } from '../state/AuthContext';
import { usePlaylists } from '../state/PlaylistsContext';

export default function InvitePeopleModal({ visible, onClose, memberIds, title, playlistId, roomId }: {
  visible: boolean; onClose: () => void; memberIds: string[]; title: string; playlistId?: string; roomId?: string;
}) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const [invitedIds, setInvitedIds] = useState<string[]>([]);
  const [friends, setFriends] = useState<{ id: string; displayName: string; username: string; avatarColor: string; verified: boolean; subscriptionActive: boolean }[]>([]);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const playlists = usePlaylists(), rooms = useServerRooms();
  const { account } = useAuth();
  const { request, invite, revoke, sentInvitations } = roomId ? rooms : playlists;
  const resourceId = roomId ?? playlistId;
  useEffect(() => {
    if (!visible || !resourceId) return;
    let active = true;
    void (async () => {
      let cursor: string | null = null;
      const people: typeof friends = [], seen = new Set<string>();
      do {
        const result = await request(`/api/v1/friends?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`) as { items?: { accountId: string; displayName: string; username: string }[]; nextCursor?: string | null };
        if (!Array.isArray(result.items)) throw new Error('Could not load people.');
        people.push(...result.items.map(person => ({ id: person.accountId, displayName: person.displayName || person.username || 'Account', username: person.username || '', avatarColor: '#FFF0E8', verified: false, subscriptionActive: false })));
        cursor = typeof result.nextCursor === 'string' ? result.nextCursor : null;
        if (cursor && seen.has(cursor)) throw new Error('Could not load people.');
        if (cursor) seen.add(cursor);
      } while (cursor && active);
      if (active) { setFriends(people); setLoadError(''); }
    })().catch(cause => { if (active) setLoadError(cause instanceof Error ? cause.message : 'Could not load people.'); });
    return () => { active = false; };
  }, [visible, resourceId, request]);
  async function toggle(personId: string, name: string) {
    if (!resourceId || pending.current) return;
    pending.current = true; setBusy(true);
    const invitationId = sentInvitations[resourceId]?.[personId];
    try {
      if (invitationId) await revoke(resourceId, invitationId); else await invite(resourceId, personId);
      showToast('success', invitationId ? 'Invitation canceled' : 'Invitation sent', name);
    } catch (cause) { showToast('error', 'Could not change invitation', cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  }
  const selfId = account?.id;
  return <SearchPickerModal visible={visible} onClose={onClose} title={title} placeholder="Search people by name or username">
    {query => {
      const people = (resourceId ? friends : mockAccounts).filter(account => account.id !== 'self' && account.id !== selfId && (!memberIds.includes(account.id) || !!(resourceId && sentInvitations[resourceId]?.[account.id])) && `${account.displayName} ${account.username}`.toLocaleLowerCase().includes(query));
      return <>
          {people.map(person => {
            const invited = resourceId ? !!sentInvitations[resourceId]?.[person.id] : invitedIds.includes(person.id);
            return <View key={person.id} style={styles.person}>
              <View style={[styles.avatar, { backgroundColor: person.avatarColor }]}><Text style={styles.initial}>{person.displayName.charAt(0)}</Text></View>
              <View style={styles.nameRow}><Text numberOfLines={1} style={styles.name}>{person.displayName}</Text><AccountBadges verified={person.verified} subscriptionActive={person.subscriptionActive} size={16} /></View>
              <Pressable disabled={busy} onPress={() => {
                  if (resourceId) { void toggle(person.id, person.displayName); return; }
                  setInvitedIds(current => invited ? current.filter(id => id !== person.id) : [...current, person.id]);
                  showToast(invited ? 'info' : 'success', invited ? 'Invitation canceled' : 'Invitation sent', person.displayName);
                }}
                accessibilityRole="button" accessibilityLabel={`${invited ? 'Cancel invitation for' : 'Invite'} ${person.displayName}`} style={styles.invite}>
                <Ionicons name={invited ? 'checkmark' : 'add'} size={17} color={colors.primary} />
                <Text style={styles.inviteLabel}>{invited ? 'Invited' : 'Invite'}</Text>
              </Pressable>
            </View>;
          })}
          {!!loadError && <Text accessibilityRole="alert" style={styles.note}>{loadError}</Text>}
          {people.length === 0 && !loadError && <Text style={styles.note}>No people found. Try another name or username.</Text>}
      </>;
    }}
  </SearchPickerModal>;
}
const baseStyles = StyleSheet.create({
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: colors.textSecondary, marginVertical: 12 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  avatar: { width: 46, height: 46, borderRadius: 11, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
  nameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  invite: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  inviteLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
});
