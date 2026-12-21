export const Platform = {
    OS: 'android',
    Version: 36,
    select: (spec) => spec.android ?? spec.default,
};

export const NativeModules = {
    RivoSpeech: {
        speak: async () => undefined,
        setSpeed: () => undefined,
        stop: () => undefined,
    },
    RivoModelDownloader: {
        startDownload: async () => true,
        pauseDownload: async () => true,
        cancelDownload: async () => true,
        getDownloadState: async () => ({ status: 'idle', bytesWritten: 0, totalBytes: 0, speedBps: 0 }),
        isDownloaded: async () => ({ exists: false, filePath: '', sizeBytes: 0 }),
        deleteModel: async () => true,
    },
    RivoAudioVad: {
        prepareManual: async () => true,
        beginManualCapture: async () => true,
        endManualCapture: async () => ({ path: '', durationMs: 0 }),
        cancelManualCapture: async () => true,
        start: async () => true,
        pause: async () => true,
        resume: async () => true,
        stop: async () => true,
        deleteFile: async () => true,
    },
    RivoVoiceCall: {
        startCall: async () => true,
        stopCall: async () => true,
        setSpeakerphone: async () => true,
        setMuted: () => undefined,
    },
};

export const PermissionsAndroid = {
    PERMISSIONS: {
        RECORD_AUDIO: 'android.permission.RECORD_AUDIO',
        POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS',
    },
    RESULTS: {
        GRANTED: 'granted',
        DENIED: 'denied',
    },
    request: async () => 'granted',
};

export const DeviceEventEmitter = {
    addListener: () => ({ remove: () => undefined }),
};

export default {
    Platform,
    NativeModules,
    PermissionsAndroid,
    DeviceEventEmitter,
};
