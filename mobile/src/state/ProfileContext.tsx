import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { AccountStatus } from '../components/AccountBadges';
import { useAuth } from './AuthContext';
import type { ProfileRequest } from '../api/profile';
import { ProfileSocialApi } from '../api/profileSocial';
import { ApiError } from '../api/client';

export type LocalProfile = { displayName: string; username: string; bio: string; location: string; genres: string[]; avatarUri: string | null };
export type ProfilePhotoChange = { base64: string; contentType: string } | null | undefined;
const empty: LocalProfile = { displayName: '', username: '', bio: '', location: '', genres: [], avatarUri: null };
function useProfileStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const request = useCallback<ProfileRequest>((path, options) => { if (!accountId) return Promise.reject(new Error('Sign in to edit your profile.')); return requestForAccount(accountId, path, options); }, [accountId, requestForAccount]);
  const api = useMemo(() => new ProfileSocialApi(request, accountId ?? ''), [request, accountId]);
  const [profile, setProfile] = useState<LocalProfile>(empty), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>({ verified: false, subscriptionActive: false });
  const active = useRef(true), sequence = useRef(0), pending = useRef(false);
  const saveProfile = useCallback((value: LocalProfile) => { sequence.current++; if (active.current) setProfile(value); }, []);
  const refreshProfile = useCallback(() => {
    const started = ++sequence.current;
    return api.profile().then(value => { if (active.current && started === sequence.current) { setProfile(value); setAccountStatus({ verified: value.isVerified, subscriptionActive: value.isPlus }); setError(''); } return value; })
      .catch(cause => { if (active.current && started === sequence.current) { if (cause instanceof ApiError && cause.status === 404) { setProfile(empty); setAccountStatus({ verified: false, subscriptionActive: false }); } setError(cause instanceof Error ? cause.message : 'Could not load profile.'); } throw cause; })
      .finally(() => { if (active.current && started === sequence.current) setLoading(false); });
  }, [api]);
  useEffect(() => {
    active.current = true;
    if (accountId) void refreshProfile().catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => { if (accountId && state === 'active' && !pending.current) void refreshProfile().catch(() => undefined); });
    return () => { active.current = false; subscription.remove(); };
  }, [accountId, refreshProfile]);
  async function persistProfile(draft: LocalProfile, photo: ProfilePhotoChange) {
    if (pending.current) throw new Error('Wait for the current profile change to finish.');
    pending.current = true; sequence.current++;
    let stage = 'profile details';
    try {
      await api.updateProfile(draft);
      stage = 'music preferences'; await api.preferences(draft.genres);
      if (photo !== undefined) { stage = 'profile photo'; await api.avatar(photo?.base64 ?? null, photo?.contentType); }
      stage = 'profile refresh'; return await refreshProfile();
    } catch (cause) {
      await refreshProfile().catch(() => undefined);
      throw new Error(`Could not complete ${stage}. Some changes may already be saved. Review your latest profile before saving again. ${cause instanceof Error ? cause.message : ''}`);
    } finally { pending.current = false; }
  }
  return { profile, accountStatus, saveProfile, refreshProfile, persistProfile, loading, error };
}
const ProfileContext = createContext<ReturnType<typeof useProfileStore> | null>(null);
export function ProfileProvider({ children }: { children: ReactNode }) { const store = useProfileStore(); return <ProfileContext.Provider value={store}>{children}</ProfileContext.Provider>; }
export function useLocalProfile() { const value = useContext(ProfileContext); if (!value) throw new Error('ProfileProvider is required'); return value; }
