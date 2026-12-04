import type { Vote } from '../state/roomQueue';
import type { RoomRequest } from './roomLifecycle';
import { isServerRoomId } from './serverRooms';

type Entry = {
  id: string;
  songId: string;
  title: string;
  artist: string;
  durationMs: number;
  addedByAccountId: string;
  insertionOrder: number;
  score: number;
  myVote: Vote;
};

type Queue = { roomId: string; revision: string; currentEntry: Entry | null; items: Entry[] };
type QueueAction = { type: 'suggest'; songId: string } | { type: 'remove'; entryId: string }
  | { type: 'vote'; entryId: string; value: Vote };

function invalidQueue(): never {
  throw new Error('The service returned an invalid room queue.');
}

function parseEntry(value: unknown): Entry {
  const entry = value as Partial<Entry> | null;
  if (!entry || !isServerRoomId(entry.id ?? '') || !isServerRoomId(entry.songId ?? '')
    || !isServerRoomId(entry.addedByAccountId ?? '') || typeof entry.title !== 'string'
    || typeof entry.artist !== 'string' || !Number.isSafeInteger(entry.durationMs)
    || Number(entry.durationMs) < 0 || !Number.isSafeInteger(entry.insertionOrder)
    || !Number.isSafeInteger(entry.score)
    || (entry.myVote !== -1 && entry.myVote !== 0 && entry.myVote !== 1)) invalidQueue();
  return entry as Entry;
}

function parseQueue(roomId: string, value: unknown): Queue {
  const queue = value as Partial<Queue> | null;
  if (!queue || queue.roomId !== roomId || typeof queue.revision !== 'string'
    || !/^\d+$/.test(queue.revision) || !Array.isArray(queue.items)) invalidQueue();
  const items = queue.items.map(parseEntry);
  const currentEntry = queue.currentEntry === null ? null : parseEntry(queue.currentEntry);
  const ids = items.map(entry => entry.id);
  if (currentEntry) ids.push(currentEntry.id);
  if (new Set(ids).size !== ids.length) invalidQueue();
  return { roomId, revision: queue.revision, items, currentEntry };
}

export async function loadRoomQueue(request: RoomRequest, roomId: string) {
  return parseQueue(roomId, await request(`/api/v1/rooms/${roomId}/queue`));
}

export async function updateRoomQueue(request: RoomRequest, queue: Queue, operationId: string, action: QueueAction) {
  const path = `/api/v1/rooms/${queue.roomId}/queue`;
  const body = { expectedRevision: queue.revision, operationId };
  if (action.type === 'suggest') {
    return parseQueue(queue.roomId, await request(`${path}/suggestions`, { method: 'POST', body: { ...body, songId: action.songId } }));
  }
  const entryPath = `${path}/${action.entryId}`;
  if (action.type === 'remove') {
    return parseQueue(queue.roomId, await request(entryPath, { method: 'DELETE', body }));
  }
  return parseQueue(queue.roomId, await request(`${entryPath}/vote`, { method: 'PUT', body: { ...body, value: action.value } }));
}
