/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/api/serverRooms.ts'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(mod, mod.exports);
const { parseServerRoom, mergeServerRoom, isServerRoomId } = mod.exports;
const room = { id: '349e34fc-1686-401a-9ec2-c2569c1952ef', hostAccountId: '11111111-1111-4111-8111-111111111111', name: 'test', description: '', genre: null, visibility: 'public', status: 'active', revision: '1', participantsCount: 1, viewerRole: 'host', permissions: { canRead: true, canJoin: false, canLeave: false, canManage: true, canInvite: true, canVote: true } };
test('server creation snapshots preserve real room identity and displayed fields', () => {
  const parsed = parseServerRoom(room);
  const stored = mergeServerRoom({}, parsed);
  assert.equal(stored[room.id].name, 'test');
  assert.equal(stored[room.id].participantsCount, 1);
  assert.equal(isServerRoomId(room.id), true);
  assert.equal(isServerRoomId('kitchen-disco'), false);
});
test('room snapshots require server identity, valid count and authorized reads', () => {
  assert.throws(() => parseServerRoom({ ...room, id: 'test' }));
  assert.throws(() => parseServerRoom({ ...room, participantsCount: -1 }));
  assert.throws(() => parseServerRoom({ ...room, permissions: { ...room.permissions, canRead: false } }));
  assert.equal(parseServerRoom({ ...room, visibility: 'private', viewerRole: 'visitor' }).permissions.canRead, true);
});
test('older server snapshots cannot overwrite newer revision or lifecycle', () => {
  const ended = { ...room, revision: '9007199254740994', status: 'ended' };
  const state = mergeServerRoom({}, ended);
  assert.equal(mergeServerRoom(state, { ...room, revision: '9007199254740993' }), state);
  assert.equal(mergeServerRoom(state, { ...ended, revision: '9007199254740995' })[room.id].revision, '9007199254740995');
});

const queueSource = fs.readFileSync(path.join(__dirname, '../src/api/serverRoomQueue.ts'), 'utf8');
const queueModule = { exports: {} };
const queueScript = ts.transpileModule(queueSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('module', 'exports', 'require', queueScript)(queueModule, queueModule.exports, name => {
  assert.equal(name, './serverRooms');
  return mod.exports;
});
const { loadRoomQueue, updateRoomQueue } = queueModule.exports;
const queueEntry = {
  id: '22222222-2222-4222-8222-222222222222',
  songId: '33333333-3333-4333-8333-333333333333',
  title: 'Song', artist: 'Artist', durationMs: 183000, addedByAccountId: room.hostAccountId,
  insertionOrder: 1, score: 3, myVote: 1,
};
const queue = { roomId: room.id, revision: '12', currentEntry: null, items: [queueEntry] };

test('queue voting sets or withdraws a vote on the occurrence using the snapshot revision', async () => {
  const request = async (path, options) => {
    assert.equal(path, `/api/v1/rooms/${room.id}/queue/${queueEntry.id}/vote`);
    assert.deepEqual(options, {
      method: 'PUT',
      body: { expectedRevision: '12', operationId: room.hostAccountId, value: 0 },
    });
    return { ...queue, revision: '13', items: [{ ...queueEntry, score: 2, myVote: 0 }] };
  };
  const updated = await updateRoomQueue(request, queue, room.hostAccountId, {
    type: 'vote', entryId: queueEntry.id, value: 0,
  });
  assert.equal(updated.items[0].score, 2);
  assert.equal(updated.items[0].myVote, 0);
});

test('queue rejects a response for another room or a repeated occurrence', async () => {
  await assert.rejects(loadRoomQueue(async () => ({ ...queue, roomId: room.hostAccountId }), room.id));
  await assert.rejects(loadRoomQueue(async () => ({ ...queue, currentEntry: queueEntry }), room.id));
});

const playbackModule = { exports: {} };
class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const playbackScript = ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/api/serverRoomPlayback.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
new Function('module', 'exports', 'require', playbackScript)(playbackModule, playbackModule.exports, name => {
  if (name === './operationId') return { createOperationId: () => room.hostAccountId };
  if (name === './client') return { ApiError };
  assert.equal(name, './serverRooms');
  return mod.exports;
});
const { updateRoomPlayback, loadAudiusStream } = playbackModule.exports;
const playing = {
  roomId: room.id, revision: '12', currentEntryId: queueEntry.id,
  transitionId: '44444444-4444-4444-8444-444444444444',
  status: 'playing', positionMs: 3000, failureCode: null,
};
const completion = { type: 'complete', entryId: queueEntry.id, transitionId: playing.transitionId };

test('a vote conflict can refresh completion only while its transition still matches', async () => {
  let reads = 0;
  let writes = 0;
  const request = async (path, options) => {
    if (!options) return { ...playing, revision: String(12 + reads++) };
    assert.ok(path.endsWith('/complete'));
    assert.equal(options.body.expectedRevision, String(12 + writes++));
    assert.equal(options.body.transitionId, playing.transitionId);
    if (writes === 1) throw new ApiError('REVISION_CONFLICT');
    return { ...playing, revision: '14', status: 'idle', currentEntryId: null, transitionId: null };
  };
  assert.equal((await updateRoomPlayback(request, playing, completion, () => true)).status, 'idle');
  assert.equal(writes, 2);

  const paused = { ...playing, status: 'paused', transitionId: room.hostAccountId };
  const changed = await updateRoomPlayback(async (_path, options) => {
    assert.equal(options, undefined);
    return paused;
  }, playing, completion, () => true);
  assert.equal(changed.status, 'paused');
});

test('Audius streaming uses the case-sensitive provider ID, even when another source is first', async () => {
  const song = { id: queueEntry.songId, sources: [{ providerName: 'Apple', providerTrackId: '123' }] };
  await assert.rejects(loadAudiusStream(async () => song, song.id), /no Audius stream/);
  const sources = [...song.sources, { providerName: 'Audius', providerTrackId: 'yNxE28E' }];
  assert.equal(await loadAudiusStream(async () => ({ ...song, sources }), song.id),
    'https://api.audius.co/v1/tracks/yNxE28E/stream?app_name=Cuevo');
});
