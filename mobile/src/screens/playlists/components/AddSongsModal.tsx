import SongPickerModal from '../../../components/SongPickerModal';
import { getSong } from '../../../data/songs';
import { usePlaylists } from '../../../state/PlaylistsContext';
import { showToast } from '../../../utils/toast';

export default function AddSongsModal({ visible, onClose, songIds, onAdd }: {
  visible: boolean; onClose: () => void; songIds: string[]; onAdd: (id: string) => Promise<void>;
}) {
  const { searchSongs } = usePlaylists();
  return <SongPickerModal searchSongs={searchSongs} visible={visible} onClose={onClose} songIds={songIds} onAdd={async id => {
    await onAdd(id);
    showToast('success', 'Song added to playlist', getSong(id)?.title);
  }} />;
}
