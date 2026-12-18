import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@react-native-firebase/auth';

export const SETUP_PAGE_KEYS = [
  'what-is-page',
  'permission-page',
  'chat-model-page',
  'image-recognisation-page',
  'voice-model-page',
  'image-generator-page',
  'about-you-page',
] as const;

export type SetupPageKey = (typeof SETUP_PAGE_KEYS)[number];

export interface LocalUserProfile {
  name: string;
  'profile-photo': string;
  'what-is-page': string;
  'permission-page': string;
  'chat-model-page': string;
  'image-recognisation-page': string;
  'voice-model-page': string;
  'image-generator-page': string;
  'about-you-page': string;
}

const STORAGE_KEY = '@rivo/user-profile';

export function createEmptyProfile(): LocalUserProfile {
  return {
    name: '',
    'profile-photo': '',
    'what-is-page': '',
    'permission-page': '',
    'chat-model-page': '',
    'image-recognisation-page': '',
    'voice-model-page': '',
    'image-generator-page': '',
    'about-you-page': '',
  };
}

export async function loadUserProfile(): Promise<LocalUserProfile> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return createEmptyProfile();
  try {
    return { ...createEmptyProfile(), ...JSON.parse(raw) };
  } catch {
    return createEmptyProfile();
  }
}

export async function saveUserProfile(
  profile: LocalUserProfile,
): Promise<LocalUserProfile> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  return profile;
}

export async function syncUserProfileFromAuth(
  user: User,
): Promise<LocalUserProfile> {
  const existing = await loadUserProfile();
  const next: LocalUserProfile = {
    ...existing,
    name: user.displayName || existing.name || '',
    'profile-photo': user.photoURL || existing['profile-photo'] || '',
  };
  return saveUserProfile(next);
}

export async function markSetupPageDone(
  key: SetupPageKey,
  value = 'done',
): Promise<LocalUserProfile> {
  const existing = await loadUserProfile();
  const next: LocalUserProfile = {
    ...existing,
    [key]: value,
  };
  return saveUserProfile(next);
}

export function getNextPendingSetupIndex(profile: LocalUserProfile): number {
  return SETUP_PAGE_KEYS.findIndex((key) => !profile[key]);
}

export async function clearUserProfile(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
