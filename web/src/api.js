import { SessionManager } from '../../mobile/src/api/session';
import { RoomApi } from '../../mobile/src/api/roomLifecycle';
import { PlaylistApi } from '../../mobile/src/api/playlists';
import { ProfileSocialApi } from '../../mobile/src/api/profileSocial';
import { NotificationsApi } from '../../mobile/src/api/notifications';
import { loadRoomQueue } from '../../mobile/src/api/serverRoomQueue';
import { loadRoomPlayback } from '../../mobile/src/api/serverRoomPlayback';
import { createOperationId } from '../../mobile/src/api/operationId.web';

export { updateRoomQueue } from '../../mobile/src/api/serverRoomQueue';
export { createOperationId };

export const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
const storageKey = 'cuevo.web.session';
export const session = new SessionManager({
  read: async () => sessionStorage.getItem(storageKey),
  write: async value => sessionStorage.setItem(storageKey, value),
  remove: async () => sessionStorage.removeItem(storageKey),
}, apiUrl);

export function roomService(accountId) {
  const request = (path, options) => session.requestForAccount(accountId, path, options);
  const rooms = new RoomApi(request, createOperationId);
  return {
    request,
    rooms,
    playlists: new PlaylistApi(request, createOperationId),
    profiles: new ProfileSocialApi(request, accountId),
    notifications: new NotificationsApi(request),
    async read(id) {
      const room = await rooms.get(id);
      const [queue, playback] = await Promise.all([
        loadRoomQueue(request, id),
        loadRoomPlayback(request, id),
      ]);
      return { room, queue, playback, receivedAt: performance.now() };
    },
    async person(id) {
      const profile = await request(`/api/v1/profiles/${id}`);
      return typeof profile.displayName === 'string' ? profile.displayName : '';
    },
  };
}
