import { useNotifications } from '../../state/NotificationsContext';
import { useActionAlert } from '../../components/ActionAlerts';
import { createOperationId } from '../../api/operationId';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { loadRoomQueue, updateRoomQueue } from '../../api/serverRoomQueue';
import { loadRoomPlayback, updateRoomPlayback, type PlaybackAction, type RoomPlayback } from '../../api/serverRoomPlayback';
import { searchPlaylistSongs } from '../../api/playlistSongs';
import { parseSocialProfile } from '../../api/profileSocial';
import SongPickerModal from '../../components/SongPickerModal';
import { RoomApi, type RoomDetail } from '../../api/roomLifecycle';
import type { RoomActivityEvent } from './components/RoomActivity';
import { useAuth } from '../../state/AuthContext';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { useLocalProfile } from '../../state/ProfileContext';
import { useResourceEvents } from '../../state/useResourceEvents';
import { showToast } from '../../utils/toast';
import InvitePeopleModal from '../../components/InvitePeopleModal';
import RoomPage from './RoomPage';
import RoomAudiusPlayer from './components/RoomAudiusPlayer';
import RoomPageSkeleton from './components/RoomPageSkeleton';
import type { ParticipantProfile } from './components/RoomParticipants';
import EditRoomModal from './components/EditRoomModal';
import RoomDiscoveryModal from './components/RoomDiscoveryModal';
import RoomCodeModal from './components/RoomCodeModal';
import type { Playback } from '../../state/roomQueue';

function activityEvent(item: { eventId: string; type: string; occurredAt: string }): RoomActivityEvent {
  const labels: Record<string, string> = { 'room.created': 'Room created', 'room.updated': 'Room details changed', 'room.ended': 'Room ended', 'room.member.joined': 'Someone joined', 'room.member.left': 'Someone left', 'room.invitation.updated': 'Invitation updated', 'room.queue.updated': 'Queue changed', 'room.playback.updated': 'Playback changed' };
  return { id: item.eventId, message: labels[item.type] ?? 'Room activity', timestamp: Date.parse(item.occurredAt), icon: 'radio' };
}

export default function ServerRoomScreen({ id }: { id: string }) {
  const showAlert = useActionAlert();
  const { account } = useAuth(), { profile } = useLocalProfile();
  const { request, loadRoom, join, leave, end, update, busy, recordAction } = useServerRooms();
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [activity, setActivity] = useState<RoomActivityEvent[]>([]);
  const [activityError, setActivityError] = useState('');
  const [activityCursor, setActivityCursor] = useState<string | null>(null);
  const activityPending = useRef(false);
  const [people, setPeople] = useState<Record<string, ParticipantProfile>>({});
  const [error, setError] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomDetail | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [queue, setQueue] = useState<Awaited<ReturnType<typeof loadRoomQueue>> | null>(null);
  const [queueError, setQueueError] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const [snapshot, setSnapshot] = useState<RoomPlayback | null>(null);
  const [playbackError, setPlaybackError] = useState('');
  const [playbackBusy, setPlaybackBusy] = useState(false);
  const [position, setPosition] = useState<{ transitionId: string; seconds: number }>();
  const [guestClock, setGuestClock] = useState<{ snapshot: RoomPlayback; seconds: number }>();
  const [seek, setSeek] = useState<typeof position>();
  const playbackCommands = useRef(Promise.resolve());
  const focusGeneration = useRef(0);
  const queuePending = useRef(false);
  const searchSongs = useCallback((query: string, cursor?: string) => searchPlaylistSongs(request, query.slice(0, 100), cursor), [request]);
  const active = useRef(false);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const started = ++sequence.current;
    const isCurrent = () => active.current && sequence.current === started;
    try {
      const details = loadRoom(id);
      const resources = Promise.all([
        loadRoomQueue(request, id).then(value => ({ value, error: '' }), cause => ({
          value: null, error: cause instanceof Error ? cause.message : 'Could not load the queue.',
        })),
        loadRoomPlayback(request, id).then(value => ({ value, error: '' }), cause => ({
          value: null, error: cause instanceof Error ? cause.message : 'Could not load playback.',
        })),
      ]);
      const data = await details;
      if (!isCurrent()) return;
      setRoom(data);
      setError('');
      void new RoomApi(request, createOperationId).activity(id).then(page => {
        if (isCurrent()) { setActivity(page.items.map(activityEvent)); setActivityCursor(page.nextCursor); setActivityError(''); }
      }).catch(cause => { if (isCurrent()) setActivityError(cause instanceof Error ? cause.message : 'Could not load room activity.'); });

      const ids = [...new Set([data.hostAccountId, ...data.participants.map(person => person.accountId)])];
      void Promise.all(ids.map(async participantId => {
        if (participantId === account?.id) {
          return [participantId, { displayName: profile.displayName || 'You', avatarUri: profile.avatarUri }] as const;
        }
        try {
          const participant = parseSocialProfile(await request(`/api/v1/profiles/${participantId}`), participantId);
          const avatar = participant.avatarUri
            ? await request(participant.avatarUri, { responseType: 'image' }).catch(() => null)
            : null;
          return [participantId, {
            displayName: participant.displayName,
            avatarUri: typeof avatar === 'string' ? avatar : null,
          }] as const;
        } catch {
          return [participantId, { displayName: 'Listener', avatarUri: null }] as const;
        }
      })).then(resolved => {
        if (isCurrent()) setPeople(Object.fromEntries(resolved));
      });

      const [queueResult, playbackResult] = await resources;
      if (!isCurrent()) return;
      setFocused(true);
      setQueue(queueResult.value);
      setQueueError(queueResult.error);
      setSnapshot(playbackResult.value);
      setPlaybackError(playbackResult.error);
      return true;
    } catch (cause) {
      if (isCurrent()) {
        setRoom(null);
        setPeople({});
        setQueue(null);
        setSnapshot(null);
        setError(cause instanceof Error ? cause.message : 'Could not load room.');
      }
      throw cause;
    }
  }, [id, loadRoom, request, account?.id, profile.displayName, profile.avatarUri]);
  const moreActivity = async () => {
    if (!activityCursor || activityPending.current) return;
    activityPending.current = true;
    try { const page = await new RoomApi(request, createOperationId).activity(id, activityCursor); if (active.current) { setActivity(current => [...current, ...page.items.filter(item => !current.some(existing => existing.id === item.eventId)).map(activityEvent)]); setActivityCursor(page.nextCursor); setActivityError(''); } }
    catch (cause) { if (active.current) setActivityError(cause instanceof Error ? cause.message : 'Could not load room activity.'); }
    finally { activityPending.current = false; }
  };
  useFocusEffect(useCallback(() => {
    active.current = true;
    let focused = true;
    void reload().then(loaded => {
      if (focused && loaded) recordAction('room.view');
    }).catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void reload().catch(() => undefined); });
    return () => {
      focused = false; active.current = false; sequence.current++; focusGeneration.current++;
      setFocused(false);
      subscription.remove();
    };
  }, [reload, recordAction]));
  const watchRoom = focused && room?.status === 'active';
  const queueRevision = queue?.revision;
  const { refresh: refreshNotifications } = useNotifications();
  const onRoomEvent = useCallback(async () => {
    await Promise.all([reload(), refreshNotifications()]);
  }, [reload, refreshNotifications]);
  const roomEventsConnected = useResourceEvents('room', id, watchRoom ? queueRevision ?? room.revision : undefined, onRoomEvent);
  const watchGuestPlayback = watchRoom && !room.permissions.canManage;
  useEffect(() => {
    if (!watchRoom || roomEventsConnected) return;
    let stopped = false;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending || AppState.currentState !== 'active' || queuePending.current) return;
      const started = sequence.current;
      pending = true;
      try {
        const latest = await loadRoomQueue(request, id);
        if (stopped || !active.current || started !== sequence.current || queuePending.current) return;
        if (latest.revision !== queueRevision) await reload();
      } catch {
        // Recheck authorization and surface errors through the normal room loader.
        if (!stopped && active.current && started === sequence.current && !queuePending.current) {
          await reload().catch(() => undefined);
        }
      } finally {
        pending = false;
      }
    }, 2500);
    return () => { stopped = true; clearInterval(timer); };
  }, [id, reload, request, roomEventsConnected, queueRevision, watchRoom]);

  useEffect(() => {
    if (!watchGuestPlayback || snapshot?.status !== 'playing') return;
    const started = performance.now();
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      setGuestClock({ snapshot, seconds: (snapshot.positionMs + performance.now() - started) / 1000 });
    }, 250);
    return () => clearInterval(timer);
  }, [snapshot, watchGuestPlayback]);
  const runPlayback = useCallback((expected: RoomPlayback, action: PlaybackAction) => {
    if (!active.current) return;
    const generation = focusGeneration.current;
    const isActive = () => active.current && focusGeneration.current === generation;
    setPlaybackBusy(true);
    const command = playbackCommands.current.then(async () => {
      if (!isActive()) return;
      try {
        const result = await updateRoomPlayback(request, expected, action, isActive);
        if (!isActive()) return;
        sequence.current++;
        setSnapshot(result);
        if (action.type === 'seek' && result.transitionId) {
          const location = { transitionId: result.transitionId, seconds: result.positionMs / 1000 };
          setSeek(location);
          setPosition(location);
        }
        setPlaybackError('');
        if (result.currentEntryId !== expected.currentEntryId) await reload();
      } catch (cause) {
        if (!isActive()) return;
        await reload().catch(() => undefined);
        if (isActive()) setPlaybackError(cause instanceof Error ? cause.message : 'Could not update playback.');
      }
    }).finally(() => {
      if (active.current && playbackCommands.current === command) setPlaybackBusy(false);
    });
    playbackCommands.current = command;
  }, [reload, request]);
  const onProgress = useCallback((transitionId: string, seconds: number) => {
    if (active.current) setPosition({ transitionId, seconds });
  }, []);
  async function change(operation: () => Promise<unknown>, message: string) {
    try { await operation(); await reload(); if (active.current) showToast('success', message); }
    catch (cause) { await reload().catch(() => undefined); if (active.current) showToast('error', 'Could not update room', cause instanceof Error ? cause.message : 'Refresh and review before trying again.'); }
  }
  async function mutateQueue(action: Parameters<typeof updateRoomQueue>[3]) {
    if (!queue || queue.roomId !== id || queuePending.current || busy
      || room?.status !== 'active' || !room.permissions.canVote) throw new Error('Refresh the room before trying again.');
    queuePending.current = true;
    setQueueBusy(true);
    try {
      const updated = await updateRoomQueue(request, queue, createOperationId(), action);
      if (active.current) {
        sequence.current++;
        setQueue(updated);
        await reload().catch(() => undefined);
      }
    } catch (cause) {
      if (active.current) await reload().catch(() => undefined);
      throw cause;
    } finally {
      queuePending.current = false;
      setQueueBusy(false);
    }
  }
  function reportQueueError(cause: unknown) {
    if (active.current) showToast('error', 'Could not update the queue', cause instanceof Error ? cause.message : 'Refresh and review before trying again.');
  }
  const available = room?.status === 'active' && !busy && !queueBusy;
  const canChangeQueue = available && !playbackBusy && !!queue && room.permissions.canVote;
  const canControl = available && !playbackBusy && !!snapshot && room.permissions.canManage && snapshot.status !== 'ended';
  const entries = queue?.currentEntry ? [queue.currentEntry, ...queue.items] : queue?.items ?? [];
  const currentEntry = queue?.currentEntry?.id === snapshot?.currentEntryId ? queue?.currentEntry : null;
  let hostStream: (RoomPlayback & { currentEntryId: string; transitionId: string }) | null = null;
  if (focused && room?.status === 'active' && room.permissions.canManage && currentEntry
    && snapshot?.currentEntryId && snapshot.transitionId && (snapshot.status === 'starting' || snapshot.status === 'playing')) {
    hostStream = { ...snapshot, currentEntryId: snapshot.currentEntryId, transitionId: snapshot.transitionId };
  }
  const playback: Playback = {
    tracks: entries.map(entry => ({
      id: entry.id, songId: entry.songId, title: entry.title, artist: entry.artist,
      addedBy: entry.addedByAccountId === account?.id ? 'You' : people[entry.addedByAccountId]?.displayName ?? 'Listener',
      duration: `${Math.floor(entry.durationMs / 60000)}:${String(Math.floor(entry.durationMs / 1000) % 60).padStart(2, '0')}`,
      tint: '#F6BD86', order: entry.insertionOrder,
      // The shared queue presentation adds the viewer vote to its base score.
      score: entry.score - entry.myVote, vote: entry.myVote,
    })),
    currentId: currentEntry?.id ?? null, isPlaying: snapshot?.status === 'playing',
    elapsed: watchGuestPlayback && guestClock && guestClock.snapshot === snapshot && currentEntry
      ? Math.min(guestClock.seconds, currentEntry.durationMs / 1000)
      : position && position.transitionId === snapshot?.transitionId ? position.seconds : (snapshot?.positionMs ?? 0) / 1000,
    ended: room?.status === 'ended', nextOrder: 0,
  };
  const audio = hostStream && currentEntry && <RoomAudiusPlayer key={hostStream.transitionId} request={request} songId={currentEntry.songId}
    snapshot={hostStream} seek={seek} onEvent={runPlayback} onProgress={onProgress} />;
  if (!room && !error) return <RoomPageSkeleton />;
  return <RoomPage
    audio={Platform.OS === 'web' ? audio : undefined}
    room={{ name: room?.name ?? 'Room', host: room?.hostAccountId === account?.id ? 'You' : people[room?.hostAccountId ?? '']?.displayName ?? 'Host', genres: room?.genre ?? '', participants: room?.participantsCount ?? 0, visibility: room?.visibility }}
    playback={playback} role={room?.viewerRole === 'member' ? 'participant' : room?.viewerRole ?? 'visitor'}
    participantIds={room?.participants.map(person => person.accountId) ?? []} hostId={room?.hostAccountId} people={people} activity={activity} activityError={activityError} onActivityRetry={() => { void reload().catch(() => undefined); }} onActivityMore={activityCursor ? () => { void moreActivity(); } : undefined}
    notice={error || undefined} onRetry={error ? () => { void reload().catch(() => undefined); } : undefined}
    queueLoading={!queue && !queueError} queueError={queueError} onQueueRetry={() => { void reload().catch(() => undefined); }}
    playbackStatus={snapshot?.status} playbackError={playbackError}
    onToggle={canControl ? () => runPlayback(snapshot, {
      type: snapshot.status === 'playing' || snapshot.status === 'starting' ? 'pause' : 'play',
    }) : undefined}
    onNext={canControl && currentEntry ? () => runPlayback(snapshot, { type: 'skip' }) : undefined}
    onSeek={canControl && currentEntry && (snapshot.status === 'playing' || snapshot.status === 'paused')
      ? seconds => runPlayback(snapshot, { type: 'seek', positionMs: Math.round(Math.max(0, Math.min(seconds * 1000, currentEntry.durationMs))) })
      : undefined}
    allowVisitorVote
    onSuggest={canChangeQueue ? () => setSuggestOpen(true) : undefined}
    onVote={canChangeQueue ? (entryId, value) => { void mutateQueue({ type: 'vote', entryId, value }).catch(reportQueueError); } : undefined}
    canRemoveTrack={entryId => !!queue?.items.some(entry => entry.id === entryId &&
      (room?.permissions.canManage || entry.addedByAccountId === account?.id))}
    onRemove={canChangeQueue ? entryId => showAlert('Remove this suggestion?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void mutateQueue({ type: 'remove', entryId }).catch(reportQueueError); } },
    ]) : undefined}
    onJoin={available && room.permissions.canJoin ? () => { void change(() => join(id, room.revision), 'Joined room'); } : undefined}
    onLeave={available && room.permissions.canLeave ? () => showAlert('Leave room?', 'You will leave the participant list.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Leave', onPress: () => { void change(() => leave(id, room.revision), 'Left room'); } }]) : undefined}
    onEnd={available && room.permissions.canManage ? () => showAlert('End this room?', 'Joining and further changes will close. The room remains available to authorized viewers.', [{ text: 'Cancel', style: 'cancel' }, { text: 'End room', style: 'destructive', onPress: () => { void change(() => end(id, room.revision), 'Room ended'); } }]) : undefined}
    onInvite={available && room.permissions.canInvite ? () => setInviteOpen(true) : undefined}
    onEdit={available && room.permissions.canManage ? () => setEditingRoom(room) : undefined}
    onNearby={Platform.OS !== 'web' && available && room.permissions.canManage ? () => setNearbyOpen(true) : undefined}
    onCode={available && room.permissions.canManage ? () => setCodeOpen(true) : undefined}
  >
    {Platform.OS !== 'web' && audio}
    {suggestOpen && room?.status === 'active' && <SongPickerModal visible title="Suggest a song"
      onClose={() => setSuggestOpen(false)} songIds={entries.map(entry => entry.songId)} searchSongs={searchSongs}
      onAdd={async songId => { await mutateQueue({ type: 'suggest', songId }); setSuggestOpen(false); }} />}
    {room && editingRoom && <EditRoomModal room={editingRoom} onClose={() => setEditingRoom(null)} onSave={async details => { try { await update(id, details, editingRoom.revision); } catch (cause) { await reload().catch(() => undefined); throw cause; } setEditingRoom(null); await reload(); }} />}
    {room && inviteOpen && <InvitePeopleModal roomId={id} visible onClose={() => { setInviteOpen(false); void reload().catch(() => undefined); }} memberIds={room.participants.map(person => person.accountId)} title="Invite people" />}
    {room?.status === 'active' && room.permissions.canManage && nearbyOpen && <RoomDiscoveryModal key={id} id={id} onClose={() => setNearbyOpen(false)} />}
    {room && codeOpen && <RoomCodeModal id={id} isPrivate={room.visibility === 'private'} onClose={() => setCodeOpen(false)} onChanged={async () => { await reload(); }} />}
  </RoomPage>;
}
