import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { ApiError } from '../../api/client';
import { isDiscoveryId, lookupNearbyRoom, type NearbyRoom, type RoomRequest } from '../../api/roomLifecycle';

const scanSeconds = 8;
const maxLookups = 6;
const broadcastName = 'Cuevo';

async function requestBluetoothPermission() {
  const permissions = PermissionsAndroid.PERMISSIONS;
  if (Number(Platform.Version) < 31) {
    return await PermissionsAndroid.request(permissions.ACCESS_FINE_LOCATION) === PermissionsAndroid.RESULTS.GRANTED;
  }
  const result = await PermissionsAndroid.requestMultiple([permissions.BLUETOOTH_SCAN, permissions.BLUETOOTH_CONNECT]);
  return result[permissions.BLUETOOTH_SCAN] === PermissionsAndroid.RESULTS.GRANTED
    && result[permissions.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED;
}

export function useNearbyScan(request: RoomRequest) {
  const [phase, setPhase] = useState<'idle' | 'searching' | 'lookingUp' | 'paused' | 'results'>('idle');
  const [rooms, setRooms] = useState<NearbyRoom[]>([]);
  const [error, setError] = useState('');
  const cancelScan = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    if (!cancelScan.current) return;
    cancelScan.current();
    cancelScan.current = null;
    setPhase('paused');
  }, []);

  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'background') stop(); });
    return () => { subscription.remove(); stop(); };
  }, [stop]));

  async function start() {
    if (cancelScan.current) return;
    setError('');
    setRooms([]);
    if (Platform.OS !== 'android' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
      setError('Nearby scanning requires the Cuevo Android APK on a Bluetooth-capable phone.');
      return;
    }

    let active = true;
    let cancelRadio = () => {};
    cancelScan.current = () => { active = false; cancelRadio(); };
    setPhase('searching');
    try {
      const granted = await requestBluetoothPermission();
      if (!active) return;
      if (!granted) throw new Error('Allow Nearby devices in Android settings to scan for rooms.');
      const { default: bluetooth, BleState } = await import('react-native-ble-manager');
      if (!active) return;
      await bluetooth.start({ showAlert: false, logLevel: 'none' });
      if (!active) return;
      const state = await bluetooth.checkState();
      if (!active) return;
      if (state === BleState.Off) throw new Error('Turn on Bluetooth, then scan again.');
      if (state !== BleState.On) throw new Error('Bluetooth is unavailable. Check your phone settings and try again.');

      const identifiers = new Set<string>();
      await new Promise<void>((resolve, reject) => {
        const found = bluetooth.onDiscoverPeripheral(({ advertising }) => {
          if (advertising.localName !== broadcastName) return;
          for (const identifier of advertising.serviceUUIDs ?? []) {
            if (identifiers.size >= maxLookups) break;
            if (isDiscoveryId(identifier)) identifiers.add(identifier.toLowerCase());
          }
        });
        const stopped = bluetooth.onStopScan(({ status }) => {
          cleanup();
          if (status === 0 || status === 10) resolve();
          else reject(new Error('Bluetooth scanning stopped unexpectedly. Try again.'));
        });
        const radioChanged = bluetooth.onDidUpdateState(({ state }) => {
          if (state !== BleState.On) {
            cleanup();
            void bluetooth.stopScan().catch(() => undefined);
            reject(new Error('Bluetooth became unavailable. Turn it on and scan again.'));
          }
        });
        const timer = setTimeout(() => {
          cleanup();
          void bluetooth.stopScan().catch(() => undefined);
          resolve();
        }, (scanSeconds + 2) * 1000);
        function cleanup() {
          clearTimeout(timer);
          found.remove();
          stopped.remove();
          radioChanged.remove();
          cancelRadio = () => {};
        }
        cancelRadio = () => {
          cleanup();
          void bluetooth.stopScan().catch(() => undefined);
          resolve();
        };
        void bluetooth.scan({ seconds: scanSeconds }).catch(() => {
          cleanup();
          reject(new Error('Could not start Bluetooth scanning. Try again.'));
        });
      });
      if (!active) return;

      setPhase('lookingUp');
      const resolved = new Map<string, NearbyRoom>();
      for (const identifier of identifiers) {
        try {
          const room = await lookupNearbyRoom(request, identifier);
          if (!active) return;
          resolved.set(room.id, room);
          setRooms([...resolved.values()]);
        } catch (cause) {
          if (!active) return;
          if (cause instanceof ApiError && cause.status === 404) continue;
          throw new Error(cause instanceof ApiError && cause.status === 429
            ? 'Too many room lookups. Wait a moment and scan again.'
            : 'Could not look up nearby rooms. Check your connection and try again.');
        }
      }
      setPhase('results');
    } catch (cause) {
      if (!active) return;
      setError(cause instanceof Error ? cause.message : 'Could not scan for nearby rooms.');
      setPhase('results');
    } finally {
      if (active) cancelScan.current = null;
    }
  }

  return { phase, rooms, error, start, stop };
}
