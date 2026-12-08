import { PlaylistListSkeleton } from '../components/skeletons/ListSkeletons';
import PlaylistCard from '../screens/playlists/components/PlaylistCard';
import CollectionPage from '../screens/profile/CollectionPage';
import { usePlaylists } from '../state/PlaylistsContext';

export default function MyPlaylists() {
  const { playlists, loading, error, refresh } = usePlaylists();
  const owned = playlists.filter(playlist => playlist.creatorId === 'self');
  return <CollectionPage title="My playlists" loading={loading} error={error} refresh={refresh}
    skeleton={<PlaylistListSkeleton />} emptyMessage={owned.length ? undefined : 'You haven’t created a playlist yet.'}>
    {owned.map(playlist => <PlaylistCard key={playlist.id} playlist={playlist} />)}
  </CollectionPage>;
}
