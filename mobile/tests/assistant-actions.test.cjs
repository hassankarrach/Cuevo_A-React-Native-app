/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/features/assistant/actionService.ts'), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
const { ActionService, supportedActions } = mod.exports;
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const self = uuid(1), target = uuid(2), song = uuid(3), entry = uuid(4), invitation = uuid(5), requestId = uuid(6), recipient = uuid(7), notification = uuid(8);
function harness(overrides = {}) {
  const calls = [];
  let serial = 100, actor = self, clock = 0;
  const resource = { id: target, name: 'Shared mix', revision: '5', description: 'Music', entries: [{ id: entry, songId: song }], permissions: { canRead: true, canEdit: true, canManage: true, canJoin: true, canLeave: true, canInvite: true } };
  const profile = { accountId: recipient, displayName: 'Jamie', username: 'jamie', permissions: { canRequestFriendship: true, canRemoveFriend: true } };
  const incoming = { id: requestId, accountId: recipient, displayName: 'Jamie', username: 'jamie' };
  const invite = { id: invitation, playlistId: target, roomId: target, inviterAccountId: recipient, status: 'pending' };
  const request = async (url, options) => {
    calls.push({ url, options });
    if (overrides.request) {
      const result = await overrides.request(url, options);
      if (result !== 'default') return result;
    }
    if (!options || options.method === 'GET') {
      if (url === '/api/v1/me/profile') return { ...profile, accountId: self, email: 'must-not-leak', secret: 'must-not-leak' };
      if (url.startsWith('/api/v1/profiles/')) return profile;
      if (url === `/api/v1/playlists/${target}` || url === `/api/v1/rooms/${target}`) return overrides.resource ?? resource;
      if (url === `/api/v1/songs/${song}`) return { id: song, title: 'Blue', artist: 'Artist' };
      if (url.includes('/invitations')) return { items: [invite] };
      if (url.includes('/friend-requests/')) return { items: [incoming], nextCursor: null };
      if (url === '/api/v1/notifications/unread-count') return { unreadCount: 2 };
      if (url === `/api/v1/notifications/${notification}`) return { id: notification, kind: 'room_invitation', destination: { type: 'room', id: target } };
      return { items: [resource], nextCursor: null };
    }
    if (url === `/api/v1/friends/${recipient}`) return undefined;
    if (url === '/api/v1/notifications/read') return { updatedCount: 2 };
    if (url === `/api/v1/notifications/${notification}/read`) return { id: notification, readAt: '2026-11-29T00:00:00Z' };
    if (url.startsWith('/api/v1/me/')) return { accountId: self };
    if (url.includes('friend-requests')) return { id: requestId, accountId: recipient, status: 'friends' };
    if (url.includes('/invitations')) return { id: invitation, status: 'accepted' };
    if (url === `/api/v1/playlists/${target}` && options.method === 'DELETE') return { deleted: true, revision: '6' };
    return { ...resource, revision: '6' };
  };
  const service = new ActionService(request, self, () => actor, () => uuid(serial++), () => undefined, () => clock);
  return { service, calls, changeActor: value => { actor = value; }, setTime: value => { clock = value; } };
}
const cases = [
  ['create_playlist', { name: 'Sunday' }, '/api/v1/playlists', 'POST'],
  ['update_playlist', { targetId: target, name: 'Sunday', visibility: 'private' }, `/api/v1/playlists/${target}`, 'PATCH'],
  ['delete_playlist', { targetId: target }, `/api/v1/playlists/${target}`, 'DELETE'],
  ['add_playlist_songs', { targetId: target, songIds: [song] }, `/api/v1/playlists/${target}/entries`, 'POST'],
  ['remove_playlist_song', { targetId: target, entryId: entry }, `/api/v1/playlists/${target}/entries/${entry}`, 'DELETE'],
  ['reorder_playlist', { targetId: target, entryIds: [entry] }, `/api/v1/playlists/${target}/entries/order`, 'PUT'],
  ['invite_to_playlist', { targetId: target, recipientId: recipient }, `/api/v1/playlists/${target}/invitations`, 'POST'],
  ['respond_playlist_invitation', { invitationId: invitation, response: 'accepted' }, `/api/v1/playlists/invitations/${invitation}/respond`, 'POST'],
  ['create_room', { name: 'Friday' }, '/api/v1/rooms', 'POST'],
  ['update_room', { targetId: target, description: 'Evening' }, `/api/v1/rooms/${target}`, 'PATCH'],
  ['join_room', { targetId: target }, `/api/v1/rooms/${target}/join`, 'POST'],
  ['leave_room', { targetId: target }, `/api/v1/rooms/${target}/leave`, 'POST'],
  ['end_room', { targetId: target }, `/api/v1/rooms/${target}/end`, 'POST'],
  ['invite_to_room', { targetId: target, recipientId: recipient }, `/api/v1/rooms/${target}/invitations`, 'POST'],
  ['respond_room_invitation', { invitationId: invitation, response: 'declined' }, `/api/v1/rooms/invitations/${invitation}/respond`, 'POST'],
  ['send_friend_request', { recipientId: recipient }, '/api/v1/friend-requests', 'POST'],
  ['accept_friend_request', { requestId }, `/api/v1/friend-requests/${requestId}/accept`, 'POST'],
  ['decline_friend_request', { requestId }, `/api/v1/friend-requests/${requestId}/decline`, 'POST'],
  ['cancel_friend_request', { requestId }, `/api/v1/friend-requests/${requestId}/cancel`, 'POST'],
  ['remove_friend', { recipientId: recipient }, `/api/v1/friends/${recipient}`, 'DELETE'],
  ['update_profile', { displayName: 'Alex', bio: '' }, '/api/v1/me/profile', 'PATCH'],
  ['update_profile_privacy', { privacy: 'friends' }, '/api/v1/me/privacy', 'PATCH'],
  ['update_music_preferences', { genres: ['Jazz'] }, '/api/v1/me/music-preferences', 'PUT'],
  ['mark_notification_read', { targetId: notification }, `/api/v1/notifications/${notification}/read`, 'PATCH'],
  ['mark_all_notifications_read', {}, '/api/v1/notifications/read', 'PATCH'],
  ['open_notification', { targetId: notification }, `/api/v1/rooms/${target}`, 'GET'],
];
for (const [action, input, url, method] of cases) test(`${action}: prepares without writes, executes exact approved route once`, async () => {
  const h = harness({ resource: action === 'add_playlist_songs' ? { id: target, name: 'Mix', revision: '5', entries: [], permissions: { canEdit: true } } : undefined });
  const proposal = await h.service.prepare(action, input);
  assert.equal(proposal.state, 'pending');
  assert.equal(h.calls.some(call => call.options && call.options.method !== 'GET'), false);
  const before = h.calls.length;
  const result = await h.service.confirm(proposal.id);
  assert.equal(result.proposal.state, 'succeeded');
  assert.equal(h.calls.length, before + 1);
  const mutation = h.calls.at(-1);
  assert.equal(mutation.url, url); assert.equal(mutation.options.method, method);
  if (mutation.options.body?.expectedRevision) assert.equal(mutation.options.body.expectedRevision, '5');
  await assert.rejects(h.service.confirm(proposal.id), /no longer/);
});
test('every exposed action has contract coverage', () => assert.deepEqual([...supportedActions].sort(), cases.map(value => value[0]).sort()));
test('model tools can only look up and propose, never execute', async () => {
  const h = harness(), proposed = [];
  const tools = h.service.tools(id => proposed.push(id));
  assert.deepEqual(tools.map(tool => tool.declaration.name), ['get_action_status', 'review_action_retry', 'lookup_action_data', 'propose_action']);
  const result = await tools[3].execute({ action: 'create_room', input: { name: 'Music' } });
  assert.equal(result.state, 'pending'); assert.equal(proposed.length, 1);
  assert.equal(h.calls.length, 0);
  const read = await tools[2].execute({ kind: 'my_profile' });
  assert.equal(read.email, undefined); assert.equal(read.secret, undefined);
});
test('cancelled, expired and account-switched actions never execute', async () => {
  for (const condition of ['cancel', 'expire', 'account', 'dispose']) {
    const h = harness(), proposal = await h.service.prepare('create_room', { name: 'Music' });
    if (condition === 'cancel') h.service.cancel(proposal.id);
    if (condition === 'expire') h.setTime(300001);
    if (condition === 'account') h.changeActor(recipient);
    if (condition === 'dispose') h.service.dispose();
    await assert.rejects(h.service.confirm(proposal.id));
    assert.equal(h.calls.length, 0);
  }
});
test('rejects mock IDs, extra fields, invalid order, duplicates and missing permissions', async () => {
  const h = harness();
  await assert.rejects(h.service.prepare('join_room', { targetId: 'kitchen-disco' }), /server/);
  await assert.rejects(h.service.prepare('create_room', { name: 'Room', hostId: recipient }), /Unsupported/);
  await assert.rejects(h.service.prepare('reorder_playlist', { targetId: target, entryIds: [song] }), /complete/);
  await assert.rejects(h.service.prepare('add_playlist_songs', { targetId: target, songIds: [song] }), /already/);
  await assert.rejects(h.service.prepare('update_music_preferences', { genres: ['Jazz', 'jazz'] }), /once/);
  const denied = harness({ resource: { id: target, name: 'Mix', revision: '5', permissions: { canManage: false } } });
  await assert.rejects(denied.service.prepare('delete_playlist', { targetId: target }), /permission/);
  assert.equal(h.calls.some(call => call.options?.method !== undefined), false);
});
test('duplicate proposals and concurrent confirmation cannot double-submit', async () => {
  let resolve;
  const h = harness({ request: async (_url, options) => options ? new Promise(done => { resolve = done; }) : 'default' });
  const proposal = await h.service.prepare('create_room', { name: 'Music' });
  assert.equal((await h.service.prepare('create_room', { name: 'Music' })).id, proposal.id);
  const first = h.service.confirm(proposal.id);
  await assert.rejects(h.service.confirm(proposal.id));
  resolve({ id: target, revision: '1' }); await first;
  assert.equal(h.calls.length, 1);
});
test('conflict, network loss, 5xx and invalid responses never become success or auto-retry', async () => {
  for (const [code, status, state] of [['REVISION_CONFLICT', 409, 'failed'], ['REQUEST_TIMEOUT', 0, 'uncertain'], ['INTERNAL_ERROR', 500, 'uncertain'], ['malformed', 200, 'uncertain']]) {
    const h = harness({ request: async (_url, options) => { if (!options) return 'default'; if (code === 'malformed') return {}; throw Object.assign(new Error(code), { code, status }); } });
    const proposal = await h.service.prepare('create_room', { name: 'Music' });
    const outcome = await h.service.confirm(proposal.id);
    assert.equal(outcome.proposal.state, state); assert.equal(h.calls.length, 1);
    await assert.rejects(h.service.confirm(proposal.id)); assert.equal(h.calls.length, 1);
  }
});
test('pending inaccessible playlist invitation is blocked without guessing a revision', async () => {
  const h = harness({ request: async url => { if (url === `/api/v1/playlists/${target}`) throw Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }); return 'default'; } });
  await assert.rejects(h.service.prepare('respond_playlist_invitation', { invitationId: invitation, response: 'accepted' }), /revision/);
  assert.equal(h.calls.some(call => call.options), false);
});

test('revising public to private retires the original pending proposal', async () => {
  const h = harness();
  const original = await h.service.prepare('create_room', { name: 'My Room', visibility: 'public' });
  const revised = await h.service.prepare('create_room', { name: 'My Room', visibility: 'private' }, original.id);
  assert.equal(h.service.get(original.id).state, 'cancelled');
  await assert.rejects(h.service.confirm(original.id));
  await h.service.confirm(revised.id);
  assert.equal(h.calls.at(-1).options.body.visibility, 'private');
});
test('uncertain proposal is not described as fresh or duplicated by propose tool', async () => {
  const h = harness({ request: async () => { throw Object.assign(new Error('Timeout'), { code: 'REQUEST_TIMEOUT' }); } });
  const original = await h.service.prepare('create_room', { name: 'My Room', visibility: 'private' });
  await h.service.confirm(original.id);
  const proposed = [], tool = h.service.tools(id => proposed.push(id)).find(tool => tool.declaration.name === 'propose_action');
  const result = await tool.execute({ action: 'create_room', input: { name: 'My Room', visibility: 'private' } });
  assert.equal(result.state, 'uncertain'); assert.ok(result.error); assert.equal(proposed.length, 0);
});
test('review retry checks health and preserves original operation identity until another Confirm', async () => {
  let attempts = 0;
  const h = harness({ request: async (url, options) => {
    if (url === '/health') return { status: 'ok', api: 'ready', database: 'ready' };
    if (options && attempts++ === 0) throw Object.assign(new Error('Timeout'), { code: 'REQUEST_TIMEOUT' });
    return 'default';
  } });
  const proposal = await h.service.prepare('create_room', { name: 'My Room', visibility: 'private' });
  await h.service.confirm(proposal.id);
  const initialOperation = h.calls[0].options.body.operationId;
  const reviewed = await h.service.reviewRetry(proposal.id);
  assert.equal(reviewed.state, 'pending'); assert.equal(attempts, 1);
  assert.equal(h.calls.at(-1).url, '/health');
  const outcome = await h.service.confirm(proposal.id);
  assert.equal(outcome.proposal.state, 'succeeded');
  assert.equal(h.calls.at(-1).options.body.operationId, initialOperation);
});
test('missing client method is a definite reload failure, not an uncertain server result', async () => {
  const h = harness({ request: async () => { throw Object.assign(new Error('Reload the app'), { code: 'CLIENT_NOT_READY', status: 0 }); } });
  const proposal = await h.service.prepare('create_room', { name: 'Room' });
  const outcome = await h.service.confirm(proposal.id);
  assert.equal(outcome.proposal.state, 'failed'); assert.match(outcome.proposal.message, /Reload/);
});
