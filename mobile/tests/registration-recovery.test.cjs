/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const mod = new Module(file);
  mod.require = id => dependencies[id] ?? require(id);
  mod._compile(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, file);
  return mod.exports;
}
const client = load('api/client.ts');
const challenge = { email: 'alex@example.com', maskedEmail: 'a***@example.com', challengeId: 'challenge-1',
  expiresAt: '2026-01-01T00:00:00Z', resendAvailableAt: '2025-12-31T00:00:00Z' };

function diskStore() {
  let disk = null;
  const storage = load('storage/pendingRegistration.ts', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-secure-store': {
      getItemAsync: async () => disk,
      setItemAsync: async (key, value) => { disk = value; },
      deleteItemAsync: async () => { disk = null; },
    },
  });
  return { storage, read: () => disk };
}

test('pending verification survives reopening, retains expired challenges for resend, and excludes credentials', async () => {
  const { storage, read } = diskStore();
  await storage.savePendingRegistration({ ...challenge, password: 'never-save', code: '123456' });
  assert.deepEqual(await storage.loadPendingRegistration(), challenge);
  assert.equal(read().includes('never-save'), false);
  assert.equal(read().includes('123456'), false);
  assert.equal(storage.parsePendingRegistration(read(), 'another-api'), null);
  assert.equal(storage.parsePendingRegistration('{bad', ''), null);
});

test('resend updates are ordered before verification clears pending storage', async () => {
  const { storage, read } = diskStore();
  const first = storage.savePendingRegistration(challenge);
  const resend = storage.savePendingRegistration({ ...challenge, challengeId: 'challenge-2' });
  const verified = storage.savePendingRegistration(null);
  await Promise.all([first, resend, verified]);
  assert.equal(read(), null);
  assert.equal(await storage.loadPendingRegistration(), null);
});

test('login recovery requests a fresh challenge using email only, and preserves server cooldown', async () => {
  const requests = [];
  const registration = load('api/registration.ts', { './client': { ...client, apiRequest: async (url, options) => {
    requests.push({ url, options });
    return { accepted: true, challengeId: 'new-challenge', expiresAt: challenge.expiresAt, resendAvailableAt: challenge.resendAvailableAt };
  } } });
  const result = await registration.resumeRegistration(' ALEX@example.com ');
  assert.deepEqual(requests, [{ url: '/api/v1/auth/email/resend', options: { method: 'POST', body: { email: challenge.email } } }]);
  assert.equal(result.challengeId, 'new-challenge');
  assert.equal(result.email, challenge.email);
  assert.equal(result.resendAvailableAt, challenge.resendAvailableAt);
  const limited = new client.ApiError('Wait', 'RATE_LIMITED', 429, undefined, 30);
  const denied = load('api/registration.ts', { './client': { ...client, apiRequest: async () => { throw limited; } } });
  await assert.rejects(denied.resumeRegistration(challenge.email), error => error === limited);
});

test('resend rejects malformed responses and keeps the original masked email', async () => {
  const good = load('api/registration.ts', { './client': { ...client, apiRequest: async () => ({ accepted: true,
    challengeId: 'replacement', expiresAt: challenge.expiresAt, resendAvailableAt: challenge.resendAvailableAt }) } });
  assert.equal((await good.resendRegistration(challenge)).maskedEmail, challenge.maskedEmail);
  const bad = load('api/registration.ts', { './client': { ...client, apiRequest: async () => ({ accepted: true }) } });
  await assert.rejects(bad.resumeRegistration(challenge.email), error => error.code === 'INVALID_RESPONSE');
});

test('room vote buttons pass through neutral before changing direction', () => {
  const jsx = (type, props) => ({ type, props });
  const { default: QueueVote } = load('screens/rooms/components/QueueVote.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: x => x } },
    '@expo/vector-icons/Ionicons': () => null,
    '../../../theme/useThemedStyles': { useThemedStyles: x => x },
    '../../../theme/useAppColors': { useAppColors: () => ({}) },
    '../../../theme/colors': { colors: {} }, '../../../theme/fonts': { fonts: {} },
  });
  let vote = 0;
  function press(direction) {
    const tree = QueueVote({ score: 0, song: 'Song', vote, onVote: next => { vote = next; } });
    tree.props.children[direction === 'up' ? 0 : 2].props.onPress();
    return vote;
  }
  assert.equal(press('up'), 1);
  assert.equal(press('down'), 0);
  assert.equal(press('down'), -1);
  assert.equal(press('up'), 0);
  assert.equal(press('up'), 1);
  assert.equal(press('up'), 0);
});
