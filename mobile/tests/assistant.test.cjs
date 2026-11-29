/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(name) {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/assistant', name + '.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
}
const { runTurn } = load('assistant');
const { createRoomSearch } = load('roomTool');
const rooms = [{ id: 'a', name: 'Night Jazz', genres: ['Jazz'], listeners: 3, track: 'Blue', artist: 'Artist' }];
test('tool round trip preserves signatures, call IDs and follow-up context', async () => {
  const tool = createRoomSearch(() => rooms);
  let round = 0;
  const first = await runTurn([], 'Find jazz', [tool], async request => {
    if (round++ === 0) return { role: 'model', parts: [{ thoughtSignature: 'keep', functionCall: { name: 'search_rooms', args: { genre: 'jazz' }, id: 'c1' } }] };
    assert.equal(request.contents[1].parts[0].thoughtSignature, 'keep');
    assert.equal(request.contents[2].parts[0].functionResponse.id, 'c1');
    assert.equal(request.contents[2].parts[0].functionResponse.response.rooms[0].id, 'a');
    return { role: 'model', parts: [{ text: 'Night Jazz.' }] };
  });
  const before = JSON.stringify(first.history);
  await runTurn(first.history, 'How many listeners?', [tool], async request => {
    assert.equal(request.contents[2].parts[0].functionResponse.response.rooms[0].listeners, 3);
    return { role: 'model', parts: [{ text: '3 listeners.' }] };
  });
  assert.equal(JSON.stringify(first.history), before);
});
test('unsupported location cannot silently match rooms', async () => {
  assert.ok((await createRoomSearch(() => rooms).execute({ radius_km: 10 })).error);
});
test('unknown tools fail and repeated tool calls are bounded', async () => {
  let rounds = 0;
  await assert.rejects(runTurn([], 'Search', [], async request => {
    if (rounds++) assert.ok(request.contents.at(-1).parts[0].functionResponse.response.error);
    return { role: 'model', parts: [{ functionCall: { name: 'delete_everything', args: {} } }] };
  }), /search limit/);
  assert.equal(rounds, 5);
});
test('cancellation stops execution after model response', async () => {
  const controller = new AbortController();
  let executed = false;
  const tool = { declaration: { name: 'search', description: '', parameters: {} }, execute: async () => { executed = true; return {}; } };
  await assert.rejects(runTurn([], 'Search', [tool], async () => {
    controller.abort();
    return { role: 'model', parts: [{ functionCall: { name: 'search', args: {} } }] };
  }, controller.signal));
  assert.equal(executed, false);
});



test('playlist search filters text/genre, sorts tracks and returns only display fields', async () => {
  const { createPlaylistSearch } = load('playlistTool');
  const tool = createPlaylistSearch(() => [
    { id: 'small', name: 'Night Drive', description: 'Warm vocals', genres: ['Soul'], tracks: 2, privateSecret: 'omit' },
    { id: 'big', name: 'Night Walk', description: 'Warm mix', genres: ['Soul'], tracks: 10 },
    { id: 'pop', name: 'Night Pop', description: '', genres: ['Pop'], tracks: 20 },
  ]);
  const result = await tool.execute({ query: 'night', genre: 'soul', sort: 'tracks_desc' });
  assert.deepEqual(result.playlists.map(playlist => playlist.id), ['big', 'small']);
  assert.equal(result.total, 2);
  assert.equal(result.playlists[1].privateSecret, undefined);
  assert.deepEqual((await tool.execute({ query: 'missing' })).playlists, []);
  assert.ok((await tool.execute({ radius_km: 5 })).error);
  assert.ok((await tool.execute({ query: 1 })).error);
  assert.ok((await tool.execute({ sort: 'popular' })).error);
});

const { createLibraryTools, createShowCards, cardsFromResults, emptyCards } = load('resourceTools');
const catalog = [
  { id: 'song-a', title: 'Café', artist: 'Artist A', album: 'Evening', genres: ['Soul'], cover: 'never send' },
  { id: 'song-b', title: 'Sunrise', artist: 'Artist B', album: 'Morning', genres: ['Pop'] },
];
const library = createLibraryTools(() => catalog, () => [{ id: 'adam', displayName: 'Adam', username: 'adamgrooves', secret: 'omit' }], () => [{ id: 'mix', name: 'Night Mix', description: 'Warm vocals.', songIds: ['song-a', 'song-b', 'missing'] }]);
const available = { roomIds: ['a'], playlistIds: ['mix', 'other'], songIds: ['song-a', 'song-b'], profileIds: ['adam'] };

test('lookups do not implicitly create cards', () => {
  assert.deepEqual(cardsFromResults([
    { name: 'search_playlists', data: { playlists: [{ id: 'mix' }] } },
    { name: 'get_playlist_details', data: { id: 'mix', songs: catalog } },
  ]), emptyCards());
});
test('explicit cards select one, suppress repeats and reject unavailable IDs', async () => {
  const shown = { ...emptyCards(), playlistIds: ['mix'] };
  const tool = createShowCards(() => available, shown);
  assert.deepEqual((await tool.execute({ reason: 'discovery', playlistIds: ['mix'] })).cards, emptyCards());
  const selected = await tool.execute({ reason: 'selection', playlistIds: ['mix', 'mix'] });
  assert.deepEqual(selected.cards.playlistIds, ['mix']);
  assert.deepEqual(cardsFromResults([{ name: 'show_cards', data: selected }]).playlistIds, ['mix']);
  assert.ok((await tool.execute({ reason: 'discovery', playlistIds: ['private-unavailable'] })).error);
  assert.ok((await tool.execute({ reason: 'discovery', profileIds: [123] })).error);
  assert.ok((await tool.execute({ playlistIds: ['mix'] })).error);
});
test('playlist details return real song metadata with pagination and missing counts', async () => {
  const tool = library.find(tool => tool.declaration.name === 'get_playlist_details');
  const first = await tool.execute({ playlistId: 'mix', limit: 1 });
  assert.equal(first.totalTracks, 3);
  assert.equal(first.description, 'Warm vocals.');
  assert.equal(first.songs[0].title, 'Café');
  assert.equal(first.songs[0].cover, undefined);
  assert.equal(first.nextOffset, 1);
  const rest = await tool.execute({ playlistId: 'mix', offset: 1, limit: 2 });
  assert.equal(rest.songs[0].artist, 'Artist B');
  assert.equal(rest.unavailableTracks, 1);
  assert.equal(rest.nextOffset, null);
  assert.ok((await tool.execute({ playlistId: 'inaccessible' })).error);
  assert.ok((await tool.execute({ playlistId: 'mix', limit: 100 })).error);
  assert.ok((await tool.execute({ playlistId: 'mix', offset: -1 })).error);
});
test('song and profile searches match search-box terms and omit unrelated fields', async () => {
  const songs = library.find(tool => tool.declaration.name === 'search_songs');
  const profiles = library.find(tool => tool.declaration.name === 'search_profiles');
  const result = await songs.execute({ query: 'cafe artist', limit: 1 });
  assert.equal(result.items[0].id, 'song-a');
  assert.equal(result.items[0].cover, undefined);
  assert.equal((await profiles.execute({ query: 'adamgrooves' })).items[0].secret, undefined);
  assert.equal((await profiles.execute({ query: 'missing' })).total, 0);
  assert.ok((await songs.execute({ limit: 0 })).error);
});
test('selected playlist then song-list follow-up returns text without repeated cards', async () => {
  const show = createShowCards(() => available, emptyCards());
  let step = 0;
  const first = await runTurn([], 'Pick only one', [show], async () => step++ === 0
    ? { role: 'model', parts: [{ functionCall: { name: 'show_cards', args: { reason: 'selection', playlistIds: ['mix'] } } }] }
    : { role: 'model', parts: [{ text: 'Try Night Mix.' }] });
  assert.deepEqual(cardsFromResults(first.results).playlistIds, ['mix']);
  step = 0;
  const next = await runTurn(first.history, 'Which songs does it have?', library, async request => {
    if (step++ === 0) return { role: 'model', parts: [{ functionCall: { name: 'get_playlist_details', args: { playlistId: 'mix' } } }] };
    assert.equal(request.contents.at(-1).parts[0].functionResponse.response.songs[0].title, 'Café');
    return { role: 'model', parts: [{ text: 'Café — Artist A; Sunrise — Artist B.' }] };
  });
  assert.deepEqual(cardsFromResults(next.results), emptyCards());
});
