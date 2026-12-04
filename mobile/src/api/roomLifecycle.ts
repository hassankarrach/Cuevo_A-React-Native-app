import { ApiError, type RequestOptions } from './client';
import { isServerRoomId, parseServerRoom, type ServerRoom } from './serverRooms';

export type RoomRequest = (path: string, options?: Omit<RequestOptions, 'accessToken'>) => Promise<unknown>;
export type RoomParticipant = { accountId: string; role: 'host' | 'member'; joinedAt: string };
export type RoomDetail = ServerRoom & { participants: RoomParticipant[] };
export type RoomInvitation = { id: string; roomId: string; inviteeAccountId: string; inviterAccountId: string; status: 'pending' | 'accepted' | 'declined' | 'revoked'; createdAt: string; updatedAt: string };
export type RoomDetails = { name: string; description: string; visibility: 'public' | 'private' };
export type RoomJoinCode = { roomId: string; code: string; expiresAt: string };
const invalid = () => new ApiError('The service returned an invalid room response. Refresh and review before trying again.', 'INVALID_RESPONSE', 200);
const object = (value: unknown): Record<string, unknown> => { if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(); return value as Record<string, unknown>; };
const id = (value: unknown): string => { if (typeof value !== 'string' || !isServerRoomId(value)) throw invalid(); return value; };
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
function snapshot(value: unknown, expectedId?: string) {
  let room: ServerRoom;
  try { room = parseServerRoom(value); } catch { throw invalid(); }
  if (expectedId && room.id !== expectedId) throw invalid();
  return room;
}
export function parseRoomDetail(value: unknown, expectedId?: string): RoomDetail {
  const room = snapshot(value, expectedId), data = object(value);
  if (!Array.isArray(data.participants)) throw invalid();
  const participants = data.participants.map(value => {
    const person = object(value); id(person.accountId);
    if (!['host', 'member'].includes(String(person.role)) || !date(person.joinedAt)) throw invalid();
    return person as RoomParticipant;
  });
  if (new Set(participants.map(person => person.accountId)).size !== participants.length || participants.length !== room.participantsCount) throw invalid();
  return { ...room, participants };
}
export function parseRoomInvitation(value: unknown): RoomInvitation {
  const item = object(value);
  for (const key of ['id', 'roomId', 'inviteeAccountId', 'inviterAccountId']) id(item[key]);
  if (!['pending', 'accepted', 'declined', 'revoked'].includes(String(item.status)) || !date(item.createdAt) || !date(item.updatedAt)) throw invalid();
  return item as RoomInvitation;
}
export const isDiscoveryId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export type NearbyRoom = { id: string; name: string; visibility: 'public' | 'private' };

export async function lookupNearbyRoom(request: RoomRequest, identifier: string): Promise<NearbyRoom> {
  if (!isDiscoveryId(identifier)) throw invalid();
  const result = object(await request(`/api/v1/rooms/discovery/${identifier}`));
  if (typeof result.name !== 'string' || result.status !== 'active'
    || (result.visibility !== 'public' && result.visibility !== 'private')) throw invalid();
  return { id: id(result.roomId), name: result.name, visibility: result.visibility };
}

export class RoomApi {
  constructor(private request: RoomRequest, private operationId: () => string) {}
  async list(query = '') {
    const rooms: ServerRoom[] = [], seen = new Set<string>(); let cursor: string | null = null;
    do {
      const data = object(await this.request(`/api/v1/rooms?limit=50&q=${encodeURIComponent(query.trim())}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`));
      if (!Array.isArray(data.items) || (data.nextCursor !== null && typeof data.nextCursor !== 'string')) throw invalid();
      for (const item of data.items) { const room = snapshot(item); if (!rooms.some(current => current.id === room.id)) rooms.push(room); }
      cursor = data.nextCursor as string | null;
      if (cursor && seen.has(cursor)) throw invalid();
      if (cursor) seen.add(cursor);
    } while (cursor);
    return rooms;
  }
  async get(roomId: string) { return parseRoomDetail(await this.request(`/api/v1/rooms/${id(roomId)}`), roomId); }
  async create(name: string, visibility: 'public' | 'private') {
    return parseRoomDetail(await this.request('/api/v1/rooms', { method: 'POST', body: { name: name.trim(), visibility, voteEligibility: 'everyone', operationId: this.operationId() } }));
  }
  private permit(room: ServerRoom, permission: keyof ServerRoom['permissions']) {
    if (room.status !== 'active' || !room.permissions[permission]) throw new Error('You do not have permission to make this room change.');
  }
  private async mutate(room: ServerRoom, suffix: string, permission: keyof ServerRoom['permissions'], fields: Record<string, unknown> = {}, method: 'POST' | 'PATCH' = 'POST') {
    this.permit(room, permission);
    return snapshot(await this.request(`/api/v1/rooms/${id(room.id)}${suffix}`, { method, body: { ...fields, expectedRevision: room.revision, operationId: this.operationId() } }), room.id);
  }
  update(room: ServerRoom, details: RoomDetails) { return this.mutate(room, '', 'canManage', { name: details.name.trim(), description: details.description.trim(), visibility: details.visibility }, 'PATCH'); }
  join(room: ServerRoom) { return this.mutate(room, '/join', 'canJoin'); }
  leave(room: ServerRoom) { return this.mutate(room, '/leave', 'canLeave'); }
  end(room: ServerRoom) { return this.mutate(room, '/end', 'canManage'); }
  async redeem(code: string) {
    const normalized = code.trim().toUpperCase();
    if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(normalized)) throw new Error('Enter a valid six-character room code.');
    const data = object(await this.request('/api/v1/rooms/join-by-code', { method: 'POST', body: { code: normalized } }));
    if (data.joined !== true) throw invalid();
    return snapshot(data.room);
  }
  async invitations() { const data = object(await this.request('/api/v1/rooms/invitations')); if (!Array.isArray(data.items)) throw invalid(); return data.items.map(parseRoomInvitation); }
  private invitation(value: unknown, roomId: string, status: RoomInvitation['status'], invitationId?: string, recipientId?: string) {
    const result = parseRoomInvitation(value);
    if (result.roomId !== roomId || result.status !== status || (invitationId && result.id !== invitationId) || (recipientId && result.inviteeAccountId !== recipientId)) throw invalid();
    return result;
  }
  async invite(room: ServerRoom, recipientId: string) {
    this.permit(room, 'canInvite');
    return this.invitation(await this.request(`/api/v1/rooms/${id(room.id)}/invitations`, { method: 'POST', body: { inviteeAccountId: id(recipientId), expectedRevision: room.revision, operationId: this.operationId() } }), room.id, 'pending', undefined, recipientId);
  }
  async revoke(room: ServerRoom, invitationId: string) {
    this.permit(room, 'canInvite');
    return this.invitation(await this.request(`/api/v1/rooms/${id(room.id)}/invitations/${id(invitationId)}`, { method: 'DELETE' }), room.id, 'revoked', invitationId);
  }
  async respond(invitation: RoomInvitation, response: 'accepted' | 'declined') {
    // Room responses are recipient-scoped and do not require reading a private room first.
    return this.invitation(await this.request(`/api/v1/rooms/invitations/${id(invitation.id)}/respond`, { method: 'POST', body: { response } }), invitation.roomId, response, invitation.id, invitation.inviteeAccountId);
  }
  async enableDiscovery(room: ServerRoom) {
    this.permit(room, 'canManage');
    const path = `/api/v1/rooms/${id(room.id)}/discovery`;
    const result = object(await this.request(path, { method: 'POST' }));
    const identifier = id(result.identifier);
    if (result.roomId !== room.id || !isDiscoveryId(identifier)) throw invalid();
    return identifier;
  }
  async disableDiscovery(room: ServerRoom) {
    this.permit(room, 'canManage');
    await this.request(`/api/v1/rooms/${id(room.id)}/discovery`, { method: 'DELETE' });
  }
  async rotateCode(room: ServerRoom): Promise<RoomJoinCode> {
    this.permit(room, 'canManage');
    const data = object(await this.request(`/api/v1/rooms/${id(room.id)}/join-code`, { method: 'POST' }));
    if (data.roomId !== room.id || typeof data.code !== 'string' || !/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(data.code) || !date(data.expiresAt)) throw invalid();
    return data as RoomJoinCode;
  }
  async revokeCode(room: ServerRoom) { this.permit(room, 'canManage'); await this.request(`/api/v1/rooms/${id(room.id)}/join-code`, { method: 'DELETE' }); }
}
