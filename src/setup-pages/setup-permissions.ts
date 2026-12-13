import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';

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

function confirmPermission(title: string, message: string, confirm: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirm, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export async function requestDownloadNotifications() {
  if ((await readSetupPermissions()).notifications) return;

  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const result = await PermissionsAndroid.request(NOTIFICATION_PERMISSION);
    if (result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return;
  }

  const confirmed = await confirmPermission(
    'Allow live notifications',
    'Android requires you to enable notifications for Rivo in Settings.',
    'Open Settings',
  );
  if (confirmed) await Linking.openSettings();
}

export async function enableBackgroundDownloads() {
  const confirmed = await confirmPermission(
    'Allow background downloads?',
    'Allow Rivo to continue model downloads that you start when you switch apps.',
    'Allow',
  );
  if (confirmed) await AsyncStorage.setItem(BACKGROUND_DOWNLOADS_KEY, 'enabled');
}

export function disableBackgroundDownloads() {
  return AsyncStorage.removeItem(BACKGROUND_DOWNLOADS_KEY);
}

export async function requestBackgroundWork() {
  if ((await readSetupPermissions()).backgroundWork) return;

  const confirmed = await confirmPermission(
    'Allow background app work',
    'Android is restricting background work for Rivo. Open Settings, then check the app’s battery settings and allow background usage.',
    'Open Settings',
  );
  if (confirmed) await Linking.openSettings();
}
