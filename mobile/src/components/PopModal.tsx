import { createContext, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, Modal, type ModalProps, type ViewProps } from 'react-native';

const PopContext = createContext<Animated.Value | null>(null);

// Match the account menu's spring while keeping the backdrop stationary.
export default function PopModal({ visible = true, onShow, children, ...props }: ModalProps) {
  const [pop] = useState(() => new Animated.Value(0));
  const active = useRef(visible);
  useEffect(() => {
    active.current = visible;
    if (!visible) { pop.stopAnimation(); pop.setValue(0); }
    return () => { active.current = false; pop.stopAnimation(); };
  }, [visible, pop]);
  async function popIn() {
    const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled();
    if (!active.current) return;
    if (reduceMotion) pop.setValue(1);
    else Animated.spring(pop, { toValue: 1, stiffness: 340, damping: 25, mass: 0.8, useNativeDriver: true }).start();
  }
  return <Modal {...props} visible={visible} animationType="none" onShow={event => { void popIn(); onShow?.(event); }}>
    <PopContext.Provider value={pop}>{children}</PopContext.Provider>
  </Modal>;
}

export function PopModalPanel({ style, ...props }: ViewProps) {
  const pop = useContext(PopContext);
  const motion: ComponentProps<typeof Animated.View>['style'] = pop ? {
    transform: [
      { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
      { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
    ],
  } : undefined;
  return <Animated.View {...props} style={[style, motion]} />;
}
