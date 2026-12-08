import ProfilePhoto from './ProfilePhoto';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useAppColors } from '../theme/useAppColors';
import AccountBadges from './AccountBadges';
import SearchPickerModal from './SearchPickerModal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useProfileSearch } from '../hooks/useProfileSearch';
import { useFriendships } from '../state/FriendshipsContext';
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
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const playlists = usePlaylists(), rooms = useServerRooms();
  const { account } = useAuth();
  const { invite, revoke, sentInvitations, loadOutgoing } = roomId ? rooms : playlists;
  const resourceId = roomId ?? playlistId;
  useEffect(() => { if (visible && resourceId) void loadOutgoing(resourceId).catch(cause => showToast('error', 'Could not load invitations', cause instanceof Error ? cause.message : 'Please try again.')); }, [visible, resourceId, loadOutgoing]);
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
      return <InviteResults query={query} live={!!resourceId} render={candidates => {
        const people = candidates.filter(person => person.id !== 'self' && person.id !== selfId &&
          (!memberIds.includes(person.id) || !!(resourceId && sentInvitations[resourceId]?.[person.id])));
        return <>
          {people.map(person => {
            const invited = resourceId ? !!sentInvitations[resourceId]?.[person.id] : invitedIds.includes(person.id);
            return <View key={person.id} style={styles.person}>
              <View style={[styles.avatar, { backgroundColor: person.avatarColor }]}><ProfilePhoto uri={person.avatarUri}><Text style={styles.initial}>{person.displayName.charAt(0)}</Text></ProfilePhoto></View>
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
          {people.length === 0 && <Text style={styles.note}>No people to invite match this search.</Text>}
        </>;
      }} />;
    }}
  </SearchPickerModal>;
}
type Candidate = Pick<(typeof mockAccounts)[number], 'id' | 'displayName' | 'avatarColor' | 'verified' | 'subscriptionActive'> & { avatarUri: string | null };

function InviteResults({ query, live, render }: {
  query: string; live: boolean; render: (people: Candidate[]) => React.ReactNode;
}) {
  const styles = useThemedStyles(baseStyles);
  const { api } = useFriendships();
  const search = useProfileSearch(api, live ? query : '');
  if (!live) return render(mockAccounts.filter(person => `${person.displayName} ${person.username}`.toLocaleLowerCase().includes(query)));
  if (!search.enabled) return <Text style={styles.note}>Enter at least two characters.</Text>;
  const candidates = search.items.map(person => ({
    id: person.accountId, displayName: person.displayName || person.username, avatarColor: '#FFF0E8', avatarUri: person.avatarUri,
    verified: person.isVerified, subscriptionActive: person.isPlus,
  }));
  return <>
    {(candidates.length > 0 || (!search.loading && !search.error)) && render(candidates)}
    {search.loading && <Text style={styles.note}>Searching profiles…</Text>}
    {!!search.error && <Text accessibilityRole="alert" style={styles.note}>{search.error}</Text>}
    {!search.loading && (search.more || !!search.error) && <Pressable accessibilityRole="button" onPress={search.load}>
      <Text style={styles.inviteLabel}>{search.error ? 'Try again' : 'Show more people'}</Text>
    </Pressable>}
  </>;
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
