import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../state/AuthContext';
import OtherProfileScreen from './OtherProfileScreen';
import OwnProfileScreen from './OwnProfileScreen';

export default function ProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const { account } = useAuth();
  return !userId || userId === 'self' || userId === account?.id
    ? <OwnProfileScreen />
    : <OtherProfileScreen key={userId} userId={userId} />;
}
