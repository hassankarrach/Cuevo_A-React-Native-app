import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import LottieView from 'lottie-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { BlurTargetView } from 'expo-blur';
import { Image, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import welcomeAnimation from '../../../assets/animations/cuevo-welcome.json';
import type { RegistrationChallenge } from '../../api/registration';
import { loadPendingRegistration, savePendingRegistration } from '../../storage/pendingRegistration';
import { useAuth } from '../../state/AuthContext';
import AuthModal from '../auth/AuthModal';
import ForgotPasswordForm from '../auth/ForgotPasswordForm';
import ResetPasswordForm from '../auth/ResetPasswordForm';
import VerifyEmailForm from '../auth/VerifyEmailForm';
import SignUpForm from '../auth/SignUpForm';
import ProfileForm from '../auth/ProfileForm';
import { NotificationPermissionForm } from '../notifications/NotificationPermissionScreen';
import LoginForm from '../login/components/LoginForm';
import IllustrationEdgeBlur from './components/IllustrationEdgeBlur';
import WelcomeBackground from './components/WelcomeBackground';
import WelcomeContent, { WelcomeLogin } from './components/WelcomeContent';
import WelcomePrimaryButton from './components/WelcomePrimaryButton';
import WelcomeBrand from './components/WelcomeBrand';
import WelcomeCharacters from './components/WelcomeCharacters';
import PrimaryButton from '../../components/PrimaryButton';

export default function WelcomeScreen() {
  const { account } = useAuth();
  const { width, height } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const wideWeb = web && width >= 768;
  const artworkWidth = wideWeb ? Math.min(width * 0.42, 510) : Math.min(width - 48, 330);
  const swipeBlurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const insets = useSafeAreaInsets();
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'verify' | 'profile' | 'forgot' | 'reset' | 'notifications' | null>(account && !account.profileCompleted ? 'profile' : null);
  const [registration, setRegistration] = useState<RegistrationChallenge | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [registrationVerified, setRegistrationVerified] = useState(false);
  const [restoringRegistration, setRestoringRegistration] = useState(true);
  useEffect(() => {
    let active = true;
    const restore = account ? savePendingRegistration(null).then(() => null) : loadPendingRegistration();
    void restore.then(challenge => {
      if (!active) return;
      setRegistration(challenge);
      if (challenge) setAuthMode('verify');
      else if (account && !account.profileCompleted) setAuthMode('profile');
    }).catch(() => undefined).finally(() => { if (active) setRestoringRegistration(false); });
    return () => { active = false; };
  }, [account]);
  function continueVerification(challenge: RegistrationChallenge) {
    setRegistrationVerified(false);
    setRegistration(challenge);
    void savePendingRegistration(challenge).catch(() => undefined);
    setAuthMode('verify');
  }

  const [resetChallenge, setResetChallenge] = useState({ email: '', resendAt: 0 });
  const titles = { login: 'Log in', signup: 'Create an account', verify: 'Verify your email', profile: 'Your profile', forgot: 'Forgot password', reset: 'Reset password', notifications: 'Stay in the loop' };
  const finishAccountSetup = useCallback(() => {
    router.push('/introduction');
  }, []);
  function goBack() {
    if (authMode === 'notifications') { setAuthMode('profile'); return; }
    if (authMode === 'forgot') setAuthMode('login');
    else if (authMode === 'reset') setAuthMode('forgot');
    else if (authMode === 'verify') { setLoginEmail(registration?.email ?? ''); if (registrationVerified) setRegistration(null); setAuthMode('login'); }
    else if (authMode === 'profile') setAuthMode('signup');
    else setAuthMode(null);
  }

  if (restoringRegistration) return null;

  if (account?.profileCompleted && authMode !== 'profile' && authMode !== 'notifications') return <Redirect href="/home" />;

  return (
    <View style={styles.container}>
      <BlurTargetView ref={swipeBlurTarget} pointerEvents="none" style={StyleSheet.absoluteFill}><WelcomeBackground /></BlurTargetView>
      {web ? <ScrollView style={styles.container} contentContainerStyle={[styles.webScroll, { minHeight: height }]} accessibilityElementsHidden={authMode !== null}>
        <View style={[styles.webIntro, wideWeb && styles.webIntroWide]}>
          <View style={[styles.webCopy, wideWeb && styles.webCopyWide]}>
            <WelcomeBrand />
            <WelcomeContent />
            <View style={styles.webActions}>
              <PrimaryButton label="Get started" onPress={() => setAuthMode(account ? 'profile' : registration ? 'verify' : 'signup')} />
              <WelcomeLogin onLoginPress={() => setAuthMode('login')} />
            </View>
          </View>
          <Image source={require('../../../assets/illustrations/cuevo-welcome-art.png')} style={{ width: artworkWidth, height: artworkWidth * 1312 / 1199 }} resizeMode="contain" accessible={false} />
        </View>
      </ScrollView> : <SafeAreaView style={styles.container} accessibilityElementsHidden={authMode !== null} importantForAccessibility={authMode !== null ? 'no-hide-descendants' : 'auto'}>
        <StatusBar style="dark" />
        <View style={styles.brandSpace} />
        <WelcomeContent />
        <View style={styles.hero} accessible={false} accessibilityElementsHidden>
          <View style={styles.artworkClip}>
            <WelcomeCharacters />
            <IllustrationEdgeBlur />
          </View>
          <LottieView
            source={welcomeAnimation}
            autoPlay
            loop
            resizeMode="contain"
            style={styles.animation}
          />
        </View>
        <View style={styles.actions}>
          <WelcomePrimaryButton blurTarget={swipeBlurTarget} onPress={() => setAuthMode(account ? 'profile' : registration ? 'verify' : 'signup')} />
          <WelcomeLogin onLoginPress={() => setAuthMode('login')} />
        </View>
      </SafeAreaView>}
      <AuthModal visible={authMode !== null} scrollEnabled
        progress={authMode === 'verify' ? 33 : authMode === 'profile' ? 67 : authMode === 'notifications' ? 100 : undefined}
        title={authMode ? titles[authMode] : ''}
        onClose={() => { if (registrationVerified) setRegistration(null); setAuthMode(null); }}
        onBack={goBack}>
        {authMode === 'login' && <LoginForm onVerificationRequired={continueVerification} initialEmail={loginEmail} onSignUp={() => setAuthMode('signup')} onForgotPassword={() => setAuthMode('forgot')} />}
        {authMode === 'signup' && <SignUpForm initialEmail={registration?.email} onLogin={() => setAuthMode('login')} onContinue={continueVerification} />}
        {authMode === 'verify' && registration && <VerifyEmailForm challenge={registration} onChallengeChange={challenge => { setRegistration(challenge); void savePendingRegistration(challenge).catch(() => undefined); }} onVerificationComplete={() => { setRegistrationVerified(true); void savePendingRegistration(null).catch(() => undefined); }} onVerified={() => { setLoginEmail(registration.email); setRegistration(null); setAuthMode('login'); }} />}
        {authMode === 'forgot' && <ForgotPasswordForm initialEmail={resetChallenge.email} resendAt={resetChallenge.resendAt} onRequested={(email, resendAt) => setResetChallenge({ email, resendAt })} onLogin={() => setAuthMode('login')} onReset={() => setAuthMode('reset')} />}
        {authMode === 'reset' && <ResetPasswordForm email={resetChallenge.email} resendAt={resetChallenge.resendAt} onRequested={(email, resendAt) => setResetChallenge({ email, resendAt })} onLogin={() => { setLoginEmail(resetChallenge.email); setResetChallenge({ email: '', resendAt: 0 }); setAuthMode('login'); }} />}
        {authMode === 'profile' && <ProfileForm onExplore={() => { if (web) router.replace('/home'); else setAuthMode('notifications'); }} />}
        {authMode === 'notifications' && <NotificationPermissionForm onContinue={finishAccountSetup} />}
      </AuthModal>
      {!web && <View pointerEvents="none" style={[styles.brandOverlay, { top: insets.top }]}>
        <WelcomeBrand />
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webScroll: { justifyContent: 'center', padding: 24 },
  webIntro: { width: '100%', alignItems: 'center', gap: 20 },
  webIntroWide: { flexDirection: 'row', justifyContent: 'center', gap: 36 },
  webCopy: { width: '100%', maxWidth: 390, gap: 10 },
  webCopyWide: { flexShrink: 1 },
  webActions: { alignSelf: 'center', width: '100%', maxWidth: 300, paddingTop: 16 },
  brandSpace: { height: 79.26 },
  brandOverlay: { position: 'absolute', left: 0, right: 0, zIndex: 20 },
  hero: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  artworkClip: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  actions: {
    paddingHorizontal: 28,
    paddingBottom: 8,
  },
  animation: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    // Match the Lottie canvas so contain mode fills the width.
    aspectRatio: 480 / 720,
    // X: positive moves right; negative moves left.
    // Y: positive moves down; negative moves up, beyond the hero if needed.
    transform: [{ translateX: 0 }, { translateY: 50 }],
  },
});
