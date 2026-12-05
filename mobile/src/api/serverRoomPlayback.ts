import { createOperationId } from './operationId';
import { ApiError } from './client';
import type { RoomRequest } from './roomLifecycle';
import { isServerRoomId } from './serverRooms';

const statuses = ['idle', 'starting', 'playing', 'paused', 'error', 'ended'] as const;

export type RoomPlayback = {
  roomId: string;
  currentEntryId: string | null;
  transitionId: string | null;
  status: typeof statuses[number];
  revision: string;
  positionMs: number;
  failureCode: string | null;
};

export type PlaybackAction =
  | { type: 'play' | 'pause' | 'skip' }
  | { type: 'seek'; positionMs: number }
  | { type: 'started' | 'failed' | 'complete'; entryId: string; transitionId: string };

function parsePlayback(roomId: string, value: unknown): RoomPlayback {
  const data = value as Partial<RoomPlayback> | null;
  if (!data || data.roomId !== roomId || !data.status || !statuses.includes(data.status)
    || typeof data.revision !== 'string' || !/^\d+$/.test(data.revision)
    || typeof data.positionMs !== 'number' || !Number.isSafeInteger(data.positionMs) || data.positionMs < 0
    || (data.currentEntryId !== null && !isServerRoomId(data.currentEntryId ?? ''))
    || (data.transitionId !== null && !isServerRoomId(data.transitionId ?? ''))
    || (data.failureCode !== null && typeof data.failureCode !== 'string')) {
    throw new Error('The service returned invalid playback state.');
  }
  return data as RoomPlayback;
}

export async function loadRoomPlayback(request: RoomRequest, roomId: string) {
  return parsePlayback(roomId, await request(`/api/v1/rooms/${roomId}/playback`));
}

export async function updateRoomPlayback(
  request: RoomRequest,
  expected: RoomPlayback,
  action: PlaybackAction,
  active: () => boolean,
) {
  const { roomId } = expected;
  const path = `/api/v1/rooms/${roomId}/playback`;
  const callback = 'transitionId' in action;

  async function submit(current: RoomPlayback) {
    if (!active()) return current;
    const body = { expectedRevision: current.revision, operationId: createOperationId() };
    if (callback) {
      if (current.currentEntryId !== action.entryId || current.transitionId !== action.transitionId) return current;
      if (action.type === 'complete') {
        if (current.status !== 'playing') return current;
        return parsePlayback(roomId, await request(`${path}/complete`, {
          method: 'POST', body: { ...body, entryId: action.entryId, transitionId: action.transitionId },
        }));
      }
      if (current.status !== 'starting' && !(action.type === 'failed' && current.status === 'playing')) return current;
      return parsePlayback(roomId, await request(`${path}/acknowledge`, {
        method: 'POST',
        body: {
          ...body, transitionId: action.transitionId, result: action.type,
          ...(action.type === 'failed' ? { failureCode: current.status === 'playing' ? 'AUDIO_STREAM_INTERRUPTED' : 'AUDIO_UNAVAILABLE' } : {}),
        },
      }));
    }
    if (current.status !== expected.status || current.currentEntryId !== expected.currentEntryId
      || current.transitionId !== expected.transitionId) {
      throw new Error('Playback changed. Review the room and try again.');
    }
    return parsePlayback(roomId, await request(`${path}/${action.type}`, {
      method: 'POST', body: action.type === 'seek' ? { ...body, positionMs: action.positionMs } : body,
    }));
  }

  const current = await loadRoomPlayback(request, roomId);
  try {
    return await submit(current);
  } catch (cause) {
    // A concurrent vote may change the revision while the native callback is in flight.
    if (!callback || !(cause instanceof ApiError) || cause.code !== 'REVISION_CONFLICT') throw cause;
    return submit(await loadRoomPlayback(request, roomId));
  }
}

export async function loadAudiusStream(request: RoomRequest, songId: string) {
  const song = await request(`/api/v1/songs/${songId}`) as { id?: string; sources?: unknown[] } | null;
  if (song?.id !== songId || !Array.isArray(song.sources)) throw new Error('The service returned an invalid song.');
  for (const source of song.sources) {
    const mapping = source as { providerName?: string; providerTrackId?: unknown } | null;
    if (mapping?.providerName === 'Audius' && typeof mapping.providerTrackId === 'string'
      && /^[A-Za-z0-9]+$/.test(mapping.providerTrackId)) {
      return `https://api.audius.co/v1/tracks/${mapping.providerTrackId}/stream?app_name=Cuevo`;
    }
  }
  throw new Error('This song has no Audius stream.');
}
