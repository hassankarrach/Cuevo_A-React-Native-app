import { useTheme } from '../../../theme/ThemeContext';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { useAppColors } from '../../../theme/useAppColors';
import ModalSurface from '../../../components/ModalSurface';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';
import { useAuth } from '../../../state/AuthContext';
import { showToast } from '../../../utils/toast';
import { clearOfflineAccount } from '../../../storage/offlinePlaylists';
type Icon = ComponentProps<typeof Ionicons>['name'];
const logoutRed = '#FF0000';

export default function AccountMenuModal({ visible, top, onClose }: { visible: boolean; top: number; onClose: () => void }) {
  const styles = useThemedStyles(baseStyles);
  const colors = useAppColors();
  const { toggleTheme } = useTheme();
  const { account, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    onClose();
    if (account) await clearOfflineAccount(account.id).catch(() => showToast('error', 'Offline data could not be cleared'));
    try { await logout(); }
    catch { showToast('error', 'Couldn’t confirm logout', 'Please check your connection.'); }
    finally { setLoggingOut(false); }
  }

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [pop] = useState(() => new Animated.Value(0));
  const isVisible = useRef(visible);
  useEffect(() => {
    isVisible.current = visible;
    if (!visible) { pop.stopAnimation(); pop.setValue(0); }
    return () => pop.stopAnimation();
  }, [visible, pop]);
  async function popIn() {
    const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled();
    if (!isVisible.current) return;
    if (reduceMotion) pop.setValue(1);
    else Animated.spring(pop, { toValue: 1, stiffness: 340, damping: 25, mass: 0.8, useNativeDriver: true }).start();
  }
  function navigate(path: '/profile' | '/settings' | '/help' | '/my-rooms' | '/my-playlists') { onClose(); router.push(path); }
  function item(label: string, icon: Icon, onPress: () => void, danger = false) {
    return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={danger ? logoutRed : colors.primary} accessible={false} />
      <Text style={[styles.itemText, danger && styles.dangerText, danger && { color: logoutRed }]}>{label}</Text>
    </Pressable>;
  }
  const panelTop = Math.min(top, insets.top + 85);
  return <Modal visible={visible} transparent animationType="none" onShow={popIn} onRequestClose={onClose}>
    <View style={styles.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Dismiss account menu" />
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.panel, { top: panelTop, width: width - 36, maxHeight: Math.max(180, Math.min(560, height - panelTop - insets.bottom - 20)), transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }, { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
        <ModalSurface solid radius={23} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          {item('Profile', 'person-circle', () => navigate('/profile'))}
          {item('My rooms', 'pulse', () => navigate('/my-rooms'))}
          {item('My playlists', 'albums', () => navigate('/my-playlists'))}
          {item('Settings', 'settings', () => navigate('/settings'))}
          {item(colors.dark ? 'Switch to light mode' : 'Switch to dark mode', colors.dark ? 'sunny-outline' : 'moon-outline', toggleTheme)}
          {item('Help & about', 'help-circle', () => navigate('/help'))}
          <Svg width="100%" height={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Defs><LinearGradient id="logout-divider" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#DCD8D3" stopOpacity={0} />
              <Stop offset="50%" stopColor="#DCD8D3" stopOpacity={1} />
              <Stop offset="100%" stopColor="#DCD8D3" stopOpacity={0} />
            </LinearGradient></Defs>
            <Rect x={0} y={0} width="100%" height={1} fill="url(#logout-divider)" />
          </Svg>
          {item('Log out', 'log-out', () => { void signOut(); }, true)}
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}
const baseStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(35,27,24,0.16)' },
  panel: { position: 'absolute', left: 18, borderRadius: 23, backgroundColor: 'transparent', borderWidth: 1, borderColor: 'transparent', boxShadow: '0px 12px 35px rgba(55,34,21,0.18)' },
  content: { padding: 8, paddingBottom: 12 },
  item: { minHeight: 52, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 16 },
  pressed: { backgroundColor: '#FFF4EC' },
  itemText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  dangerText: { fontFamily: fonts.semibold },
});
