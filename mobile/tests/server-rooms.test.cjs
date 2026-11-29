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
const room = { id: '349e34fc-1686-401a-9ec2-c2569c1952ef', hostAccountId: '11111111-1111-4111-8111-111111111111', name: 'test', description: '', visibility: 'public', status: 'active', revision: '1', participantsCount: 1, viewerRole: 'host', permissions: { canRead: true, canJoin: false, canLeave: false, canManage: true, canInvite: true, canVote: true } };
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
