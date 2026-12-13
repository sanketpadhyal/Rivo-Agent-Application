import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';

const BACKGROUND_DOWNLOADS_KEY = '@rivo/background-downloads';
const NOTIFICATION_PERMISSION = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;

interface SystemPermissionStatus {
  notifications: boolean;
  backgroundWork: boolean;
}

interface SetupPermissionsModule {
  getStatus(): Promise<SystemPermissionStatus>;
}

export interface SetupPermissionStatus {
  notifications: boolean | null;
  backgroundWork: boolean | null;
  backgroundDownloads: boolean;
}

export async function readSetupPermissions(): Promise<SetupPermissionStatus> {
  const androidPermissions: SetupPermissionsModule | undefined =
    NativeModules.RivoSetupPermissions;
  const [system, downloadsPreference] = await Promise.all([
    Platform.OS === 'android'
      ? readAndroidPermissions(androidPermissions)
      : Promise.resolve(null),
    AsyncStorage.getItem(BACKGROUND_DOWNLOADS_KEY),
  ]);

  return {
    notifications: system?.notifications ?? null,
    backgroundWork: system?.backgroundWork ?? null,
    backgroundDownloads: downloadsPreference === 'enabled',
  };
}

function readAndroidPermissions(module: SetupPermissionsModule | undefined) {
  if (!module) throw new Error('Update the Android build to configure permissions.');
  return module.getStatus();
}

export async function requestDownloadNotifications() {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const result = await PermissionsAndroid.request(NOTIFICATION_PERMISSION);
    if (result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return;
  }
  await Linking.openSettings();
}

export function enableBackgroundDownloads() {
  return AsyncStorage.setItem(BACKGROUND_DOWNLOADS_KEY, 'enabled');
}
