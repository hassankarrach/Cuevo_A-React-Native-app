import { RoomGridSkeleton } from '../components/skeletons/ListSkeletons';
import HomeRooms from '../screens/home/components/HomeRooms';
import CollectionPage from '../screens/profile/CollectionPage';
import { useServerRooms } from '../state/ServerRoomsContext';

export default function MyRooms() {
  const { rooms, loading, error, refresh } = useServerRooms();
  const hosted = Object.values(rooms).filter(room =>
    room.viewerRole === 'host' && room.status === 'active' && room.permissions.canRead
  );
  return <CollectionPage title="My rooms" loading={loading} error={error} refresh={refresh}
    skeleton={<RoomGridSkeleton />} emptyMessage={hosted.length ? undefined : 'You have no active rooms.'}>
    <HomeRooms grid roomIds={hosted.map(room => room.id)} />
  </CollectionPage>;
}
