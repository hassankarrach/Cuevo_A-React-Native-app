import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useAppColors } from '../../theme/useAppColors';
import UtilityPage from '../settings/UtilityPage';

type Props = {
  title: string;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  skeleton: ReactNode;
  emptyMessage?: string;
  children: ReactNode;
};

export default function CollectionPage({ title, loading, error, refresh, skeleton, emptyMessage, children }: Props) {
  const colors = useAppColors();
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  return <UtilityPage title={title}>
    {!!error && <Pressable accessibilityRole="button" onPress={() => { void refresh(); }}>
      <Text style={{ color: colors.text }}>{error} Tap to retry.</Text>
    </Pressable>}
    {loading ? skeleton : emptyMessage
      ? !error && <Text style={{ color: colors.textSecondary }}>{emptyMessage}</Text>
      : children}
  </UtilityPage>;
}
