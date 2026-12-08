export type ServerRoom = {
  id: string; name: string; description: string; genre: string | null; hostAccountId: string;
  visibility: 'public' | 'private'; status: 'active' | 'ended'; revision: string;
  participantsCount: number; viewerRole: 'host' | 'member' | 'visitor';
  permissions: { canRead: boolean; canJoin: boolean; canLeave: boolean; canManage: boolean; canInvite: boolean; canVote: boolean };
};
export const isServerRoomId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function parseServerRoom(value: unknown): ServerRoom {
  const room = value as Partial<ServerRoom> | null;
  if (!room || typeof room.id !== 'string' || !isServerRoomId(room.id) || typeof room.name !== 'string' || typeof room.description !== 'string' || (room.genre !== null && typeof room.genre !== 'string')
    || typeof room.hostAccountId !== 'string' || !isServerRoomId(room.hostAccountId)
    || !['public', 'private'].includes(String(room.visibility)) || !['active', 'ended'].includes(String(room.status))
    || typeof room.revision !== 'string' || !/^[1-9][0-9]{0,17}$/.test(room.revision)
    || !Number.isInteger(room.participantsCount) || Number(room.participantsCount) < 0
    || !['host', 'member', 'visitor'].includes(String(room.viewerRole)) || !room.permissions || room.permissions.canRead !== true
    || ['canJoin', 'canLeave', 'canManage', 'canInvite', 'canVote'].some(key => typeof room.permissions?.[key as keyof ServerRoom['permissions']] !== 'boolean')) throw new Error('The room is unavailable or its response is invalid.');
  return room as ServerRoom;
}
export function mergeServerRoom(current: Record<string, ServerRoom>, room: ServerRoom): Record<string, ServerRoom> {
  const previous = current[room.id];
  if (previous && BigInt(previous.revision) > BigInt(room.revision)) return current;
  return { ...current, [room.id]: room };
}
