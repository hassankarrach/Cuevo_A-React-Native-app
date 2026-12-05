import { useThemedStyles } from '../../theme/useThemedStyles';
import { useAppColors } from '../../theme/useAppColors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useRef, useState, type ComponentProps } from 'react';
import { Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useBilling } from '../../state/BillingContext';
import PaymentMethodList from '../subscriptions/PaymentMethodList';
import PrimaryButton from '../../components/PrimaryButton';
import { useSettings, type Visibility } from '../../state/SettingsContext';
import { showToast } from '../../utils/toast';
import ChangePasswordForm from './ChangePasswordForm';
import LinkedAccountsForm from './LinkedAccountsForm';
import UtilityPage from './UtilityPage';
import { settingsStyles as baseStyles } from './settingsStyles';

type Panel = 'password' | 'privacy' | 'accounts' | 'server' | 'payment';
export default function SettingsScreen() {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();

  const { privacy, savePrivacy, refreshPrivacy, serverAddress, saveServerAddress } = useSettings();
  const { methods } = useBilling();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [privacyDraft, setPrivacyDraft] = useState(privacy);
  const [address, setAddress] = useState(serverAddress);
  const [error, setError] = useState('');
  const [privacyLoading, setPrivacyLoading] = useState(false), [privacySaving, setPrivacySaving] = useState(false), [privacyFailed, setPrivacyFailed] = useState(false);
  const privacyPending = useRef(false);
  async function loadPrivacy() {
    if (privacyPending.current) return;
    privacyPending.current = true; setPrivacyLoading(true); setError('');
    try { const value = await refreshPrivacy(); setPrivacyDraft({ bio: value, location: value, genres: value }); setPrivacyFailed(false); }
    catch (cause) { setPrivacyFailed(true); setError(cause instanceof Error ? cause.message : 'Could not load privacy.'); }
    finally { privacyPending.current = false; setPrivacyLoading(false); }
  }
  async function persistPrivacy() {
    if (privacyPending.current || privacyFailed) return;
    privacyPending.current = true; setPrivacySaving(true); setError('');
    try { await savePrivacy(privacyDraft); setPanel(null); showToast('success', 'Privacy preferences saved'); }
    catch (cause) { setPrivacyFailed(true); setError(cause instanceof Error ? cause.message : 'Could not save privacy.'); }
    finally { privacyPending.current = false; setPrivacySaving(false); }
  }
  function toggle(next: Panel) {
    if (privacyPending.current) return;
    Keyboard.dismiss();
    if (next === 'privacy' && panel !== 'privacy') void loadPrivacy();
    setPanel(panel === next ? null : next);
    setPrivacyDraft(privacy); setAddress(serverAddress); setError('');
  }
  function saveAddress() {
    let normalized: string;
    try {
      const url = new URL(address.trim());
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) throw new Error();
      normalized = url.toString().replace(/\/$/, '');
    } catch { setError('Enter an HTTP or HTTPS server address without credentials, query parameters or a fragment.'); return; }
    saveServerAddress(normalized); Keyboard.dismiss(); setPanel(null); showToast('success', 'Server address saved');
  }
  const options: { value: Visibility; label: string }[] = [{ value: 'public', label: 'Everyone' }, { value: 'friends', label: 'Friends' }, { value: 'private', label: 'Only you' }];
  return <UtilityPage title="Settings">
    <View style={styles.section}><Text style={styles.sectionLabel}>ACCOUNT</Text><View style={styles.card}>
      <SettingsRow title="Edit profile" subtitle={'Name, photo, bio and music preferences'} icon="person-circle" onPress={() => router.push('/profile')} />
      <View style={styles.divider} />
      <SettingsRow title="Friends" subtitle={'Friends and incoming or outgoing requests'} icon="people" onPress={() => router.push('/friends')} />
      <View style={styles.divider} />
      <SettingsRow title="Change password" subtitle={'Update your account password'} icon="lock-closed" onPress={() => toggle('password')} expanded={panel === 'password'} />
      {panel === 'password' && <ChangePasswordForm />}
      <View style={styles.divider} />
      {Platform.OS !== 'web' && <SettingsRow title="Linked accounts" subtitle={'Manage Google sign-in'} icon="link" onPress={() => toggle('accounts')} expanded={panel === 'accounts'} />}
      {panel === 'accounts' && <LinkedAccountsForm />}
    </View></View>
    <View style={styles.section}><Text style={styles.sectionLabel}>BILLING</Text><View style={styles.card}>
      <SettingsRow title="Cuevo Plus" subtitle={'Explore your upgrade · 99 DH'} icon="sparkles" onPress={() => router.push('/subscription')} />
      <View style={styles.divider} />
      <SettingsRow title="Payment methods" subtitle={methods.length ? `${methods.length} saved ${methods.length === 1 ? 'card' : 'cards'}` : 'Add a card to your account'} icon="card" onPress={() => toggle('payment')} expanded={panel === 'payment'} />
      {panel === 'payment' && <View style={styles.form}>
        <PaymentMethodList removable />
        <PrimaryButton label="Add payment method" onPress={() => router.push('/payment')} />
      </View>}
    </View></View>
    <View style={styles.section}><Text style={styles.sectionLabel}>PRIVACY</Text><View style={styles.card}>
      <SettingsRow title="Profile visibility" subtitle={'Choose who sees your profile information'} icon="shield-checkmark" onPress={() => toggle('privacy')} expanded={panel === 'privacy'} />
      {panel === 'privacy' && <View style={styles.form}>
        <Text style={styles.note}>One visibility setting applies to your bio, location, music preferences and photo.</Text>
        {privacyLoading && <Text style={styles.note}>Loading privacy…</Text>}
        <View accessibilityRole="radiogroup" style={styles.choices}>{options.map(option => <Pressable key={option.value} disabled={privacyLoading || privacySaving || privacyFailed} onPress={() => setPrivacyDraft({ bio: option.value, location: option.value, genres: option.value })} accessibilityRole="radio" accessibilityLabel={`Profile information: ${option.label}`} accessibilityState={{ checked: privacyDraft.bio === option.value, disabled: privacyLoading || privacySaving || privacyFailed }} style={[styles.choice, privacyDraft.bio === option.value && styles.selected]}><Text style={styles.choiceText}>{option.label}</Text></Pressable>)}</View>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {privacyFailed && <Pressable accessibilityRole="button" onPress={() => { void loadPrivacy(); }}><Text style={styles.note}>Reload privacy</Text></Pressable>}
        <PrimaryButton disabled={privacyLoading || privacySaving || privacyFailed} label={privacySaving ? 'Saving…' : 'Save privacy'} onPress={() => { void persistPrivacy(); }} />
      </View>}
    </View></View>
    <View style={styles.section}><Text style={styles.sectionLabel}>CONNECTION</Text><View style={styles.card}>
      <SettingsRow title="Server address" subtitle={serverAddress || 'Configure the backend address'} icon="server" onPress={() => toggle('server')} expanded={panel === 'server'} />
      {panel === 'server' && <View style={styles.form}><Text style={styles.note}>Enter the server URL supplied for your environment.</Text><TextInput keyboardAppearance={colors.dark ? 'dark' : 'light'} value={address} onChangeText={text => { setAddress(text); setError(''); }} placeholder="https://api.example.com" accessibilityLabel="Server address" keyboardType="url" autoCapitalize="none" autoCorrect={false} style={styles.input} selectionColor={colors.primary} />{!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}<PrimaryButton label="Save address" onPress={saveAddress} /></View>}
    </View></View>
  </UtilityPage>;
}

function SettingsRow({ title, subtitle, icon, onPress, expanded }: { title: string; subtitle: string; icon: ComponentProps<typeof Ionicons>['name']; onPress: () => void; expanded?: boolean }) {
  const styles = useThemedStyles(baseStyles), colors = useAppColors();
  return <Pressable accessibilityRole="button" accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} style={styles.row}>
    <Ionicons name={icon} size={23} color={colors.text} accessible={false} />
    <View style={styles.rowCopy}><Text style={styles.heading}>{title}</Text><Text style={styles.note}>{subtitle}</Text></View>
    <Ionicons name={expanded ? 'chevron-up' : 'chevron-forward'} size={18} color={colors.textSecondary} accessible={false} />
  </Pressable>;
}
