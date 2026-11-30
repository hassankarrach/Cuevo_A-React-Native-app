import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import type { RoomDetail } from '../../api/roomLifecycle';
import { useAuth } from '../../state/AuthContext';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { useLocalProfile } from '../../state/ProfileContext';
import { showToast } from '../../utils/toast';
import InvitePeopleModal from '../../components/InvitePeopleModal';
import RoomPage from './RoomPage';
import EditRoomModal from './components/EditRoomModal';
import RoomCodeModal from './components/RoomCodeModal';
import type { Playback } from '../../state/roomQueue';

export default function ServerRoomScreen({ id }: { id: string }) {
  const { account } = useAuth(), { profile } = useLocalProfile();
  const { request, loadRoom, join, leave, end, update, busy } = useServerRooms();
  const [room, setRoom] = useState<RoomDetail | null>(null), [people, setPeople] = useState<Record<string, string>>({}), [error, setError] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false), [editingRoom, setEditingRoom] = useState<RoomDetail | null>(null), [codeOpen, setCodeOpen] = useState(false);
  const active = useRef(false), sequence = useRef(0);
  const reload = useCallback(async () => {
    const started = ++sequence.current;
    try {
      const data = await loadRoom(id);
      if (!active.current || sequence.current !== started) return;
      setRoom(data); setError('');
      const ids = [...new Set([data.hostAccountId, ...data.participants.map(person => person.accountId)])];
      const resolved = await Promise.all(ids.map(async participantId => {
        if (participantId === account?.id) return [participantId, profile.displayName || 'You'] as const;
        try { const result = await request(`/api/v1/profiles/${participantId}`) as { displayName?: string }; return [participantId, typeof result.displayName === 'string' ? result.displayName : 'Listener'] as const; }
        catch { return [participantId, 'Listener'] as const; }
      }));
      if (active.current && sequence.current === started) setPeople(Object.fromEntries(resolved));
    } catch (cause) {
      if (active.current && sequence.current === started) { setRoom(null); setError(cause instanceof Error ? cause.message : 'Could not load room.'); }
      throw cause;
    }
  }, [id, loadRoom, request, account?.id, profile.displayName]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    void reload().catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void reload().catch(() => undefined); });
    return () => { active.current = false; sequence.current++; subscription.remove(); };
  }, [reload]));
  async function change(operation: () => Promise<unknown>, message: string) {
    try { await operation(); await reload(); if (active.current) showToast('success', message); }
    catch (cause) { await reload().catch(() => undefined); if (active.current) showToast('error', 'Could not update room', cause instanceof Error ? cause.message : 'Refresh and review before trying again.'); }
  }
  const playback: Playback = { tracks: [], currentId: null, isPlaying: false, elapsed: 0, ended: room?.status === 'ended', nextOrder: 0 };
  const available = room?.status === 'active' && !busy;
  return <RoomPage
    room={{ name: room?.name ?? 'Room', host: room?.hostAccountId === account?.id ? 'You' : people[room?.hostAccountId ?? ''] ?? 'Host', genres: '', participants: room?.participantsCount ?? 0, visibility: room?.visibility }}
    playback={playback} role={room?.viewerRole === 'member' ? 'participant' : room?.viewerRole ?? 'visitor'}
    participantIds={room?.participants.map(person => person.accountId) ?? []} hostId={room?.hostAccountId} people={people} activity={[]}
    notice={error || (!room ? 'Loading room…' : undefined)} onRetry={error ? () => { void reload().catch(() => undefined); } : undefined}
    onJoin={available && room.permissions.canJoin ? () => { void change(() => join(id, room.revision), 'Joined room'); } : undefined}
    onLeave={available && room.permissions.canLeave ? () => Alert.alert('Leave room?', 'You will leave the participant list.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Leave', onPress: () => { void change(() => leave(id, room.revision), 'Left room'); } }]) : undefined}
    onEnd={available && room.permissions.canManage ? () => Alert.alert('End this room?', 'Joining and further changes will close. The room remains available to authorized viewers.', [{ text: 'Cancel', style: 'cancel' }, { text: 'End room', style: 'destructive', onPress: () => { void change(() => end(id, room.revision), 'Room ended'); } }]) : undefined}
    onInvite={available && room.permissions.canInvite ? () => setInviteOpen(true) : undefined}
    onEdit={available && room.permissions.canManage ? () => setEditingRoom(room) : undefined}
    onCode={available && room.permissions.canManage ? () => setCodeOpen(true) : undefined}
  >
    {room && editingRoom && <EditRoomModal room={editingRoom} onClose={() => setEditingRoom(null)} onSave={async details => { try { await update(id, details, editingRoom.revision); } catch (cause) { await reload().catch(() => undefined); throw cause; } setEditingRoom(null); await reload(); }} />}
    {room && inviteOpen && <InvitePeopleModal roomId={id} visible onClose={() => { setInviteOpen(false); void reload().catch(() => undefined); }} memberIds={room.participants.map(person => person.accountId)} title="Invite people" />}
    {room && codeOpen && <RoomCodeModal id={id} isPrivate={room.visibility === 'private'} onClose={() => setCodeOpen(false)} onChanged={reload} />}
  </RoomPage>;
}
