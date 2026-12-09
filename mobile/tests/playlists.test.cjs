/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const mod = { exports: {} };
const { ApiError } = (() => {
  const module = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/api/client.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(module, module.exports);
  return module.exports;
})();
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/api/playlists.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, () => ({ ApiError }));
const { PlaylistApi, parsePlaylist, mergePlaylist } = mod.exports;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entries = [1, 2, 3].map((n, position) => ({ id: id(n + 10), songId: id(n + 20), position, addedByAccountId: id(2), createdAt: '2026-11-29T12:00:00Z' }));
const playlist = { id: id(1), name: 'Shared mix', description: '', ownerAccountId: id(2), collaboratorIds: [], visibility: 'public', editPolicy: 'everyone', entries, revision: '7', updatedAt: '2026-11-29T12:00:00Z', permissions: { canRead: true, canEdit: true, canManage: true } };
const invitation = { id: id(40), playlistId: id(1), inviteeAccountId: id(3), inviterAccountId: id(2), status: 'pending', playlistRevision: '7', createdAt: '2026-11-29T12:00:00Z', updatedAt: '2026-11-29T12:00:00Z' };
function fixture(result = playlist) {
  const calls = [];
  const api = new PlaylistApi(async (path, options) => { calls.push({ path, options }); if (result instanceof Error) throw result; return result; }, () => id(99));
  return { api, calls };
}
test('rejects unauthorized/malformed snapshots and duplicate stable entries', () => {
  for (const invalid of [{ ...playlist, id: 'demo' }, { ...playlist, permissions: { ...playlist.permissions, canRead: false } }, { ...playlist, revision: '0' }, { ...playlist, entries: [entries[0], entries[0]] }]) assert.throws(() => parsePlaylist(invalid));
  assert.equal(parsePlaylist(playlist).entries[0].id, id(11));
});
test('older revisions cannot replace newer snapshots', () => {
  const current = [{ ...playlist, revision: '9007199254740994' }];
  assert.equal(mergePlaylist(current, { ...playlist, revision: '9007199254740993' }), current);
});
test('discovery paginates and URL-encodes the same normalized query', async () => {
  const calls = [];
  const api = new PlaylistApi(async path => { calls.push(path); return { items: [playlist], nextCursor: calls.length === 1 ? 'next/+' : null }; }, () => id(99));
  await api.list(' chill & jazz ');
  assert.equal(calls.length, 2);
  assert.match(calls[1], /q=chill%20%26%20jazz&cursor=next%2F%2B$/);
});
test('create uses public/everyone defaults and operation identity', async () => {
  const { api, calls } = fixture();
  await api.create(' Shared mix ');
  assert.deepEqual(calls[0], { path: '/api/v1/playlists', options: { method: 'POST', body: { name: 'Shared mix', visibility: 'public', editPolicy: 'everyone', operationId: id(99) } } });
});
test('updates preserve reviewed revision and server-supported private/everyone policy', async () => {
  const { api, calls } = fixture();
  await api.update(playlist, { name: 'New', description: '', visibility: 'private', editPolicy: 'everyone' });
  assert.equal(calls[0].options.body.expectedRevision, '7');
  assert.equal(calls[0].options.body.editPolicy, 'everyone');
  assert.equal(calls[0].options.body.operationId, id(99));
});
test('removal sends entry ID rather than catalog song ID', async () => {
  const { api, calls } = fixture(); await api.remove(playlist, entries[1].songId);
  assert.equal(calls[0].path, `/api/v1/playlists/${playlist.id}/entries/${entries[1].id}`);
  assert.deepEqual(calls[0].options.body, { expectedRevision: '7', operationId: id(99) });
});
test('offline replay preserves the stored operation ID and expected revision', async () => {
  const { api, calls } = fixture();
  await api.replayAdd(playlist, id(51), '7', id(90));
  await api.replayRemove(playlist, entries[0].id, '7', id(91));
  assert.deepEqual(calls[0].options.body, { songIds: [id(51)], expectedRevision: '7', operationId: id(90) });
  assert.deepEqual(calls[1].options.body, { expectedRevision: '7', operationId: id(91) });
  assert.equal(calls[1].path, `/api/v1/playlists/${playlist.id}/entries/${entries[0].id}`);
});
test('reorder sends all stable entry IDs exactly once', async () => {
  const { api, calls } = fixture(); await api.move(playlist, entries[1].songId, -1);
  assert.deepEqual(calls[0].options.body.entryIds, [entries[1].id, entries[0].id, entries[2].id]);
  assert.equal(calls[0].options.method, 'PUT');
});
test('add requires catalog UUID and enforces permission before any write', async () => {
  const { api, calls } = fixture();
  await assert.rejects(api.add(playlist, 'demo-song'));
  await assert.rejects(api.add({ ...playlist, permissions: { ...playlist.permissions, canEdit: false } }, id(20)));
  assert.equal(calls.length, 0);
  await api.add(playlist, id(20)); assert.deepEqual(calls[0].options.body.songIds, [id(20)]);
});
test('revision conflicts and lost responses propagate without repeating mutations', async () => {
  for (const error of [new ApiError('Conflict', 'REVISION_CONFLICT', 409), new ApiError('Lost', 'NETWORK_ERROR', 0)]) {
    const { api, calls } = fixture(error);
    await assert.rejects(api.remove(playlist, entries[0].songId), error);
    assert.equal(calls.length, 1);
  }
});
test('delete requires a deletion receipt, not arbitrary successful JSON', async () => {
  const good = fixture({ deleted: true, revision: '8' }); await good.api.delete(playlist);
  const bad = fixture({}); await assert.rejects(bad.api.delete(playlist));
});
test('invitation send/revoke use owner permission and exact operation payloads', async () => {
  const { api, calls } = fixture(invitation);
  await api.invite(playlist, id(3)); await api.revoke(playlist, invitation.id);
  assert.equal(calls[0].options.body.inviteeAccountId, id(3));
  assert.equal(calls[1].options.method, 'DELETE');
  assert.equal(calls[1].options.body.expectedRevision, '7');
  await assert.rejects(api.invite({ ...playlist, permissions: { ...playlist.permissions, canManage: false } }, id(3)));
  assert.equal(calls.length, 2);
});
test('revoked private invitations never submit a response', async () => {
  const calls = [];
  const api = new PlaylistApi(async path => { calls.push(path); return { items: [], nextCursor: null }; }, () => id(99));
  await assert.rejects(api.respond(invitation, 'accepted'), /no longer pending/);
  assert.deepEqual(calls, ['/api/v1/playlists/invitations']);
});
test('private invitation response uses the fresh inbox revision', async () => {
  const calls = [];
  const api = new PlaylistApi(async (path, options) => { calls.push({ path, options }); return options ? { ...invitation, status: 'accepted', playlistRevision: '9' } : { items: [{ ...invitation, playlistRevision: '8' }] }; }, () => id(99));
  await api.respond(invitation, 'accepted');
  assert.deepEqual(calls[1].options.body, { response: 'accepted', expectedRevision: '8', operationId: id(99) });
});
test('detail reads reject a snapshot for a different resource', async () => {
  const { api } = fixture({ ...playlist, id: id(4) }); await assert.rejects(api.get(playlist.id));
});

test('server song identity stays authoritative; only exact provider identity reuses artwork', () => {
  const local = { id: 'local-song', title: 'Local', cover: 123, coverFile: 'cover.jpg', artworkUrl: 'art', source: { provider: 'Apple', trackId: '42' } };
  const catalogModule = { exports: {} };
  new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/api/playlistSongs.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(catalogModule, catalogModule.exports, name => name.includes('playlists') ? mod.exports : name.includes('data/songs') ? { songs: [local], registerPlaylistSong: () => undefined } : 456);
  const input = { id: id(50), title: 'Server title', artist: 'Server artist', album: null, durationMs: 65000, genres: ['Pop'], releaseDate: null, sources: [{ providerName: 'Apple', providerTrackId: '42', referenceUrl: 'https://music.apple.com/example' }] };
  const exact = catalogModule.exports.parsePlaylistSong(input);
  assert.equal(exact.id, id(50)); assert.equal(exact.title, 'Server title'); assert.equal(exact.cover, 123); assert.equal(exact.duration, '1:05');
  const unknown = catalogModule.exports.parsePlaylistSong({ ...input, title: 'Local', sources: [{ providerName: 'Apple', providerTrackId: 'different' }] });
  assert.equal(unknown.id, id(50)); assert.equal(unknown.cover, 456);
  assert.throws(() => catalogModule.exports.parsePlaylistSong({ ...input, id: 'local-song' }));
});

test('invalid successful mutation snapshots are marked uncertain for reconciliation', async () => {
  const { api, calls } = fixture({ ...playlist, entries: [{ ...entries[0], position: 9 }] });
  await assert.rejects(api.add(playlist, id(24)), error => error instanceof ApiError && error.code === 'INVALID_RESPONSE');
  assert.equal(calls.length, 1);
});

test('invitation mutations reject receipts for another playlist, invitation or recipient', async () => {
  for (const result of [{ ...invitation, playlistId: id(50) }, { ...invitation, inviteeAccountId: id(51) }]) {
    const { api } = fixture(result);
    await assert.rejects(api.invite(playlist, id(3)), error => error.code === 'INVALID_RESPONSE');
  }
  const { api } = fixture({ ...invitation, id: id(52) });
  await assert.rejects(api.revoke(playlist, invitation.id), error => error.code === 'INVALID_RESPONSE');
});
