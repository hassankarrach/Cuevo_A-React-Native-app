import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import AccountBadges, { type AccountStatus } from '../../../components/AccountBadges';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';

export function ArtworkImage({ source, fallback }: { source: ImageSourcePropType; fallback: ImageSourcePropType }) {
  const styles = useThemedStyles(baseStyles);

  const [failed, setFailed] = useState(false);
  return <Image source={failed ? fallback : source} onError={() => setFailed(true)} style={styles.artwork} accessible={false} />;
}

export type SearchResultItem = { id: string; name: string; detail: string; type: 'room' | 'playlist' | 'song' | 'profile'; status?: AccountStatus };
const resultIcons = { room: 'radio', playlist: 'albums', song: 'musical-note', profile: 'person' } as const;
export default function SearchResultRow({ item, artwork, onPress }: { item: SearchResultItem; artwork: ReactNode; onPress: () => void }) {
  const styles = useThemedStyles(baseStyles);
  const card = item.type === 'song' || item.type === 'profile';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.type}${item.type === 'profile' ? `${item.status?.verified ? ', verified' : ''}${item.status?.subscriptionActive ? ', Cuevo Plus subscriber' : ''}` : ''}`} style={[styles.result, card && baseStyles.card]} onPress={onPress}>
    <View style={styles.artworkContainer}>{artwork}<View style={styles.typeBadge}><Ionicons name={resultIcons[item.type]} size={12} color="#777777" accessible={false} /></View></View>
    <View style={styles.resultText}><View style={styles.nameRow}><Text numberOfLines={1} style={[styles.name, card && baseStyles.cardName]}>{item.name}</Text>{item.type === 'profile' && <AccountBadges {...item.status} size={16} />}</View><Text style={[styles.kind, card && baseStyles.cardDetail]}>{item.detail}</Text></View>
  </Pressable>;
}
const baseStyles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3E0DC', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
  cardName: { color: '#241F1B' },
  cardDetail: { color: '#6B6560' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  artworkContainer: { width: 46, height: 46 },
  artwork: { width: 46, height: 46, borderRadius: 9, backgroundColor: '#F1EEEA' },
  typeBadge: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: '#EEEEEE', borderWidth: 2, borderColor: '#FFFCF8', alignItems: 'center', justifyContent: 'center' },
  resultText: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  kind: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
});
