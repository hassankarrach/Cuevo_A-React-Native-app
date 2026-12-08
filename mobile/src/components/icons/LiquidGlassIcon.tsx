import { useMemo } from 'react';
import { SvgXml } from 'react-native-svg';
import { liquidGlassGlyphs, type LiquidGlassName } from './liquidGlassGlyphs';

// Closest equivalents in the 100-icon MIT set. Keep labels on the surrounding
// controls so actions with similar glyphs remain distinguishable to screen readers.
const iconMap = {
  add: 'plus', 'add-circle': 'plus', 'add-circle-outline': 'plus',
  albums: 'music', alert: 'info', 'alert-circle': 'info',
  'arrow-back': 'back', 'arrow-forward': 'forward', 'arrow-up': 'upload-2',
  binoculars: 'binoculars', bluetooth: 'synchronize', bookmark: 'bookmark',
  briefcase: 'briefcase', calendar: 'calendar', camera: 'picture', card: 'box',
  'caret-down': 'expand-arrow', 'caret-up': 'expand-arrow',
  checkmark: 'checkmark', 'checkmark-circle': 'checked', 'checkmark-sharp': 'checkmark',
  'chevron-down': 'expand-arrow', 'chevron-forward': 'forward', 'chevron-up': 'expand-arrow',
  close: 'cancel', 'close-circle': 'cancel', 'close-sharp': 'cancel',
  code: 'document', create: 'edit', document: 'document', download: 'download',
  ellipse: 'uncheck-all', 'ellipsis-horizontal': 'menu', exit: 'exit',
  eye: 'visible', 'eye-off': 'visible', filter: 'settings', flash: 'idea',
  globe: 'domain', home: 'home', image: 'picture', images: 'picture',
  'gender-neutral-user': 'user', 'music-library': 'music',
  'full-moon': 'sun', 'ask-question': 'support',
  'information-circle': 'info', key: 'key', keypad: 'key', link: 'external-link',
  location: 'marker', 'lock-closed': 'lock', mail: 'email', menu: 'menu',
  'musical-note': 'music', 'musical-notes': 'music',
  notifications: 'appointment-reminders', 'notifications-off': 'no-synchronize',
  pause: 'no-synchronize', people: 'groups', 'people-circle': 'groups',
  person: 'user', 'person-add': 'add-user-male', 'person-circle': 'user',
  play: 'youtube-play', 'play-skip-forward': 'forward', radio: 'music',
  refresh: 'refresh', remove: 'delete-sign', repeat: 'restart', save: 'save',
  search: 'search', send: 'forward', server: 'domain', settings: 'settings',
  share: 'share', 'shield-checkmark': 'secured-letter', sparkles: 'star',
  star: 'star', 'stop-circle': 'shutdown', sun: 'sun', time: 'clock', toggle: 'synchronize',
  trash: 'trash', 'trash-outline': 'trash',
} as const satisfies Record<string, LiquidGlassName>;

export type LiquidGlassIconName = keyof typeof iconMap;
type Props = { name: LiquidGlassIconName; size?: number; color?: string; accessible?: boolean; accessibilityLabel?: string; testID?: string };

export default function LiquidGlassIcon({ name, size = 24, color = '#FF4D24', ...props }: Props) {
  const key = iconMap[name];
  if (!key) throw new Error(`Unmapped Liquid Glass icon: ${String(name)}`);
  const glyph = liquidGlassGlyphs[key];
  const xml = useMemo(() => glyph.replace(/#fff\b/g, color), [glyph, color]);
  return <SvgXml xml={xml} width={size} height={size} {...props} />;
}
