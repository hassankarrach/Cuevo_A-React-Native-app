import { useAppColors } from '../../theme/useAppColors';
import { router, usePathname } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppNotification } from '../../api/notifications';
import { useNotifications } from '../../state/NotificationsContext';
import { useFriendships } from '../../state/FriendshipsContext';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { usePlaylists } from '../../state/PlaylistsContext';
import { showToast } from '../../utils/toast';
import HomeHeader from '../../screens/home/components/HomeHeader';
import SearchModal from '../../screens/home/components/SearchModal';
import AccountMenuModal from '../../screens/home/components/AccountMenuModal';
import NotificationsModal from '../../screens/home/components/notifications/NotificationsModal';

export default function MainHeader() {
  const colors = useAppColors();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notifications = useNotifications();
  const friendships = useFriendships(), rooms = useServerRooms(), playlists = usePlaylists();
  const pending = useRef(false);
  const [responding, setResponding] = useState(false);
  const [actionTargets, setActionTargets] = useState<string[]>([]);
  const [resolving, setResolving] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(72);
  async function openNotifications() {
    setAccountOpen(false); setNotificationsOpen(true); setActionTargets([]); setResolving(true);
    void notifications.refresh();
    try {
      const [social, roomInvites, playlistInvites] = await Promise.allSettled([friendships.refresh(), rooms.loadInvitations(), playlists.loadInvitations()]);
      setActionTargets([...(social.status === 'fulfilled' ? social.value.incoming : []).map(item => `friend_request:profile:${item.id}`),
        ...(roomInvites.status === 'fulfilled' ? roomInvites.value : []).filter(item => item.status === 'pending').map(item => `room_invitation:room:${item.id}`),
        ...(playlistInvites.status === 'fulfilled' ? playlistInvites.value : []).filter(item => item.status === 'pending').map(item => `playlist_invitation:playlist:${item.id}`)]);
      for (const result of [social, roomInvites, playlistInvites]) if (result.status === 'rejected') report(result.reason);
    } catch (cause) { report(cause); }
    finally { setResolving(false); }
  }
  function report(cause: unknown) { showToast('error', cause instanceof Error ? cause.message : 'Could not complete this action.'); }
  async function respond(notification: AppNotification, response: 'accepted' | 'declined') {
    if (pending.current || notifications.busy) return;
    pending.current = true; setResponding(true);
    try {
      const destination = notification.destination;
      if (!destination) throw new Error('This notification is no longer available.');
      if (notification.kind === 'friend_request' && destination.type === 'profile') {
        const { incoming } = await friendships.refresh();
        const item = incoming.find(item => item.id === notification.action?.id && item.accountId === destination.id);
        if (!item) throw new Error('This friend request is no longer pending.');
        await friendships.respond(item, response === 'accepted' ? 'accept' : 'decline');
      } else if (notification.kind === 'room_invitation' && destination.type === 'room') {
        const invitations = await rooms.loadInvitations();
        const item = invitations.find(item => item.id === notification.action?.id && item.roomId === destination.id && item.status === 'pending');
        if (!item) throw new Error('This room invitation is no longer pending.');
        await rooms.respondInvitation(item, response);
      } else if (notification.kind === 'playlist_invitation' && destination.type === 'playlist') {
        const invitations = await playlists.loadInvitations();
        const item = invitations.find(item => item.id === notification.action?.id && item.playlistId === destination.id && item.status === 'pending');
        if (!item) throw new Error('This playlist invitation is no longer pending.');
        await playlists.respondInvitation(item, response);
      } else throw new Error('Open this notification to review it.');
      showToast('success', response === 'accepted' ? 'Request accepted' : 'Request declined');
      await notifications.markRead(notification.id);
      if (response === 'accepted' && notification.kind === 'room_invitation' && notification.destination?.type === 'room') {
        setNotificationsOpen(false);
        router.push({ pathname: '/room/[id]', params: { id: notification.destination.id } });
      }
    } catch (cause) { report(cause); }
    finally { pending.current = false; setResponding(false); }
  }
  async function openNotification(notification: AppNotification) {
    if (notifications.busy || pending.current) return;
    try { await notifications.markRead(notification.id); } catch (cause) { report(cause); return; }
    const destination = notification.destination;
    if (!destination) { showToast('info', 'This notification has no available destination.'); return; }
    setNotificationsOpen(false);
    const { type, id } = destination;
    if (notification.kind === 'room_invitation') router.push('/rooms');
    else if (notification.kind === 'playlist_invitation') router.push('/playlists');
    else if (type === 'profile') router.push({ pathname: '/profile', params: { userId: id } });
    else if (type === 'room') router.push({ pathname: '/room/[id]', params: { id } });
    else router.push({ pathname: '/playlist/[id]', params: { id } });
  }
  return <>
      <View pointerEvents="box-none" style={{ paddingTop: insets.top, paddingHorizontal: 20, backgroundColor: colors.dark ? 'transparent' : colors.surface }}>
      <View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>
        <HomeHeader onHomePress={pathname === '/assistant' ? () => { setAccountOpen(false); setNotificationsOpen(false); setSearchOpen(false); Keyboard.dismiss(); router.navigate('/home'); } : undefined} onSearchPress={() => { setAccountOpen(false); setNotificationsOpen(false); setSearchOpen(true); }} onAccountPress={() => { setNotificationsOpen(false); setAccountOpen(true); }} accountOpen={accountOpen} onNotificationsPress={() => { if (!resolving) void openNotifications(); }} unreadCount={notifications.unreadCount} notificationsOpen={notificationsOpen} />
      </View>
      </View>
      <SearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />
      <AccountMenuModal visible={accountOpen} top={insets.top + headerHeight + 6} onClose={() => setAccountOpen(false)} />
      <NotificationsModal visible={notificationsOpen} top={insets.top + headerHeight + 6}
        actionTargets={actionTargets} notifications={notifications.items} loading={notifications.loading} busy={notifications.busy || responding || resolving} error={notifications.error} hasMore={notifications.hasMore} onMore={() => void notifications.more()} onRefresh={() => void notifications.refresh()} onClose={() => setNotificationsOpen(false)} onOpen={openNotification} onRespond={respond}
        onReadAll={() => { if (!pending.current) void notifications.markRead().catch(report); }} />
  </>;
}
