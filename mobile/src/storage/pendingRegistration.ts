import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { RegistrationChallenge } from '../api/registration';

const key = 'cuevo.pending-registration.v1';
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';
let writes: Promise<void> = Promise.resolve();

export function parsePendingRegistration(raw: string | null, expectedApiUrl: string): RegistrationChallenge | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const challenge = value?.challenge;
    if (value?.apiUrl !== expectedApiUrl || !challenge
      || typeof challenge.email !== 'string' || !challenge.email.includes('@')
      || typeof challenge.maskedEmail !== 'string' || typeof challenge.challengeId !== 'string' || !challenge.challengeId
      || typeof challenge.expiresAt !== 'string' || !Number.isFinite(Date.parse(challenge.expiresAt))
      || typeof challenge.resendAvailableAt !== 'string' || !Number.isFinite(Date.parse(challenge.resendAvailableAt))) return null;
    // Only restore the allowlisted fields, never passwords or verification codes.
    return { email: challenge.email, maskedEmail: challenge.maskedEmail, challengeId: challenge.challengeId,
      expiresAt: challenge.expiresAt, resendAvailableAt: challenge.resendAvailableAt };
  } catch { return null; }
}

export async function loadPendingRegistration(): Promise<RegistrationChallenge | null> {
  if (Platform.OS === 'web') return null;
  await writes;
  return parsePendingRegistration(await SecureStore.getItemAsync(key), apiUrl);
}

export function savePendingRegistration(challenge: RegistrationChallenge | null): Promise<void> {
  const operation = writes.then(async () => {
    if (Platform.OS === 'web') return;
    if (!challenge) { await SecureStore.deleteItemAsync(key); return; }
    const { email, maskedEmail, challengeId, expiresAt, resendAvailableAt } = challenge;
    await SecureStore.setItemAsync(key, JSON.stringify({ apiUrl,
      challenge: { email, maskedEmail, challengeId, expiresAt, resendAvailableAt } }),
    { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  });
  // Keep subsequent writes usable after a storage failure; callers can recover through login.
  writes = operation.catch(() => undefined);
  return operation;
}
