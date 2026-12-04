import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PopModal, { PopModalPanel } from '../../../components/PopModal';
import ModalSurface from '../../../components/ModalSurface';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { useAppColors } from '../../../theme/useAppColors';
import { colors } from '../../../theme/colors';
import { fonts } from '../../../theme/fonts';

export const playlistSortOptions = [
  { value: 'default', label: 'Default order' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'songs-desc', label: 'Most songs' },
  { value: 'songs-asc', label: 'Fewest songs' },
] as const;
export type PlaylistSort = typeof playlistSortOptions[number]['value'];
export type PlaylistVisibility = 'all' | 'public' | 'private';
const visibilityOptions: { value: PlaylistVisibility; label: string }[] = [
  { value: 'all', label: 'All playlists' }, { value: 'public', label: 'Public' }, { value: 'private', label: 'Private' },
];
export default function PlaylistFilters({ visible, onClose, sort, setSort, visibility, setVisibility }: {
  visible: boolean; onClose: () => void; sort: PlaylistSort; setSort: (value: PlaylistSort) => void;
  visibility: PlaylistVisibility; setVisibility: (value: PlaylistVisibility) => void;
}) {
  const styles = useThemedStyles(baseStyles), colors = useAppColors(), insets = useSafeAreaInsets();
  const [sortOpen, setSortOpen] = useState(false);
  const close = () => { setSortOpen(false); onClose(); };
  return (
    <PopModal visible={visible} transparent onRequestClose={close}>
      <View style={[styles.overlay, { paddingTop: Math.max(insets.top, 24), paddingBottom: Math.max(insets.bottom, 24) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Dismiss filters" />
        <PopModalPanel style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={close}>
        <ModalSurface />
          <View style={styles.modalHeader}><Text accessibilityRole="header" style={styles.modalTitle}>Filter playlists</Text><Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close filters" style={styles.filterButton}><Ionicons name="close" size={24} color={colors.textSecondary} /></Pressable></View>
          <ScrollView>
            <Text accessibilityRole="header" style={styles.sectionLabel}>Sort by</Text>
            <Pressable onPress={() => setSortOpen(open => !open)} accessibilityRole="button" accessibilityLabel={`Sort by, ${playlistSortOptions.find(item => item.value === sort)?.label}`} accessibilityState={{ expanded: sortOpen }} style={styles.sortDropdown}>
              <Text style={styles.optionText}>{playlistSortOptions.find(item => item.value === sort)?.label}</Text>
              <Ionicons name={sortOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} accessible={false} />
            </Pressable>
            {sortOpen && <View style={styles.sortMenu}>
              {playlistSortOptions.map(item => <Pressable key={item.value} onPress={() => { setSort(item.value); setSortOpen(false); }} accessibilityRole="radio" accessibilityState={{ checked: sort === item.value }} style={[styles.option, sort === item.value && styles.selected]}>
                <Text style={styles.optionText}>{item.label}</Text>
                {sort === item.value && <Ionicons name="checkmark" size={20} color={colors.primary} accessible={false} />}
              </Pressable>)}
            </View>}
            <Text accessibilityRole="header" style={styles.sectionLabel}>Visibility</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.visibilityPills}>
              {visibilityOptions.map(item => <Pressable key={item.value} onPress={() => setVisibility(item.value)} accessibilityRole="radio" accessibilityState={{ checked: visibility === item.value }} style={[styles.visibilityPill, visibility === item.value && styles.visibilityPillSelected]}>
                <Text style={[styles.visibilityText, visibility === item.value && styles.visibilityTextSelected]}>{item.label}</Text>
                {visibility === item.value && <Ionicons name="checkmark" size={16} color="#FFFFFF" accessible={false} />}
              </Pressable>)}
            </ScrollView>
            <Pressable onPress={() => { setSort('default'); setVisibility('all'); setSortOpen(false); }} accessibilityRole="button" style={styles.reset}><Text style={styles.resetText}>Reset filters</Text></Pressable>
            <Pressable onPress={close} accessibilityRole="button" style={styles.done}><Text style={styles.doneText}>Show playlists</Text></Pressable>
          </ScrollView>
        </PopModalPanel>
      </View>
    </PopModal>
  );
}
const baseStyles = StyleSheet.create({
  filterButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(35,27,24,0.3)' },
  sheet: { backgroundColor: 'transparent', borderRadius: 28, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  modalTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 23, color: colors.text },
  sortDropdown: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: '#D1CBC5', borderRadius: 14, backgroundColor: '#FFFFFF' },
  sortMenu: { marginTop: 6, padding: 4, borderRadius: 16, borderWidth: 1, borderColor: '#EEEAE4', backgroundColor: '#FFFFFF' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 12, borderRadius: 16, marginBottom: 6 },
  sectionLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary, marginTop: 12, marginBottom: 8 },
  visibilityPills: { gap: 8, paddingVertical: 4 },
  visibilityPill: { minHeight: 44, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 22, backgroundColor: '#F1EEEA' },
  visibilityPillSelected: { backgroundColor: colors.text },
  visibilityText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  visibilityTextSelected: { color: '#FFFFFF' },
  done: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primary },
  doneText: { fontFamily: fonts.semibold, fontSize: 15, color: '#FFFFFF' },
  selected: { backgroundColor: '#FFF0E5' },
  optionText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  reset: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  resetText: { fontFamily: fonts.medium, fontSize: 13, color: colors.primary },
});
