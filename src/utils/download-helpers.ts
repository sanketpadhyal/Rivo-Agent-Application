import { PermissionsAndroid, Platform } from 'react-native';

export interface NativeDownloadSnapshot {
    status?: 'idle' | 'downloading' | 'paused' | 'done' | 'cancelled' | 'error' | string;
    modelId?: string;
    url?: string;
    filename?: string;
    displayName?: string;
    bytesWritten?: number;
    totalBytes?: number;
    speedBps?: number;
    filePath?: string;
    errorMessage?: string;
}

export function toFriendlyNetworkError(rawMsg: string): string {
    const isNetworkErr =
        /UnknownHostException|Unable to resolve host|Network request failed|ConnectException|SocketTimeoutException|timed out|EAI_AGAIN/i.test(
            rawMsg,
        );
    return isNetworkErr
        ? 'No internet connection or DNS unavailable. Check Wi-Fi / mobile data and try again.'
        : rawMsg;
}

export function formatMb(mb: number): string {
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${Math.round(mb)} MB`;
}

export function formatMbFromBytes(bytes: number): string {
    return formatMb(Math.max(0, bytes) / (1024 * 1024));
}

export async function ensureNotificationPermission(): Promise<void> {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        try {
            await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        } catch {
        }
    }
}
