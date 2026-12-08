import { ThemeProvider } from '../theme/ThemeContext';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Stack } from 'expo-router';
import { ServerRoomsProvider } from '../state/ServerRoomsContext';
import { MockRoomsProvider } from '../state/MockRoomsContext';
import { PlaylistsProvider } from '../state/PlaylistsContext';
import { BillingProvider } from '../state/BillingContext';
import { SettingsProvider } from '../state/SettingsContext';
import { NotificationsProvider } from '../state/NotificationsContext';
import { AccountEvents } from '../state/AccountEvents';
import { FriendshipsProvider } from '../state/FriendshipsContext';
import { ProfileProvider } from '../state/ProfileContext';
import { ToastViewport } from '../components/AppToast';
import AndroidNavigationBar from '../components/AndroidNavigationBar';
import { fontAssets } from '../theme/fonts';
import { AuthProvider, useAuth } from '../state/AuthContext';
import SessionGate from '../components/SessionGate';
import ActionAlerts from '../components/ActionAlerts';
import { useAppColors } from '../theme/useAppColors';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (fontError) throw fontError;
  if (!fontsLoaded) return null;

  return (
    <ThemeProvider><SafeAreaProvider>
      <AndroidNavigationBar />
      <ToastViewport>
        <AuthProvider><SessionGate><ActionAlerts><AccountProviders /></ActionAlerts></SessionGate></AuthProvider>
      </ToastViewport>
    </SafeAreaProvider></ThemeProvider>
  );
}

function AccountProviders() {
  const { account } = useAuth();
  const colors = useAppColors();
  const routes = <Stack screenOptions={{ headerShown: false }} />;
  return <SettingsProvider key={account?.id ?? 'signed-out'}><BillingProvider><ProfileProvider><FriendshipsProvider>
    <ServerRoomsProvider><MockRoomsProvider><PlaylistsProvider><NotificationsProvider>
      <AccountEvents />
      {Platform.OS === 'web' ? <View style={[styles.webCanvas, { backgroundColor: colors.canvas }]}><View style={styles.webContent}>{routes}</View></View> : routes}
    </NotificationsProvider></PlaylistsProvider></MockRoomsProvider></ServerRoomsProvider>
  </FriendshipsProvider></ProfileProvider></BillingProvider></SettingsProvider>;
}

const styles = StyleSheet.create({
  webCanvas: { flex: 1, alignItems: 'center' },
  webContent: { flex: 1, width: '100%', maxWidth: 1160 },
});
