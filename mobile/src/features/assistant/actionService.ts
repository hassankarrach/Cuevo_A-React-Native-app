import type { Tool } from './assistant';

export type ActionRequest = (path: string, options?: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown }) => Promise<unknown>;
type RecordValue = Record<string, unknown>;
export type ActionState = 'pending' | 'executing' | 'succeeded' | 'cancelled' | 'failed' | 'uncertain' | 'expired';
export type ActionProposal = { id: string; action: string; title: string; details: string[]; state: ActionState; message?: string; createdAt: number; resourceId?: string; destination?: { type: 'room' | 'playlist' | 'profile'; id: string } };
type Prepared = ActionProposal & { path: string; method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: RecordValue; fingerprint: string; accountId: string };
const record = (value: unknown): RecordValue => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The server returned an invalid response.');
  return value as RecordValue;
};
const id = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('Use a server resource ID from lookup_action_data; local demo IDs cannot be changed on the server.');
  return value;
};
const text = (value: unknown, max: number, empty = false): string => {
  if (typeof value !== 'string' || [...value.trim()].length > max || (!empty && !value.trim())) throw new Error(`Enter ${empty ? '0' : '1'}–${max} characters.`);
  return value.trim();
};
const choice = (value: unknown, values: string[]): string => {
  if (typeof value !== 'string' || !values.includes(value)) throw new Error(`Choose ${values.join(', ')}.`);
  return value;
};
const ids = (value: unknown, max = 100): string[] => {
  if (!Array.isArray(value) || !value.length || value.length > max) throw new Error(`Choose 1–${max} items.`);
  const values = value.map(id);
  if (new Set(values).size !== values.length) throw new Error('Choose each item only once.');
  return values;
};
const items = (value: unknown): RecordValue[] => {
  const data = record(value);
  if (!Array.isArray(data.items)) throw new Error('The server returned an invalid list.');
  return data.items.map(record);
};
const fields: Record<string, string[]> = {
  create_playlist: ['name', 'description', 'visibility', 'editPolicy'],
  update_playlist: ['targetId', 'name', 'description', 'visibility', 'editPolicy'],
  delete_playlist: ['targetId'], add_playlist_songs: ['targetId', 'songIds'], remove_playlist_song: ['targetId', 'entryId'], reorder_playlist: ['targetId', 'entryIds'],
  invite_to_playlist: ['targetId', 'recipientId'], respond_playlist_invitation: ['invitationId', 'response'],
  create_room: ['name', 'description', 'visibility'], update_room: ['targetId', 'name', 'description', 'visibility'], join_room: ['targetId'], leave_room: ['targetId'], end_room: ['targetId'],
  invite_to_room: ['targetId', 'recipientId'], respond_room_invitation: ['invitationId', 'response'],
  send_friend_request: ['recipientId'], accept_friend_request: ['requestId'], decline_friend_request: ['requestId'], cancel_friend_request: ['requestId'], remove_friend: ['recipientId'],
  update_profile: ['displayName', 'bio', 'location'], update_profile_privacy: ['privacy'], update_music_preferences: ['genres'],
  mark_notification_read: ['targetId'], mark_all_notifications_read: [], open_notification: ['targetId'],
};
export const supportedActions = Object.keys(fields);
const titles: Record<string, string> = {
  create_playlist: 'Create playlist', update_playlist: 'Update playlist', delete_playlist: 'Delete playlist permanently', add_playlist_songs: 'Add songs to playlist', remove_playlist_song: 'Remove song from playlist', reorder_playlist: 'Reorder playlist songs', invite_to_playlist: 'Send playlist invitation', respond_playlist_invitation: 'Respond to playlist invitation',
  create_room: 'Create room', update_room: 'Update room', join_room: 'Join room', leave_room: 'Leave room', end_room: 'End room', invite_to_room: 'Send room invitation', respond_room_invitation: 'Respond to room invitation',
  send_friend_request: 'Send friend request', accept_friend_request: 'Accept friend request', decline_friend_request: 'Decline friend request', cancel_friend_request: 'Cancel friend request', remove_friend: 'Remove friend', update_profile: 'Update your profile', update_profile_privacy: 'Change profile privacy', update_music_preferences: 'Replace music preferences', mark_notification_read: 'Mark notification read', mark_all_notifications_read: 'Mark all notifications read', open_notification: 'Open notification destination',
};
const publicFields = ['id', 'accountId', 'displayName', 'username', 'name', 'description', 'title', 'artist', 'album', 'genres', 'privacy', 'visibility', 'editPolicy', 'status', 'relationshipStatus', 'revision', 'permissions', 'kind', 'destination', 'createdAt', 'readAt', 'playlistId', 'roomId', 'inviterAccountId', 'inviteeAccountId', 'entries', 'collaboratorIds', 'ownerAccountId', 'hostAccountId', 'participantsCount', 'viewerRole', 'bio', 'location', 'preferredGenres'];
const safeSummary = (data: RecordValue): RecordValue => Object.fromEntries(publicFields.filter(key => data[key] !== undefined).map(key => [key, data[key]]));

/** The model can read and PREPARE. Only the confirmation UI can call confirm(). */
export class ActionService {
  private proposals = new Map<string, Prepared>();
  private busy = false;
  private alive = true;
  constructor(private request: ActionRequest, private accountId: string, private getAccountId: () => string | undefined, private newId: () => string, private changed: () => void = () => undefined, private now: () => number = Date.now) {}
  activate() { if (this.accountId === this.getAccountId()) this.alive = true; }
  cancelPending() { for (const proposal of this.proposals.values()) if (proposal.state === 'pending') proposal.state = 'cancelled'; this.changed(); }
  dispose() { this.alive = false; for (const proposal of this.proposals.values()) if (proposal.state === 'pending') proposal.state = 'cancelled'; }
  private check() { if (!this.alive || this.accountId !== this.getAccountId()) throw new Error('Account changed. Reopen the assistant before taking action.'); }
  private async read(path: string): Promise<RecordValue> { this.check(); const data = record(await this.request(path)); this.check(); return data; }
  get(proposalId: string): ActionProposal | undefined {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) return undefined;
    const { id, action, title, details, state, message, createdAt, resourceId, destination } = proposal;
    return { id, action, title, details: [...details], state, message, createdAt, resourceId, destination };
  }
  cancel(proposalId: string) { const proposal = this.proposals.get(proposalId); if (proposal?.state === 'pending') { proposal.state = 'cancelled'; this.changed(); } }
  private async profile(accountId: unknown) { const target = id(accountId); return this.read(`/api/v1/profiles/${target}`); }
  private async resource(kind: 'playlists' | 'rooms', resourceId: unknown, permission: string) {
    const target = id(resourceId), data = await this.read(`/api/v1/${kind}/${target}`);
    if (data.id !== target || typeof data.revision !== 'string' || !/^[1-9][0-9]{0,17}$/.test(data.revision)) throw new Error('The server returned an invalid resource.');
    if (record(data.permissions)[permission] !== true) throw new Error('You do not have permission to do that.');
    return data;
  }
  async lookup(args: RecordValue): Promise<RecordValue> {
    if (Object.keys(args).some(key => !['kind', 'query', 'targetId', 'cursor'].includes(key))) throw new Error('Unsupported lookup field.');
    const kind = choice(args.kind, ['playlists', 'rooms', 'songs', 'friends', 'incoming_requests', 'outgoing_requests', 'playlist_invitations', 'room_invitations', 'notifications', 'my_profile', 'profile']);
    const query = args.query === undefined ? '' : text(args.query, 100, true);
    const cursor = args.cursor === undefined ? '' : text(args.cursor, 512);
    if (kind === 'my_profile') return safeSummary(await this.read('/api/v1/me/profile'));
    if (kind === 'profile') return safeSummary(await this.profile(args.targetId));
    if (args.targetId !== undefined) {
      if (!['playlists', 'rooms', 'songs', 'notifications'].includes(kind)) throw new Error('This lookup does not accept a target ID.');
      return safeSummary(await this.read(`/api/v1/${kind}/${id(args.targetId)}`));
    }
    const endpoints: Record<string, string> = { incoming_requests: 'friend-requests/incoming', outgoing_requests: 'friend-requests/outgoing', playlist_invitations: 'playlists/invitations', room_invitations: 'rooms/invitations' };
    const inbox = kind.endsWith('_invitations');
    const path = `/api/v1/${endpoints[kind] ?? kind}${inbox ? '' : `?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}${query && ['playlists', 'rooms', 'songs'].includes(kind) ? `&q=${encodeURIComponent(query)}` : ''}`}`;
    const data = await this.read(path);
    return { items: items(data).map(safeSummary), nextCursor: data.nextCursor ?? null, source: 'authenticated_server', note: 'Use these server IDs for actions, not demo card IDs. Names may be unavailable for pending private invitations.' };
  }
  async prepare(actionValue: unknown, raw: unknown, replaceProposalId?: string): Promise<ActionProposal> {
    this.check();
    const action = choice(actionValue, supportedActions), input = record(raw);
    if (Object.keys(input).some(key => !fields[action].includes(key))) throw new Error('Unsupported fields for this action.');
    const replaced = replaceProposalId ? this.proposals.get(replaceProposalId) : undefined;
    if (replaceProposalId && (!replaced || replaced.state !== 'pending' || replaced.action !== action)) throw new Error('Only a pending proposal for the same action can be revised.');
    const fingerprint = JSON.stringify([action, Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b)))]);
    for (const proposal of this.proposals.values()) if (proposal.fingerprint === fingerprint && ['pending', 'executing', 'uncertain'].includes(proposal.state)) return this.get(proposal.id)!;
    if ([...this.proposals.values()].filter(proposal => proposal.state === 'pending' && proposal.id !== replaceProposalId).length >= 5) throw new Error('Confirm or cancel existing actions first.');
    let method: Prepared['method'] = 'POST', path = '', body: RecordValue | undefined, details: string[] = [];
    const operationId = this.newId();
    let destination: ActionProposal['destination'];
    const metadata = (create: boolean, playlist: boolean): RecordValue => {
      const result: RecordValue = {};
      if (create || input.name !== undefined) result.name = text(input.name, 100);
      if (input.description !== undefined) result.description = text(input.description, 1000, true);
      if (create || input.visibility !== undefined) result.visibility = choice(input.visibility ?? 'public', ['public', 'private']);
      if (playlist && (create || input.editPolicy !== undefined)) result.editPolicy = choice(input.editPolicy ?? 'everyone', ['owner', 'collaborators', 'everyone']);
      if (!Object.keys(result).length) throw new Error('Specify at least one change.');
      return result;
    };
    if (action === 'create_playlist' || action === 'create_room') {
      const playlist = action === 'create_playlist';
      path = `/api/v1/${playlist ? 'playlists' : 'rooms'}`; body = { ...metadata(true, playlist), operationId };
      details = Object.entries(body).filter(([key]) => key !== 'operationId').map(([key, value]) => `${key}: ${value}`);
    } else if (['update_playlist', 'delete_playlist', 'add_playlist_songs', 'remove_playlist_song', 'reorder_playlist', 'invite_to_playlist', 'update_room', 'join_room', 'leave_room', 'end_room', 'invite_to_room'].includes(action)) {
      const playlist = action.includes('playlist'), kind = playlist ? 'playlists' : 'rooms';
      const permission = ['add_playlist_songs', 'remove_playlist_song', 'reorder_playlist'].includes(action) ? 'canEdit' : action === 'join_room' ? 'canJoin' : action === 'leave_room' ? 'canLeave' : action === 'invite_to_room' ? 'canInvite' : 'canManage';
      const target = await this.resource(kind, input.targetId, permission);
      path = `/api/v1/${kind}/${id(target.id)}`; body = { expectedRevision: target.revision, operationId };
      details = [`${playlist ? 'Playlist' : 'Room'}: ${text(target.name, 100)}`];
      if (action.startsWith('update_')) { method = 'PATCH'; const changes = metadata(false, playlist); Object.assign(body, changes); details.push(...Object.entries(changes).map(([key, value]) => `${key}: ${value}`)); }
      else if (action === 'delete_playlist') { method = 'DELETE'; details.push('Permanently deletes the playlist, its tracks and invitations.'); }
      else if (action === 'add_playlist_songs') {
        const songIds = ids(input.songIds); path += '/entries';
        const existing = Array.isArray(target.entries) ? target.entries.map(record) : [];
        if (songIds.some(songId => existing.some(entry => entry.songId === songId))) throw new Error('A selected song is already in the playlist.');
        for (const songId of songIds) { const song = await this.read(`/api/v1/songs/${songId}`); details.push(`${text(song.title, 300)} — ${text(song.artist, 300)}`); }
        body.songIds = songIds;
      } else if (action === 'remove_playlist_song') {
        const entryId = id(input.entryId), entry = (Array.isArray(target.entries) ? target.entries.map(record) : []).find(entry => entry.id === entryId);
        if (!entry) throw new Error('That entry is no longer in this playlist.');
        const song = await this.read(`/api/v1/songs/${id(entry.songId)}`); details.push(`Remove: ${text(song.title, 300)} — ${text(song.artist, 300)}`);
        method = 'DELETE'; path += `/entries/${entryId}`;
      } else if (action === 'reorder_playlist') {
        const order = ids(input.entryIds, 500), entries = (Array.isArray(target.entries) ? target.entries.map(record) : []);
        if (order.length !== entries.length || order.some(entryId => !entries.some(entry => entry.id === entryId))) throw new Error('Provide the complete current entry order.');
        method = 'PUT'; path += '/entries/order'; body.entryIds = order;
        for (const [index, entryId] of order.entries()) { const song = await this.read(`/api/v1/songs/${id(entries.find(entry => entry.id === entryId)!.songId)}`); details.push(`${index + 1}. ${text(song.title, 300)} — ${text(song.artist, 300)}`); }
      } else if (action.startsWith('invite_to_')) {
        const person = await this.profile(input.recipientId); details.push(`Recipient: ${text(person.displayName, 40)} (@${text(person.username, 30)})`);
        path += '/invitations'; body.inviteeAccountId = id(input.recipientId);
      } else path += `/${action.split('_')[0]}`;
    } else if (action.startsWith('respond_')) {
      const playlist = action === 'respond_playlist_invitation', kind = playlist ? 'playlists' : 'rooms', invitationId = id(input.invitationId);
      const invitation = items(await this.read(`/api/v1/${kind}/invitations`)).find(item => item.id === invitationId && item.status === 'pending');
      if (!invitation) throw new Error('This pending invitation is unavailable.');
      const response = choice(input.response, ['accepted', 'declined']);
      path = `/api/v1/${kind}/invitations/${invitationId}/respond`; body = { response };
      details = [`${response === 'accepted' ? 'Accept' : 'Decline'} invitation ${invitationId}`, `${playlist ? 'Playlist' : 'Room'} ID: ${id(invitation[playlist ? 'playlistId' : 'roomId'])}`];
      const inviter = await this.profile(invitation.inviterAccountId); details.push(`From: ${text(inviter.displayName, 40)} (@${text(inviter.username, 30)})`);
      if (playlist) {
        // Pending private invitations do not expose a revision. Never guess one or probe 409s.
        let target: RecordValue;
        try { target = await this.resource('playlists', invitation.playlistId, 'canRead'); }
        catch (cause) { if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'NOT_FOUND') throw new Error('Cannot respond to this private playlist invitation yet: the backend must expose a safe invitation revision.'); throw cause; }
        body = { ...body, expectedRevision: target.revision, operationId }; details.push(`Playlist: ${text(target.name, 100)}`);
      }
    } else if (action === 'send_friend_request' || action === 'remove_friend') {
      const person = await this.profile(input.recipientId), target = id(input.recipientId);
      if (target === this.accountId) throw new Error('You cannot send yourself a friend request.');
      const permissions = record(person.permissions);
      if (permissions[action === 'send_friend_request' ? 'canRequestFriendship' : 'canRemoveFriend'] !== true) throw new Error('This friendship action is not currently available.');
      details = [`Person: ${text(person.displayName, 40)} (@${text(person.username, 30)})`];
      if (action === 'send_friend_request') { path = '/api/v1/friend-requests'; body = { targetAccountId: target }; }
      else { method = 'DELETE'; path = `/api/v1/friends/${target}`; }
    } else if (['accept_friend_request', 'decline_friend_request', 'cancel_friend_request'].includes(action)) {
      const requestId = id(input.requestId), verb = action.split('_')[0], direction = verb === 'cancel' ? 'outgoing' : 'incoming';
      // Paginate rather than silently treating an item outside the first page as missing.
      let cursor: string | null = null, found: RecordValue | undefined;
      for (let page = 0; page < 20 && !found; page++) {
        const list = await this.read(`/api/v1/friend-requests/${direction}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        found = items(list).find(item => item.id === requestId); cursor = typeof list.nextCursor === 'string' ? list.nextCursor : null;
        if (!cursor) break;
      }
      if (!found) throw new Error('This pending friend request is unavailable.');
      details = [`Person: ${text(found.displayName ?? found.username ?? 'Account', 100)}`, `Account ID: ${id(found.accountId)}`];
      path = `/api/v1/friend-requests/${requestId}/${verb}`;
    } else if (action === 'update_profile') {
      await this.read('/api/v1/me/profile'); body = {};
      for (const [key, max] of [['displayName', 40], ['bio', 500], ['location', 100]] as const) if (input[key] !== undefined) body[key] = text(input[key], max, key !== 'displayName');
      if (!Object.keys(body).length) throw new Error('Specify at least one profile change.');
      method = 'PATCH'; path = '/api/v1/me/profile'; details = Object.entries(body).map(([key, value]) => `${key}: ${value || '(clear)'}`);
    } else if (action === 'update_profile_privacy') {
      await this.read('/api/v1/me/profile'); method = 'PATCH'; path = '/api/v1/me/privacy'; body = { privacy: choice(input.privacy, ['public', 'friends', 'private']) }; details = [`Privacy: ${body.privacy}`];
    } else if (action === 'update_music_preferences') {
      if (!Array.isArray(input.genres) || input.genres.length > 20) throw new Error('Choose up to 20 genres.');
      const genres = input.genres.map(genre => text(genre, 50));
      if (new Set(genres.map(genre => genre.toLowerCase())).size !== genres.length) throw new Error('Choose each genre once.');
      method = 'PUT'; path = '/api/v1/me/music-preferences'; body = { preferredGenres: genres }; details = [`Genres: ${genres.join(', ') || '(clear all)'}`];
    } else if (action === 'open_notification') {
      const notification = await this.read(`/api/v1/notifications/${id(input.targetId)}`);
      const reference = record(notification.destination);
      const type = choice(reference.type, ['room', 'playlist', 'profile']) as 'room' | 'playlist' | 'profile';
      const target = id(reference.id);
      method = 'GET'; path = `/api/v1/${type === 'profile' ? 'profiles' : `${type}s`}/${target}`;
      const resource = await this.read(path);
      destination = { type, id: target };
      details = [`${type}: ${String(resource.name ?? resource.displayName ?? target)}`];
    } else if (action === 'mark_notification_read') {
      const notification = await this.read(`/api/v1/notifications/${id(input.targetId)}`); method = 'PATCH'; path = `/api/v1/notifications/${id(input.targetId)}/read`; details = [`Notification: ${String(notification.kind)}`, `ID: ${id(input.targetId)}`];
    } else if (action === 'mark_all_notifications_read') {
      const count = await this.read('/api/v1/notifications/unread-count'); method = 'PATCH'; path = '/api/v1/notifications/read'; details = [`Mark ${Number(count.unreadCount)} unread notifications read.`];
    }
    if (!path) throw new Error('This action is not supported.');
    this.check();
    const proposal: Prepared = { id: operationId, action, title: titles[action], details, state: 'pending', createdAt: this.now(), path, method, body, fingerprint, accountId: this.accountId, destination };
    if (replaced) { replaced.state = 'cancelled'; replaced.message = 'Replaced by the revised proposal.'; }
    this.proposals.set(proposal.id, proposal); this.changed();
    return this.get(proposal.id)!;
  }
  async reviewRetry(proposalId: string): Promise<ActionProposal> {
    this.check();
    const proposal = this.proposals.get(proposalId);
    if (!proposal || proposal.state !== 'uncertain') throw new Error('This action does not need uncertain-result recovery.');
    if (!proposal.body?.operationId) throw new Error('This action has no server idempotency guarantee. Check its current state before requesting another action.');
    const health = await this.read('/health');
    if (health.status !== 'ok' || health.api !== 'ready' || health.database !== 'ready') throw new Error('The service is not ready. Try checking again later.');
    proposal.state = 'pending'; proposal.createdAt = this.now();
    proposal.message = 'Retry the same reviewed request. The original operation ID is reused to prevent duplicate changes. Confirm to continue.';
    this.changed(); return this.get(proposalId)!;
  }
  async confirm(proposalId: string): Promise<{ proposal: ActionProposal; result?: unknown }> {
    this.check(); const proposal = this.proposals.get(proposalId);
    if (!proposal || proposal.state !== 'pending') throw new Error('This action is no longer awaiting confirmation.');
    if (this.busy) throw new Error('Wait for the current action to finish.');
    if (this.now() - proposal.createdAt > 5 * 60_000) { proposal.state = 'expired'; this.changed(); throw new Error('This action expired. Ask the assistant for a fresh proposal.'); }
    this.busy = true; proposal.state = 'executing'; this.changed();
    try {
      const result = await this.request(proposal.path, { method: proposal.method, ...(proposal.body ? { body: proposal.body } : {}) });
      this.check();
      let valid = false;
      if (proposal.action === 'remove_friend') valid = result === undefined;
      else if (result && typeof result === 'object' && !Array.isArray(result)) {
        const data = result as RecordValue;
        if (proposal.action === 'open_notification') valid = data.id === proposal.destination?.id || data.accountId === proposal.destination?.id;
        else if (proposal.action === 'mark_all_notifications_read') valid = Number.isInteger(data.updatedCount) && Number(data.updatedCount) >= 0;
        else if (proposal.action === 'delete_playlist') valid = data.deleted === true && typeof data.revision === 'string';
        else if (['update_profile', 'update_profile_privacy', 'update_music_preferences'].includes(proposal.action)) valid = data.accountId === this.accountId;
        else if (proposal.action === 'mark_notification_read') valid = data.id === proposal.path.split('/')[4] && typeof data.readAt === 'string';
        else if (proposal.action.includes('friend')) valid = typeof data.id === 'string' && typeof data.accountId === 'string' && ['friends', 'outgoing_pending', 'incoming_pending', 'none'].includes(String(data.status));
        else if (proposal.action.includes('invit')) valid = typeof data.id === 'string' && ['pending', 'accepted', 'declined', 'revoked'].includes(String(data.status));
        else valid = typeof data.id === 'string' && typeof data.revision === 'string' && /^[1-9][0-9]{0,17}$/.test(data.revision);
      }
      if (!valid) throw Object.assign(new Error('The server response could not be verified.'), { code: 'INVALID_RESPONSE' });
      if (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string') proposal.resourceId = result.id;
      proposal.state = 'succeeded'; proposal.message = 'Confirmed by the server.';
      return { proposal: this.get(proposal.id)!, result };
    } catch (cause) {
      const code = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
      const status = cause && typeof cause === 'object' && 'status' in cause ? Number(cause.status) : 0;
      proposal.state = ['NETWORK_ERROR', 'REQUEST_TIMEOUT', 'INVALID_RESPONSE'].includes(code) || status >= 500 || !code ? 'uncertain' : 'failed';
      proposal.message = proposal.state === 'uncertain' ? 'The result is unknown. Check the server state before proposing this action again; do not resend it automatically.' : code === 'REVISION_CONFLICT' ? 'This resource changed. Review a fresh proposal before trying again.' : cause instanceof Error ? cause.message : 'The action failed.';
      return { proposal: this.get(proposal.id)! };
    } finally { this.busy = false; this.changed(); }
  }
  tools(onProposal: (id: string) => void): Tool[] {
    const scalar = (type: string, maxLength?: number) => ({ type, ...(maxLength ? { maxLength } : {}) });
    return [{
      declaration: { name: 'get_action_status', description: 'Read the current local status of a proposed action. A proposal or confirmation request is not success. This cannot execute anything.', parameters: { type: 'OBJECT', properties: { proposalId: { type: 'STRING' } }, required: ['proposalId'] } },
      execute: async args => { this.check(); const proposal = typeof args.proposalId === 'string' ? this.get(args.proposalId) : undefined; return proposal ? { proposal } : { error: 'Action proposal unavailable.' }; },
    }, {
      declaration: { name: 'review_action_retry', description: 'After the user explicitly asks to retry an uncertain action, check health and restore its SAME idempotent request for another Confirm. Never creates a fresh operation or executes a mutation. Use the existing proposalId.', parameters: { type: 'OBJECT', properties: { proposalId: { type: 'STRING' } }, required: ['proposalId'] } },
      execute: async args => { try { const proposal = await this.reviewRetry(String(args.proposalId)); onProposal(proposal.id); return { proposal, instruction: 'Await a new Confirm press. This is the original request, not a new action.' }; } catch (cause) { return { error: cause instanceof Error ? cause.message : 'Recovery unavailable.' }; } },
    }, {
      declaration: { name: 'lookup_action_data', description: 'Read real authenticated server data before proposing actions. Demo card IDs cannot be used for mutations. kind profile requires a known server targetId; arbitrary profile-name search is unavailable. Supports cursor pagination. No data is modified.', parameters: { type: 'OBJECT', properties: { kind: { type: 'STRING', enum: ['playlists', 'rooms', 'songs', 'friends', 'incoming_requests', 'outgoing_requests', 'playlist_invitations', 'room_invitations', 'notifications', 'my_profile', 'profile'] }, query: scalar('STRING', 100), targetId: scalar('STRING'), cursor: scalar('STRING') }, required: ['kind'] } },
      execute: async args => { try { return await this.lookup(args); } catch (cause) { return { error: cause instanceof Error ? cause.message : 'Lookup failed.' }; } },
    }, {
      declaration: { name: 'propose_action', description: 'Prepare one exact action for the user to Confirm or Cancel in the app. This NEVER executes it. Use only server IDs from lookup_action_data. No action chaining or model confirmation. Read required fields from action name: create needs name; updates need targetId plus changed fields; add songs needs targetId/songIds; removal needs entryId; reorder needs full entryIds; invites need targetId/recipientId; friend request needs recipientId; friend accept/decline/cancel needs requestId; invitation response needs invitationId/response. Private playlist invitation responses may be unavailable until a backend fix.', parameters: { type: 'OBJECT', properties: {
        replaceProposalId: { type: 'STRING', description: 'Required when the user changes details of an existing pending action. Cancels that pending card after successfully preparing its replacement.' }, action: { type: 'STRING', enum: supportedActions }, input: { type: 'OBJECT', properties: Object.fromEntries([
          ...['targetId', 'recipientId', 'requestId', 'invitationId', 'entryId', 'name', 'description', 'visibility', 'editPolicy', 'response', 'displayName', 'bio', 'location', 'privacy'].map(key => [key, scalar('STRING')]),
          ...['songIds', 'entryIds', 'genres'].map(key => [key, { type: 'ARRAY', items: scalar('STRING') }]),
        ]) },
      }, required: ['action', 'input'] } },
      execute: async args => {
        try { const proposal = await this.prepare(args.action, args.input, typeof args.replaceProposalId === 'string' ? args.replaceProposalId : undefined); if (proposal.state !== 'pending') return { error: `This action is ${proposal.state}, not a fresh proposal. Use get_action_status, or review_action_retry after an explicit retry request.`, proposalId: proposal.id, state: proposal.state }; onProposal(proposal.id); return { proposalId: proposal.id, state: proposal.state, title: proposal.title, details: proposal.details, instruction: 'Await the user tapping Confirm. Do not claim this action happened.' }; }
        catch (cause) { return { error: cause instanceof Error ? cause.message : 'Could not prepare the action.' }; }
      },
    }];
  }
}
