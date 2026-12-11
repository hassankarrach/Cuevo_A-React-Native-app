/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const mod = { exports: {} };
const source = fs.readFileSync(path.join(__dirname, '../src/api/notifications.ts'), 'utf8');
new Function('module', 'exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, name => name.includes('client') ? { ApiError: class ApiError extends Error {} } : { isAccountId: value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) });
const { parseNotification, notificationSummary } = mod.exports;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = { id: id(1), kind: 'friend_request', actor: { accountId: id(2), displayName: 'Alex', username: 'alex' }, destination: { type: 'profile', id: id(2) }, createdAt: '2026-12-08T12:00:00Z', readAt: null };

test('accepts current friend request projection and invitation details', () => {
  const friend = { ...base, action: { type: 'friend_request', id: id(3), status: 'pending' }, details: { friendRequestId: id(3), friendRequestStatus: 'pending' } };
  assert.equal(parseNotification(friend).details.friendRequestId, id(3));
  const invitation = { ...base, kind: 'room_invitation', action: { type: 'room_invitation', id: id(4), status: 'revoked' }, details: { invitationId: id(4), invitationStatus: 'revoked' } };
  assert.equal(parseNotification(invitation).action.status, 'revoked');
});

test('rejects malformed current-state IDs', () => {
  assert.throws(() => parseNotification({ ...base, action: { type: 'friend_request', id: 'bad', status: 'pending' }, details: null }));
  assert.throws(() => parseNotification({ ...base, action: null, details: { friendRequestId: 'bad' } }));
});

test('declined request keeps its own status when another request is pending', () => {
  const oldRequest = parseNotification({ ...base, action: { type: 'friend_request', id: id(3), status: 'declined' }, details: { friendRequestId: id(3), friendRequestStatus: 'declined' } });
  const newRequest = parseNotification({ ...base, id: id(5), action: { type: 'friend_request', id: id(4), status: 'pending' }, details: { friendRequestId: id(4), friendRequestStatus: 'pending' } });
  assert.match(notificationSummary(oldRequest), /declined/);
  assert.notEqual(oldRequest.action.id, newRequest.action.id);
});

test('playlist invitation response names the outcome', () => {
  for (const status of ['accepted', 'declined']) {
    const response = parseNotification({ ...base, kind: 'playlist_updated', destination: { type: 'playlist', id: id(6) }, action: { type: 'playlist_invitation', id: id(7), status }, details: { invitationId: id(7), invitationStatus: status } });
    assert.equal(notificationSummary(response), `Alex ${status} your playlist invitation`);
  }
});
