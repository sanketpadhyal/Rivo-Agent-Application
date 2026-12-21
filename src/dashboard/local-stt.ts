import { NativeModules, Platform } from 'react-native';

type WhisperTranscribeResult = {
    result: string;
    language: string;
    isAborted: boolean;
};

type WhisperContext = {
    transcribe: (
        filePath: string,
        options?: {
            language?: string;
            maxThreads?: number;
            beamSize?: number;
            bestOf?: number;
            temperature?: number;
            translate?: boolean;
        },
    ) => { stop: () => Promise<void>; promise: Promise<WhisperTranscribeResult> };
    release: () => Promise<void>;
};

const { initWhisper } = require('whisper.rn/index') as {
    initWhisper: (options: {
        filePath: string;
        useGpu?: boolean;
        useFlashAttn?: boolean;
        useCoreMLIos?: boolean;
    }) => Promise<WhisperContext>;
};

export const STT_MODEL = {
    id: 'whisper-base-q5_1',
    filename: 'ggml-base-q5_1.bin',
    displayName: 'Rivo Offline Voice',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
    expectedBytes: 59707625,
    sizeLabel: '57 MB',
    iconKey: 'voice',
} as const;

export type SttDownloadSnapshot = {
    status: 'idle' | 'downloading' | 'paused' | 'done' | 'error' | string;
    modelId: string;
    url: string;
    filename: string;
    displayName: string;
    bytesWritten: number;
    totalBytes: number;
    speedBps: number;
    filePath: string;
    errorMessage: string;
};

const RivoModelDownloader = NativeModules.RivoModelDownloader as {
    startDownload: (
        modelId: string,
        url: string,
        filename: string,
        displayName: string,
        iconKey: string,
    ) => Promise<boolean>;
    pauseDownload: (modelId: string) => Promise<boolean>;
    cancelDownload: (modelId: string) => Promise<boolean>;
    getDownloadState: (modelId: string | null) => Promise<SttDownloadSnapshot>;
    isDownloaded: (
        filename: string,
        expectedBytes: number,
    ) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
    deleteModel: (filename: string) => Promise<boolean>;
} | undefined;

export const rivoAudioVad =
    Platform.OS === 'android'
        ? (NativeModules.RivoAudioVad as {
            prepareManual?: () => Promise<boolean>;
            beginManualCapture?: () => Promise<boolean>;
            endManualCapture?: () => Promise<{ path: string; durationMs: number }>;
            cancelManualCapture?: () => Promise<boolean>;
            start: () => Promise<boolean>;
            pause: () => Promise<boolean>;
            resume: () => Promise<boolean>;
            stop: () => Promise<boolean>;
            deleteFile: (path: string) => Promise<boolean>;
        } | undefined)
        : undefined;

const HALLUCINATION_PATTERNS = [
    /^\[.*\]$/,
    /^\(.*\)$/,
    /^thank(s| you)( so much)? for watching[.!]*$/i,
    /^please subscribe[.!]*$/i,
    /^you[.!]*$/i,
    /^[.\s,!?-]+$/,
];

let activeWhisperContext: WhisperContext | null = null;
let activeWhisperPath = '';
let initPromise: Promise<WhisperContext> | null = null;
let activeTranscribeStop: (() => Promise<void>) | null = null;

export async function abortActiveTranscription(): Promise<void> {
    const stop = activeTranscribeStop;
    activeTranscribeStop = null;
    if (stop) {
        try {
            await stop();
        } catch {
        }
    }
}

export async function checkSttModelDownloaded(): Promise<{
    exists: boolean;
    filePath: string;
    sizeBytes: number;
}> {
    if (!RivoModelDownloader?.isDownloaded) {
        return { exists: false, filePath: '', sizeBytes: 0 };
    }
    try {
        return await RivoModelDownloader.isDownloaded(
            STT_MODEL.filename,
            STT_MODEL.expectedBytes,
        );
    } catch {
        return { exists: false, filePath: '', sizeBytes: 0 };
    }
}

export async function getSttDownloadState(): Promise<SttDownloadSnapshot | null> {
    if (!RivoModelDownloader?.getDownloadState) return null;
    try {
        return await RivoModelDownloader.getDownloadState(STT_MODEL.id);
    } catch {
        return null;
    }
}

export async function startSttModelDownload(): Promise<boolean> {
    if (!RivoModelDownloader?.startDownload) return false;
    return RivoModelDownloader.startDownload(
        STT_MODEL.id,
        STT_MODEL.url,
        STT_MODEL.filename,
        STT_MODEL.displayName,
        STT_MODEL.iconKey,
    );
}

export async function cancelSttModelDownload(): Promise<void> {
    try {
        await RivoModelDownloader?.cancelDownload?.(STT_MODEL.id);
    } catch {
    }
}

export async function ensureWhisperReady(modelPath: string): Promise<WhisperContext> {
    if (activeWhisperContext && activeWhisperPath === modelPath) {
        return activeWhisperContext;
    }
    if (initPromise) {
        return initPromise;
    }
    initPromise = (async () => {
        if (activeWhisperContext) {
            try {
                await activeWhisperContext.release();
            } catch {
            }
            activeWhisperContext = null;
            activeWhisperPath = '';
        }
        const ctx = await initWhisper({
            filePath: modelPath,
            useGpu: false,
            useFlashAttn: false,
            useCoreMLIos: false,
        });
        activeWhisperContext = ctx;
        activeWhisperPath = modelPath;
        return ctx;
    })();
    try {
        return await initPromise;
    } finally {
        initPromise = null;
    }
}

function cleanWhisperTranscript(raw: string): string {
    const cleaned = raw
        .replace(/\[(?:BLANK_AUDIO|Music|Silence|Applause|Laughter|Noise|INAUDIBLE)\]/gi, ' ')
        .replace(/\((?:music|silence|applause|laughter|noise|inaudible)\)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return '';
    for (const pat of HALLUCINATION_PATTERNS) {
        if (pat.test(cleaned)) return '';
    }
    if (!/[a-zA-Z0-9\u0900-\u097F]/.test(cleaned)) return '';
    return cleaned;
}

export async function transcribeUtteranceFile(
    wavPath: string,
    modelPath: string,
): Promise<string> {
    try {
        const ctx = await ensureWhisperReady(modelPath);
        const task = ctx.transcribe(wavPath, {
            language: 'en',
            maxThreads: 4,
            beamSize: 1,
            bestOf: 1,
            temperature: 0,
            translate: false,
        });
        activeTranscribeStop = task.stop;
        const result = await task.promise;
        if (result?.isAborted) return '';
        return cleanWhisperTranscript(result?.result ?? '');
    } finally {
        activeTranscribeStop = null;
        rivoAudioVad?.deleteFile?.(wavPath).catch(() => { });
    }
}

export async function releaseWhisperContext(): Promise<void> {
    await abortActiveTranscription();
    const ctx = activeWhisperContext;
    activeWhisperContext = null;
    activeWhisperPath = '';
    initPromise = null;
    if (ctx) {
        try {
            await ctx.release();
        } catch {
        }
    }
}
