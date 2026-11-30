import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { LocalProfile, ProfilePhotoChange } from '../../state/ProfileContext';
import { Pressable, Text, TextInput, View } from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import { useLocalProfile } from '../../state/ProfileContext';
import { showToast } from '../../utils/toast';
import ProfileHeader from './ProfileHeader';
import ProfileLayout, { goBackFromProfile } from './ProfileLayout';
import { profileStyles as baseStyles } from './profileStyles';

const genreOptions = ['Pop', 'Hip-hop', 'R&B', 'House', 'Rock', 'Jazz', 'Afrobeats', 'Indie'];

export default function OwnProfileScreen() {
  const [attempt, setAttempt] = useState(0);
  return <ProfileLoader key={attempt} onRetry={() => setAttempt(value => value + 1)} />;
}
function ProfileLoader({ onRetry }: { onRetry: () => void }) {
  const styles = useThemedStyles(baseStyles);
  const { refreshProfile } = useLocalProfile();
  const [loaded, setLoaded] = useState<LocalProfile | null>(null), [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    void refreshProfile().then(value => { if (active) { setLoaded(value); setError(''); } }).catch(cause => { if (active) { setLoaded(null); setError(cause instanceof Error ? cause.message : 'Could not load profile.'); } });
    return () => { active = false; };
  }, [refreshProfile]));
  if (!loaded) return <ProfileLayout title="Edit profile"><View style={styles.cardBody}><Text style={styles.label}>{error || 'Loading profile…'}</Text>{!!error && <Pressable accessibilityRole="button" onPress={onRetry} style={styles.removePhoto}><Text style={styles.removeText}>Try again</Text></Pressable>}</View></ProfileLayout>;
  return <ProfileEditor initialProfile={loaded} />;
}
function ProfileEditor({ initialProfile }: { initialProfile: LocalProfile }) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const { accountStatus, persistProfile, refreshProfile } = useLocalProfile();
  const [draft, setDraft] = useState(initialProfile);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<ProfilePhotoChange>(undefined);
  const [saving, setSaving] = useState(false), [mustReload, setMustReload] = useState(false);
  const pending = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [picking, setPicking] = useState(false);
  const pickerOpen = useRef(false);


  async function pickPhoto() {
    if (pickerOpen.current || pending.current || mustReload) return;
    pickerOpen.current = true;
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, base64: true });
      if (!mounted.current) return;
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0], base64 = asset.base64;
        if (!base64) { setError('Could not read this photo.'); return; }
        const contentType = base64.startsWith('/9j/') ? 'image/jpeg' : base64.startsWith('iVBOR') ? 'image/png' : base64.startsWith('UklGR') ? 'image/webp' : null;
        if (!contentType) { setError('Choose a JPEG, PNG or WebP photo.'); return; }
        if (atob(base64).length > 2 * 1024 * 1024) { setError('Choose a photo smaller than 2 MB.'); return; }
        setDraft(current => ({ ...current, avatarUri: asset.uri })); setPhoto({ base64, contentType }); setError('');
      }
    } catch {
      if (mounted.current) showToast('error', 'Couldn’t open photo', 'Please try choosing a photo again.');
    } finally {
      pickerOpen.current = false;
      if (mounted.current) setPicking(false);
    }
  }

  async function save() {
    if (pending.current || picking || mustReload) return;
    if (!draft.displayName.trim()) { setError('Please enter a display name.'); return; }
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(draft.username.trim())) { setError('Use 3–30 letters, numbers or underscores for your username.'); return; }
    if (draft.genres.length > 20) { setError('Choose up to 20 music preferences.'); return; }
    pending.current = true; setSaving(true); setError('');
    try { await persistProfile(draft, photo); if (!mounted.current) return; goBackFromProfile(); showToast('success', 'Profile saved'); }
    catch (cause) {
      const latest = await refreshProfile().catch(() => null);
      if (!mounted.current) return;
      if (latest) { setDraft(latest); setPhoto(undefined); } else setMustReload(true);
      setError(cause instanceof Error ? cause.message : 'Could not save profile.');
    } finally { pending.current = false; if (mounted.current) setSaving(false); }
  }

  return <ProfileLayout title="Edit profile" backDisabled={saving || picking}>
    <ProfileHeader profile={draft} {...accountStatus} onPickPhoto={pickPhoto} picking={picking || saving || mustReload} />
    <View style={styles.cardBody}>
              {draft.avatarUri && <Pressable disabled={saving || picking || mustReload} onPress={() => { setDraft({ ...draft, avatarUri: null }); setPhoto(null); }} accessibilityRole="button" style={styles.removePhoto}><Text style={styles.removeText}>Remove photo</Text></Pressable>}
              <View style={styles.fields}>
                <View style={styles.field}>
                  <Text style={styles.label}>Display name</Text>
                  <TextInput editable={!saving && !picking && !mustReload} keyboardAppearance={colors.dark ? 'dark' : 'light'} value={draft.displayName} onChangeText={(displayName) => { setDraft({ ...draft, displayName }); setError(''); }} accessibilityLabel="Display name" maxLength={40} autoComplete="nickname" style={[styles.input, !!error && styles.invalid]} selectionColor={colors.primary} />
                  {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Username</Text>
                  <TextInput editable={!saving && !picking && !mustReload} keyboardAppearance={colors.dark ? 'dark' : 'light'} value={draft.username} onChangeText={(username) => setDraft({ ...draft, username })} accessibilityLabel="Username" placeholder="Choose a username" placeholderTextColor={colors.textSecondary} autoCapitalize="none" autoCorrect={false} maxLength={30} style={styles.input} selectionColor={colors.primary} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Bio</Text>
                  <TextInput editable={!saving && !picking && !mustReload} keyboardAppearance={colors.dark ? 'dark' : 'light'} value={draft.bio} onChangeText={(bio) => setDraft({ ...draft, bio })} accessibilityLabel="Bio" placeholder="A little about you and your music…" placeholderTextColor={colors.textSecondary} multiline maxLength={500} textAlignVertical="top" style={[styles.input, styles.bio]} selectionColor={colors.primary} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Location</Text>
                  <TextInput editable={!saving && !picking && !mustReload} keyboardAppearance={colors.dark ? 'dark' : 'light'} value={draft.location} onChangeText={(location) => setDraft({ ...draft, location })} accessibilityLabel="Location" placeholder="City (optional)" placeholderTextColor={colors.textSecondary} maxLength={100} style={styles.input} selectionColor={colors.primary} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Music preferences</Text>
                  <View style={styles.genres}>
                    {[...draft.genres, ...genreOptions].filter((genre, index, all) => all.findIndex(item => item.toLowerCase() === genre.toLowerCase()) === index).map((genre) => {
                      const selected = draft.genres.includes(genre);
                      return <Pressable key={genre} disabled={saving || picking || mustReload} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setDraft({ ...draft, genres: selected ? draft.genres.filter((item) => item !== genre) : [...draft.genres, genre] })} style={[styles.chip, selected && styles.selectedChip]}>
                        <Text style={[styles.chipText, selected && styles.selectedChipText]}>{genre}</Text>
                      </Pressable>;
                    })}
                  </View>
                </View>
              </View>
              {mustReload && <Pressable accessibilityRole="button" onPress={() => { void refreshProfile().then(latest => { setDraft(latest); setPhoto(undefined); setMustReload(false); setError(''); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not reload profile.')); }}><Text style={styles.removeText}>Reload profile</Text></Pressable>}
              <View style={{ marginTop: 24 }}><PrimaryButton disabled={saving || picking || mustReload} label={saving ? 'Saving…' : 'Save changes'} onPress={save} /></View>
    </View>
  </ProfileLayout>;
}
