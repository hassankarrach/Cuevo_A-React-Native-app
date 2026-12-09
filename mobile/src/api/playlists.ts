import { ApiError, type RequestOptions } from './client';

export type PlaylistRequest = (path: string, options?: Omit<RequestOptions, 'accessToken'>) => Promise<unknown>;
export type PlaylistEntry = { id: string; songId: string; position: number; addedByAccountId: string | null; createdAt: string };
export type ServerPlaylist = {
  id: string; name: string; description: string; ownerAccountId: string; collaboratorIds: string[];
  visibility: 'public' | 'private'; editPolicy: 'owner' | 'collaborators' | 'everyone';
  entries: PlaylistEntry[]; revision: string; updatedAt: string;
  permissions: { canRead: boolean; canEdit: boolean; canManage: boolean };
};
export type PlaylistInvitation = { id: string; playlistId: string; inviteeAccountId: string; inviterAccountId: string; status: 'pending' | 'accepted' | 'declined' | 'revoked'; playlistRevision: string; createdAt: string; updatedAt: string };
const invalidResponse = (message: string) => new ApiError(message, 'INVALID_RESPONSE', 200);
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidResponse('The service returned an invalid playlist response.');
  return value as Record<string, unknown>;
};
export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const identifier = (value: unknown): string => { if (!isUuid(value)) throw new Error('This item is unavailable. Refresh and try again.'); return value; };
const revision = (value: unknown): value is string => typeof value === 'string' && /^[1-9][0-9]{0,17}$/.test(value);
export function parsePlaylist(value: unknown): ServerPlaylist {
  const data = object(value), permissions = object(data.permissions);
  identifier(data.id); identifier(data.ownerAccountId);
  if (typeof data.name !== 'string' || !data.name.trim() || typeof data.description !== 'string'
    || !['public', 'private'].includes(String(data.visibility)) || !['owner', 'collaborators', 'everyone'].includes(String(data.editPolicy))
    || !revision(data.revision) || typeof data.updatedAt !== 'string' || !Array.isArray(data.collaboratorIds) || !data.collaboratorIds.every(isUuid)
    || !Array.isArray(data.entries) || permissions.canRead !== true || typeof permissions.canEdit !== 'boolean' || typeof permissions.canManage !== 'boolean') throw invalidResponse('The service returned an invalid playlist.');
  const entries = data.entries.map((value, position) => {
    const entry = object(value); identifier(entry.id); identifier(entry.songId);
    if (entry.position !== position || (entry.addedByAccountId !== null && !isUuid(entry.addedByAccountId)) || typeof entry.createdAt !== 'string') throw invalidResponse('The service returned invalid playlist entries.');
    return entry as PlaylistEntry;
  });
  if (new Set(entries.map(entry => entry.id)).size !== entries.length || new Set(entries.map(entry => entry.songId)).size !== entries.length) throw invalidResponse('The service returned duplicate playlist entries.');
  return { ...data, entries } as ServerPlaylist;
}
export function parseInvitation(value: unknown): PlaylistInvitation {
  const data = object(value);
  for (const key of ['id', 'playlistId', 'inviteeAccountId', 'inviterAccountId']) identifier(data[key]);
  if (!['pending', 'accepted', 'declined', 'revoked'].includes(String(data.status)) || !revision(data.playlistRevision) || typeof data.createdAt !== 'string' || typeof data.updatedAt !== 'string') throw invalidResponse('The service returned an invalid invitation.');
  return data as PlaylistInvitation;
}
export function mergePlaylist(current: ServerPlaylist[], incoming: ServerPlaylist): ServerPlaylist[] {
  const previous = current.find(item => item.id === incoming.id);
  if (previous && BigInt(previous.revision) > BigInt(incoming.revision)) return current;
  return previous ? current.map(item => item.id === incoming.id ? incoming : item) : [incoming, ...current];
}
export async function searchPlaylistPage(request: PlaylistRequest, query: string, cursor?: string) {
  const data = object(await request(`/api/v1/playlists?limit=20&q=${encodeURIComponent(query.trim())}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`));
  if (!Array.isArray(data.items) || (data.nextCursor !== null && (typeof data.nextCursor !== 'string' || !data.nextCursor))) throw invalidResponse('The service returned an invalid playlist page.');
  return { items: data.items.map(parsePlaylist), nextCursor: data.nextCursor as string | null };
}
export class PlaylistApi {
  constructor(private request: PlaylistRequest, private operationId: () => string) {}
  async list(query = '') {
    const all: ServerPlaylist[] = []; let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const data = object(await this.request(`/api/v1/playlists?limit=50&q=${encodeURIComponent(query.trim())}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`));
      if (!Array.isArray(data.items) || (data.nextCursor !== null && typeof data.nextCursor !== 'string')) throw invalidResponse('The service returned an invalid playlist list.');
      all.push(...data.items.map(parsePlaylist)); cursor = data.nextCursor as string | null;
      if (cursor && seen.has(cursor)) throw invalidResponse('The service returned a repeated playlist page.');
      if (cursor) seen.add(cursor);
    } while (cursor);
    return all;
  }
  async get(id: string) { const data = parsePlaylist(await this.request(`/api/v1/playlists/${identifier(id)}`)); if (data.id !== id) throw invalidResponse('The service returned the wrong playlist.'); return data; }
  async create(name: string) { return parsePlaylist(await this.request('/api/v1/playlists', { method: 'POST', body: { name: name.trim(), visibility: 'public', editPolicy: 'everyone', operationId: this.operationId() } })); }
  private async mutate(playlist: ServerPlaylist, method: RequestOptions['method'], suffix: string, fields: Record<string, unknown>, manage = false) {
    if (!(manage ? playlist.permissions.canManage : playlist.permissions.canEdit)) throw new Error('You do not have permission to change this playlist.');
    return this.request(`/api/v1/playlists/${identifier(playlist.id)}${suffix}`, { method, body: { ...fields, expectedRevision: playlist.revision, operationId: this.operationId() } });
  }
  private snapshot(playlist: ServerPlaylist, value: unknown) { const result = parsePlaylist(value); if (result.id !== playlist.id) throw invalidResponse('The service returned the wrong playlist.'); return result; }
  async update(playlist: ServerPlaylist, details: { name: string; description: string; visibility: 'public' | 'private'; editPolicy: ServerPlaylist['editPolicy'] }) { return this.snapshot(playlist, await this.mutate(playlist, 'PATCH', '', details, true)); }
  async add(playlist: ServerPlaylist, songId: string) { return this.snapshot(playlist, await this.mutate(playlist, 'POST', '/entries', { songIds: [identifier(songId)] })); }
  async replayAdd(playlist: ServerPlaylist, songId: string, expectedRevision: string, operationId: string) {
    return this.snapshot(playlist, await this.request(`/api/v1/playlists/${identifier(playlist.id)}/entries`, {
      method: 'POST', body: { songIds: [identifier(songId)], expectedRevision, operationId: identifier(operationId) },
    }));
  }
  async replayRemove(playlist: ServerPlaylist, entryId: string, expectedRevision: string, operationId: string) {
    return this.snapshot(playlist, await this.request(`/api/v1/playlists/${identifier(playlist.id)}/entries/${identifier(entryId)}`, {
      method: 'DELETE', body: { expectedRevision, operationId: identifier(operationId) },
    }));
  }
  async remove(playlist: ServerPlaylist, songId: string) {
    const entry = playlist.entries.find(item => item.songId === songId); if (!entry) throw new Error('This song is no longer in the playlist.');
    return this.snapshot(playlist, await this.mutate(playlist, 'DELETE', `/entries/${identifier(entry.id)}`, {}));
  }
  async move(playlist: ServerPlaylist, songId: string, direction: -1 | 1) {
    const entryIds = playlist.entries.map(item => item.id), index = playlist.entries.findIndex(item => item.songId === songId), target = index + direction;
    if (index < 0 || target < 0 || target >= entryIds.length) throw new Error('This song cannot move in that direction.');
    [entryIds[index], entryIds[target]] = [entryIds[target], entryIds[index]];
    return this.snapshot(playlist, await this.mutate(playlist, 'PUT', '/entries/order', { entryIds }));
  }
  async delete(playlist: ServerPlaylist) {
    const result = object(await this.mutate(playlist, 'DELETE', '', {}, true));
    if (result.deleted !== true || !revision(result.revision)) throw invalidResponse('Deletion could not be confirmed. Refresh before trying again.');
  }
  async invitations() { const data = object(await this.request('/api/v1/playlists/invitations')); if (!Array.isArray(data.items)) throw invalidResponse('The invitation list is unavailable.'); return data.items.map(parseInvitation); }
  async outgoing(playlistId: string) { const data = object(await this.request(`/api/v1/playlists/${identifier(playlistId)}/invitations`)); if (!Array.isArray(data.items)) throw invalidResponse('The outgoing invitation list is unavailable.'); return data.items.map(value => { const invitation = parseInvitation(value); if (invitation.playlistId !== playlistId || invitation.status !== 'pending') throw invalidResponse('The service returned the wrong invitation.'); return invitation; }); }
  private invitationResult(value: unknown, playlistId: string, invitationId?: string, recipientId?: string) {
    const result = parseInvitation(value);
    if (result.playlistId !== playlistId || (invitationId && result.id !== invitationId) || (recipientId && result.inviteeAccountId !== recipientId)) throw invalidResponse('The service returned the wrong invitation.');
    return result;
  }
  async invite(playlist: ServerPlaylist, recipientId: string) { return this.invitationResult(await this.mutate(playlist, 'POST', '/invitations', { inviteeAccountId: identifier(recipientId) }, true), playlist.id, undefined, recipientId); }
  async revoke(playlist: ServerPlaylist, invitationId: string) { return this.invitationResult(await this.mutate(playlist, 'DELETE', `/invitations/${identifier(invitationId)}`, {}, true), playlist.id, invitationId); }
  async respond(invitation: PlaylistInvitation, response: 'accepted' | 'declined') {
    const fresh = (await this.invitations()).find(item => item.id === invitation.id);
    if (!fresh || fresh.status !== 'pending') throw new Error('This invitation is no longer pending.');
    return this.invitationResult(await this.request(`/api/v1/playlists/invitations/${identifier(fresh.id)}/respond`, { method: 'POST', body: { response, expectedRevision: fresh.playlistRevision, operationId: this.operationId() } }), fresh.playlistId, fresh.id, fresh.inviteeAccountId);
  }
}
