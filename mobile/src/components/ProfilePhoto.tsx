import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet } from 'react-native';
import { isAccountId } from '../api/profileSocial';
import { useFriendships } from '../state/FriendshipsContext';
import { useLocalProfile } from '../state/ProfileContext';

type Props = { accountId?: string; uri?: string | null; children: ReactNode };

export default function ProfilePhoto({ accountId, uri, children }: Props) {
  const { api } = useFriendships();
  const { profile } = useLocalProfile();
  const [photo, setPhoto] = useState<{ api: typeof api; id: string; uri: string }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (uri !== undefined || !isAccountId(accountId)) return;
    let active = true;
    void api.readAvatar(`/api/v1/profiles/${accountId}/avatar`).then(value => {
      if (active) setPhoto({ api, id: accountId, uri: value });
    }).catch(() => {});
    return () => { active = false; };
  }, [api, accountId, uri]);
  const source = uri !== undefined ? uri : accountId === 'self' ? profile.avatarUri
    : photo && photo.api === api && photo.id === accountId ? photo.uri : null;
  return source && source !== failed
    ? <Image source={{ uri: source }} accessible={false} style={styles.photo} onError={() => setFailed(source)} />
    : <>{children}</>;
}

const styles = StyleSheet.create({ photo: { width: '100%', height: '100%' } });
