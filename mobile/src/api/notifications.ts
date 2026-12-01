import { ApiError } from './client';
import type { ProfileRequest } from './profile';
import { isAccountId } from './profileSocial';
export type AppNotification = {
  id: string; kind: string; actor: { accountId: string; displayName: string | null; username: string | null } | null;
  destination: { type: 'profile' | 'playlist' | 'room'; id: string } | null;
  createdAt: string; readAt: string | null;
};
const invalid = () => new ApiError('The service returned invalid notifications. Please reload.', 'INVALID_RESPONSE', 200);
const object = (value: unknown): Record<string, unknown> => { if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(); return value as Record<string, unknown>; };
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
export function parseNotification(value: unknown): AppNotification {
  const data = object(value);
  if (!isAccountId(data.id) || typeof data.kind !== 'string' || !/^[a-z][a-z0-9_]*$/.test(data.kind) || !date(data.createdAt) || (data.readAt !== null && !date(data.readAt))) throw invalid();
  if (data.actor !== null) { const actor = object(data.actor); if (!isAccountId(actor.accountId) || ![actor.displayName, actor.username].every(item => item === null || typeof item === 'string')) throw invalid(); }
  if (data.destination !== null) { const destination = object(data.destination); if (!['profile', 'playlist', 'room'].includes(String(destination.type)) || !isAccountId(destination.id)) throw invalid(); }
  return data as AppNotification;
}
export class NotificationsApi {
  constructor(private request: ProfileRequest) {}
  async list(cursor?: string) {
    const data = object(await this.request(`/api/v1/notifications?status=all&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`));
    if (!Array.isArray(data.items) || (data.nextCursor !== null && (typeof data.nextCursor !== 'string' || !data.nextCursor))) throw invalid();
    return { items: data.items.map(parseNotification), nextCursor: data.nextCursor as string | null };
  }
  async count() { const data = object(await this.request('/api/v1/notifications/unread-count')); if (!Number.isSafeInteger(data.unreadCount) || (data.unreadCount as number) < 0) throw invalid(); return data.unreadCount as number; }
  async read(id: string) { if (!isAccountId(id)) throw invalid(); const result = parseNotification(await this.request(`/api/v1/notifications/${id}/read`, { method: 'PATCH' })); if (result.id !== id || !result.readAt) throw invalid(); return result; }
  async readAll() { const data = object(await this.request('/api/v1/notifications/read', { method: 'PATCH' })); if (!Number.isSafeInteger(data.updatedCount) || (data.updatedCount as number) < 0) throw invalid(); }
}
export function notificationSummary(notification: AppNotification) {
  const actor = notification.actor?.displayName || notification.actor?.username || 'Someone';
  const messages: Record<string, string> = { friend_request: `${actor} wants to connect`, friend_accepted: `${actor} accepted your request`, room_invitation: `${actor} updated a room invitation`, playlist_invitation: `${actor} updated a playlist invitation`, playlist_updated: `${actor} updated a playlist`, room_activity: `${actor} shared room activity` };
  return messages[notification.kind] ?? 'You have a new notification';
}
