import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import type { ProfileRequest } from '../api/profile';
import { ProfileSocialApi } from '../api/profileSocial';
export type Visibility = 'public' | 'friends' | 'private';
export type PrivacySettings = { bio: Visibility; location: Visibility; genres: Visibility };
const uniform = (visibility: Visibility): PrivacySettings => ({ bio: visibility, location: visibility, genres: visibility });
function useSettingsStore() {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const request = useCallback<ProfileRequest>((path, options) => { if (!accountId) return Promise.reject(new Error('Sign in to change privacy.')); return requestForAccount(accountId, path, options); }, [accountId, requestForAccount]);
  const api = useMemo(() => new ProfileSocialApi(request, accountId ?? ''), [request, accountId]);
  const [privacy, setPrivacy] = useState<PrivacySettings>(uniform('private'));
  const [serverAddress, saveServerAddress] = useState('');
  const active = useRef(true), sequence = useRef(0), pending = useRef(false);
  const refreshPrivacy = useCallback(() => {
    const started = ++sequence.current;
    return api.profile(undefined, false).then(profile => { if (active.current && sequence.current === started) setPrivacy(uniform(profile.privacy)); return profile.privacy; });
  }, [api]);
  useEffect(() => { active.current = true; if (accountId) void refreshPrivacy().catch(() => undefined); return () => { active.current = false; }; }, [accountId, refreshPrivacy]);
  async function savePrivacy(settings: PrivacySettings) {
    if (pending.current) throw new Error('Wait for the privacy change to finish.');
    if (settings.bio !== settings.location || settings.bio !== settings.genres) throw new Error('Choose one visibility for your profile information.');
    pending.current = true; sequence.current++;
    try { const result = await api.privacy(settings.bio); if (active.current) setPrivacy(uniform(result.privacy)); }
    catch (cause) { await refreshPrivacy().catch(() => undefined); throw new Error(`Privacy could not be confirmed. Reload and review before saving again. ${cause instanceof Error ? cause.message : ''}`); }
    finally { pending.current = false; }
  }
  return { privacy, savePrivacy, refreshPrivacy, serverAddress, saveServerAddress };
}
const SettingsContext = createContext<ReturnType<typeof useSettingsStore> | null>(null);
export function SettingsProvider({ children }: { children: ReactNode }) { const store = useSettingsStore(); return <SettingsContext.Provider value={store}>{children}</SettingsContext.Provider>; }
export function useSettings() { const settings = useContext(SettingsContext); if (!settings) throw new Error('SettingsProvider is required'); return settings; }
