import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parseServerRoom, type ServerRoom } from '../../api/serverRooms';
import { useAuth } from '../../state/AuthContext';
import { useServerRooms } from '../../state/ServerRoomsContext';
import { useAppColors, type AppColors } from '../../theme/useAppColors';
import { fonts } from '../../theme/fonts';

/** Server rooms always reauthorize on open; no simulated queue or local mutations. */
export default function ServerRoomScreen({ id }: { id: string }) {
  const [version, setVersion] = useState(0);
  return <ServerRoomContent key={`${id}-${version}`} id={id} onRefresh={() => setVersion(value => value + 1)} />;
}
function ServerRoomContent({ id, onRefresh }: { id: string; onRefresh: () => void }) {
  const colors = useAppColors(), styles = makeStyles(colors);
  const { account, requestForAccount } = useAuth();
  const { observe, forget } = useServerRooms();
  const [room, setRoom] = useState<ServerRoom | null>(null);
  const [host, setHost] = useState('');
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    if (!account || typeof requestForAccount !== 'function') return;
    setRoom(null); setError(''); setHost('');
    void requestForAccount(account.id, `/api/v1/rooms/${id}`).then(async result => {
      if (!active) return;
      const data = parseServerRoom(result);
      if (data.id !== id) throw new Error('The room is unavailable.');
      observe(data); setRoom(data);
      if (data.hostAccountId === account.id) setHost('You');
      else {
        try { const profile = await requestForAccount(account.id, `/api/v1/profiles/${data.hostAccountId}`) as { displayName?: string }; if (active && typeof profile.displayName === 'string') setHost(profile.displayName); } catch { /* The room remains readable if host profile lookup fails. */ }
      }
    }).catch(cause => { if (active) { forget(id); setError(cause instanceof Error ? cause.message : 'The room is unavailable.'); } });
    return () => { active = false; };
  }, [id, account, requestForAccount, observe, forget]));
  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/rooms')}><Ionicons name="arrow-back" size={24} color={colors.text} /></Pressable>
      <Text style={styles.heading}>Room</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh room" style={styles.icon} onPress={onRefresh}><Ionicons name="refresh" size={23} color={colors.text} /></Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
      {!room && !error && <Text style={styles.body}>Loading room…</Text>}
      {room && <>
        <View style={styles.banner}><Text accessibilityRole="header" style={styles.title}>{room.name}</Text><View style={styles.metaRow}><Ionicons name={room.visibility === 'private' ? 'lock-closed' : 'globe'} size={18} color="#FFFFFF" /><Text style={styles.meta}>{room.visibility === 'private' ? 'Private' : 'Public'} · {room.status === 'ended' ? 'Ended' : 'Active'}</Text></View></View>
        {!!room.description && <Text style={styles.body}>{room.description}</Text>}
        {!!host && <Text style={styles.body}>Hosted by {host}</Text>}
        <View style={styles.summary}><Ionicons name="people" size={22} color={colors.primary} /><Text style={styles.body}>{room.participantsCount} {room.participantsCount === 1 ? 'participant' : 'participants'}</Text></View>
        <Text style={styles.body}>{room.viewerRole === 'host' ? 'You are the host.' : room.viewerRole === 'member' ? 'You have joined this room.' : 'You are viewing this room.'}</Text>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
const makeStyles = (colors: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas }, header: { paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  heading: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text }, content: { padding: 24, gap: 20 },
  banner: { padding: 24, borderRadius: 26, backgroundColor: colors.primary, backgroundImage: 'linear-gradient(145deg, #FF8658 0%, #FF4D24 80%)', gap: 14 },
  title: { fontFamily: fonts.semibold, fontSize: 27, color: '#FFFFFF' }, metaRow: { flexDirection: 'row', gap: 7, alignItems: 'center' }, meta: { fontFamily: fonts.medium, fontSize: 13, color: '#FFFFFF' },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.text }, summary: { flexDirection: 'row', gap: 10, alignItems: 'center' },
});
