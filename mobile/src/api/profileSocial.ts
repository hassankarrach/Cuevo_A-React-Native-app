import { ApiError } from './client';
import { parseProfile, type ProfileRequest } from './profile';
import type { LocalProfile } from '../state/ProfileContext';
import type { Visibility } from '../state/SettingsContext';

export type Relationship = 'self' | 'friends' | 'outgoing_pending' | 'incoming_pending' | 'none';
export type SocialProfile = LocalProfile & { accountId: string; isVerified: boolean; isPlus: boolean; privacy: Visibility; relationshipStatus: Relationship; permissions: { canEdit: boolean; canViewPrivateFields: boolean; canRequestFriendship: boolean; canRespondToFriendRequest: boolean; canRemoveFriend: boolean } };
export type FriendItem = { id: string; accountId: string; displayName: string | null; username: string | null; createdAt: string };
const invalid = () => new ApiError('The service returned an unexpected profile or friendship response.', 'INVALID_RESPONSE', 200);
const object = (value: unknown): Record<string, unknown> => { if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(); return value as Record<string, unknown>; };
export const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const id = (value: unknown): string => { if (!isAccountId(value)) throw new Error('This account is unavailable.'); return value; };
export function parseSocialProfile(value: unknown, expectedId?: string): SocialProfile {
  const data = object(value), permissions = object(data.permissions);
  if (!isAccountId(data.accountId) || (expectedId && data.accountId !== expectedId) || typeof data.isVerified !== 'boolean' || typeof data.isPlus !== 'boolean' || !['public', 'friends', 'private'].includes(String(data.privacy)) || !['self', 'friends', 'outgoing_pending', 'incoming_pending', 'none'].includes(String(data.relationshipStatus))
    || ['canEdit', 'canViewPrivateFields', 'canRequestFriendship', 'canRespondToFriendRequest', 'canRemoveFriend'].some(key => typeof permissions[key] !== 'boolean')
    || (data.bio !== undefined && data.bio !== null && typeof data.bio !== 'string') || (data.location !== undefined && data.location !== null && typeof data.location !== 'string')
    || (data.preferredGenres !== undefined && data.preferredGenres !== null && (!Array.isArray(data.preferredGenres) || !data.preferredGenres.every(item => typeof item === 'string')))
    || (data.avatarUrl !== null && data.avatarUrl !== `/api/v1/profiles/${data.accountId}/avatar`)) throw invalid();
  return { ...parseProfile(data), accountId: data.accountId, isVerified: data.isVerified as boolean, isPlus: data.isPlus as boolean, privacy: data.privacy as Visibility, relationshipStatus: data.relationshipStatus as Relationship, permissions: permissions as SocialProfile['permissions'] };
}
export class ProfileSocialApi {
  constructor(private request: ProfileRequest, private accountId: string) {}
  private own(value: unknown) { const result = parseSocialProfile(value, this.accountId); if (!result.permissions.canEdit || result.relationshipStatus !== 'self') throw invalid(); return result; }
  async profile(accountId = this.accountId, withAvatar = true): Promise<SocialProfile> {
    const data = await this.request(accountId === this.accountId ? '/api/v1/me/profile' : `/api/v1/profiles/${id(accountId)}`);
    const profile = accountId === this.accountId ? this.own(data) : parseSocialProfile(data, accountId);
    if (withAvatar && profile.avatarUri) {
      try { profile.avatarUri = await this.readAvatar(profile.avatarUri); }
      catch (cause) { if (!(cause instanceof ApiError && cause.status === 404)) throw cause; profile.avatarUri = null; }
    }
    return profile;
  }
  async updateProfile(profile: LocalProfile) { return this.own(await this.request('/api/v1/me/profile', { method: 'PATCH', body: { displayName: profile.displayName.trim(), username: profile.username.trim().toLowerCase(), bio: profile.bio.trim(), location: profile.location.trim() } })); }
  async preferences(genres: string[]) { return this.own(await this.request('/api/v1/me/music-preferences', { method: 'PUT', body: { preferredGenres: genres } })); }
  async privacy(privacy: Visibility) { return this.own(await this.request('/api/v1/me/privacy', { method: 'PATCH', body: { privacy } })); }
  async avatar(photo: string | null, contentType = 'image/jpeg') {
    if (photo === null) { await this.request('/api/v1/me/avatar', { method: 'DELETE' }); return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) throw new Error('Choose a JPEG, PNG or WebP photo.');
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(photo), character => character.charCodeAt(0)); } catch { throw new Error('Could not read this photo.'); }
    if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw new Error('Choose a photo smaller than 2 MB.');
    const receipt = object(await this.request('/api/v1/me/avatar', { method: 'PUT', rawBody: bytes.buffer as ArrayBuffer, contentType }));
    if (receipt.avatarUrl !== `/api/v1/profiles/${this.accountId}/avatar`) throw invalid();
  }
  private pendingPhotos = new Map<string, Promise<string>>();
  readAvatar(path: string): Promise<string> {
    const pending = this.pendingPhotos.get(path);
    if (pending) return pending;
    const photo = this.request(path, { responseType: 'image' })
      .then(value => value as string)
      .finally(() => this.pendingPhotos.delete(path));
    this.pendingPhotos.set(path, photo);
    return photo;
  }
  async search(query: string, cursor: string | null) {
    const params = new URLSearchParams({ q: query, limit: '20' });
    if (cursor) params.set('cursor', cursor);
    const page = object(await this.request(`/api/v1/profiles?${params}`));
    if (!Array.isArray(page.items) || (page.nextCursor !== null && !isAccountId(page.nextCursor))) throw invalid();
    return { items: page.items.map(item => parseSocialProfile(item)), nextCursor: page.nextCursor as string | null };
  }
  async list(kind: 'friends' | 'incoming' | 'outgoing'): Promise<FriendItem[]> {
    const items: FriendItem[] = [], seen = new Set<string>(); let cursor: string | null = null;
    const route = kind === 'friends' ? '/api/v1/friends' : `/api/v1/friend-requests/${kind}`;
    do {
      const data = object(await this.request(`${route}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`));
      if (!Array.isArray(data.items) || (data.nextCursor !== null && !isAccountId(data.nextCursor))) throw invalid();
      for (const value of data.items) {
        const item = object(value);
        if (!isAccountId(item.id) || !isAccountId(item.accountId) || (item.displayName !== null && typeof item.displayName !== 'string') || (item.username !== null && typeof item.username !== 'string') || typeof item.createdAt !== 'string') throw invalid();
        if (!items.some(previous => previous.accountId === item.accountId)) items.push(item as FriendItem);
      }
      cursor = data.nextCursor as string | null;
      if (cursor && seen.has(cursor)) throw invalid(); if (cursor) seen.add(cursor);
    } while (cursor);
    return items;
  }
  private receipt(value: unknown, accountId: string, allowed: Relationship[], requestId?: string) {
    const data = object(value);
    if (!isAccountId(data.id) || data.accountId !== accountId || !allowed.includes(data.status as Relationship) || (requestId && data.id !== requestId) || typeof data.createdAt !== 'string') throw invalid();
    return data;
  }
  async send(accountId: string) { return this.receipt(await this.request('/api/v1/friend-requests', { method: 'POST', body: { targetAccountId: id(accountId) } }), accountId, ['outgoing_pending', 'friends']); }
  async respond(item: FriendItem, action: 'accept' | 'decline' | 'cancel') { return this.receipt(await this.request(`/api/v1/friend-requests/${id(item.id)}/${action}`, { method: 'POST' }), item.accountId, [action === 'accept' ? 'friends' : 'none'], item.id); }
  async remove(accountId: string) { await this.request(`/api/v1/friends/${id(accountId)}`, { method: 'DELETE' }); }
}
