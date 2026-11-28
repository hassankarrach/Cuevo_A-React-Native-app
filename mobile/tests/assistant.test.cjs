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
