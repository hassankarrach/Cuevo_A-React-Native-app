import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View, type AlertButton } from 'react-native';
import { colors } from '../theme/colors';
import { fonts } from '../theme/fonts';

type ShowAlert = (title: string, message: string, buttons: AlertButton[]) => void;
const AlertContext = createContext<ShowAlert>((title, message, buttons) => Alert.alert(title, message, buttons));

export function useActionAlert() {
  return useContext(AlertContext);
}

export default function ActionAlerts({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{ title: string; message: string; buttons: AlertButton[] }>();
  const show = useCallback<ShowAlert>((title, message, buttons) => {
    setPending({ title, message, buttons });
  }, []);
  if (Platform.OS !== 'web') return children;

  return <AlertContext.Provider value={show}>
    {children}
    {pending && <Modal transparent visible onRequestClose={() => setPending(undefined)}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>{pending.title}</Text>
          {!!pending.message && <Text style={styles.message}>{pending.message}</Text>}
          <View style={styles.actions}>
            {pending.buttons.map(button => <Pressable key={button.text} accessibilityRole="button" style={[styles.button, button.style === 'destructive' && styles.destructive]} onPress={() => {
              setPending(undefined);
              button.onPress?.();
            }}>
              <Text style={[styles.label, button.style === 'destructive' && styles.destructiveLabel]}>{button.text}</Text>
            </Pressable>)}
          </View>
        </View>
      </View>
    </Modal>}
  </AlertContext.Provider>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(35,27,24,0.42)' },
  card: { width: '100%', maxWidth: 480, gap: 14, padding: 24, borderRadius: 24, backgroundColor: '#FFFCF8' },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 22 },
  message: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FFECE0' },
  destructive: { backgroundColor: '#A72D20' },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  destructiveLabel: { color: '#FFF' },
});
