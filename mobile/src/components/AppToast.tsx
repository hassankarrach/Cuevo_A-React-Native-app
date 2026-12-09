import { useThemedStyles } from "../theme/useThemedStyles";
import { useAppColors } from "../theme/useAppColors";
import FontAwesome6 from "@expo/vector-icons/FontAwesome6";
import {
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Toast, { type ToastConfig } from "react-native-toast-message";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";
import type { AppToastType } from "../utils/toast";

export function ToastViewport({
  children,
  active = true,
}: {
  children: ReactNode;
  active?: boolean;
}) {
  return (
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>{children}</View>
        {active && <AppToast />}
      </View>
  );
}

const appearances = {
  success: {
    color: colors.primary,
  },
  error: {
    color: "#C5392A",
  },
  info: {
    color: "#B47A00",
  },
} as const;

function ToastCard({
  type,
  title,
  message,
}: {
  type: AppToastType;
  title?: string;
  message?: string;
}) {
  const styles = useThemedStyles(baseStyles);
  const appColors = useAppColors();
  const appearance = appearances[type];
  const variantColor = appColors.dark
    ? { success: '#FF805F', error: '#FF927B', info: '#FFD05A' }[type]
    : appearance.color;
  return (
    <View style={styles.card}>
      <View style={styles.surface}>
        <View style={[styles.icon, { backgroundColor: appColors.dark ? '#303030' : '#FFFFFF' }]}>
          {type === "success" ? (
            <FontAwesome6 name="check" size={31} color={variantColor} solid accessible={false} />
          ) : type === "error" ? (
            <FontAwesome6 name="xmark" size={31} color={variantColor} solid accessible={false} />
          ) : (
            <FontAwesome6 name="lightbulb" size={31} color={variantColor} solid accessible={false} />
          )}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: variantColor }]}>{title}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}
        </View>
        <Pressable onPress={() => Toast.hide()} accessibilityRole="button" accessibilityLabel="Dismiss toast" style={styles.close}>
          <FontAwesome6 name="xmark" size={16} color={appColors.textSecondary} solid accessible={false} />
        </Pressable>
      </View>
    </View>
  );
}
const config: ToastConfig = {
  success: ({ text1, text2 }) => (
    <ToastCard type="success" title={text1} message={text2} />
  ),
  error: ({ text1, text2 }) => (
    <ToastCard type="error" title={text1} message={text2} />
  ),
  info: ({ text1, text2 }) => (
    <ToastCard type="info" title={text1} message={text2} />
  ),
};

// Native modals also mount this host so messages appear above their content.
export default function AppToast() {
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduceMotion(value);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return (
    <Toast
      config={config}
      topOffset={insets.top + 10}
      position="top"
      visibilityTime={3000}
      animationConfig={
        reduceMotion
          ? { type: "timing", duration: 0 }
          : { type: "spring", friction: 9, tension: 65 }
      }
    />
  );
}
const baseStyles = StyleSheet.create({
  card: {
    width: "90%",
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.95)",
    boxShadow: "0px 7px 24px rgba(40,47,57,0.12)",
  },
  surface: {
    minHeight: 75,
    borderRadius: 22.5,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: "#F7F4F0",
  },
  icon: { width: 60, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  copy: { flex: 1, minWidth: 0, gap: 3, justifyContent: "center", padding: 12, paddingRight: 36 },
  close: { position: 'absolute', right: 5, top: 4, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  message: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
});
