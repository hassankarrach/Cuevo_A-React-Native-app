import { router } from 'expo-router';
import { Keyboard, View } from 'react-native';
import { mockAccounts } from '../../data/mockAccounts';
import { getSong } from '../../data/songs';
import { useLocalProfile } from '../../state/ProfileContext';
import SearchResultRow, { ArtworkImage } from '../../screens/home/components/SearchResultRow';

const defaultCover = require('../../../assets/covers/notification-default.jpg');
const defaultAvatar = require('../../../assets/avatars/cuevo-mascot.png');

export default function AssistantSearchResults({ songIds, profileIds }: { songIds: string[]; profileIds: string[] }) {
  const { profile, accountStatus } = useLocalProfile();
  return <View>
    {songIds.map(id => {
      const song = getSong(id);
      if (!song) return null;
      return <SearchResultRow key={`song-${id}`} item={{ id, name: song.title, detail: `Song · ${song.artist}`, type: 'song' }} artwork={<ArtworkImage source={song.cover ?? defaultCover} fallback={defaultCover} />} onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/song/[id]', params: { id } }); }} />;
    })}
    {profileIds.map(id => {
      const account = mockAccounts.find(account => account.id === id);
      if (!account) return null;
      const person = id === 'self' ? profile : account;
      return <SearchResultRow key={`profile-${id}`} item={{ id, name: person.displayName, detail: `Profile · @${person.username}`, type: 'profile', status: id === 'self' ? accountStatus : account }} artwork={<ArtworkImage key={person.avatarUri ?? 'default-avatar'} source={person.avatarUri ? { uri: person.avatarUri } : defaultAvatar} fallback={defaultAvatar} />} onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/profile', params: { userId: id } }); }} />;
    })}
  </View>;
}
