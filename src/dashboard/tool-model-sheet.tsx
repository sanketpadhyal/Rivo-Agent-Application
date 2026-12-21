import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    Image,
    LayoutAnimation,
    NativeEventEmitter,
    NativeModules,
    Pressable,
    StyleSheet,
    Text,
    View,
    useColorScheme,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import BottomSheet from '../components/bottom-sheet';
import {
    ensureNotificationPermission,
    formatMbFromBytes,
    toFriendlyNetworkError,
    type NativeDownloadSnapshot,
} from '../utils/download-helpers';
import { QWEN_VISION_MODEL } from '../setup-pages/vision-models';
import {
    IMAGEGEN_DEFAULT_FILE,
    IMAGEGEN_DEFAULT_MODEL_ID,
    IMAGEGEN_FILES_STORAGE_KEY,
    IMAGEGEN_STORAGE_KEY,
} from './local-imagegen';

export type ToolModelKind = 'vision' | 'imagegen';

type DownloadStatus = 'idle' | 'downloading' | 'paused' | 'done' | 'error';


const RivoModelDownloader = NativeModules.RivoModelDownloader as
    | {
          startDownload: (
              modelId: string,
              url: string,
              filename: string,
              displayName: string,
              iconKey: string,
          ) => Promise<boolean>;
          pauseDownload: (modelId: string) => Promise<boolean>;
          cancelDownload: (modelId: string) => Promise<boolean>;
          getDownloadState: (modelId: string | null) => Promise<NativeDownloadSnapshot>;
          isDownloaded: (
              filename: string,
              expectedBytes: number,
          ) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
      }
    | undefined;

const VISION_STORAGE_KEY = 'rivo_downloaded_vision_models_v1';
const VISION_FILES_STORAGE_KEY = '@rivo_downloaded_vision_model_files';
const VISION_ICON = require('../assets/setup-icons/image-recognition.png');

const IMAGEGEN_REPO = 'second-state/Realistic_Vision_V6.0_B1-GGUF';
const IMAGEGEN_SIZE_BYTES = 1765950304;
const VISION_MAIN_BYTES = 1107409952;
const VISION_MMPROJ_BYTES = 445053216;
const VISION_TOTAL_BYTES = VISION_MAIN_BYTES + VISION_MMPROJ_BYTES;
const VISION_MAIN_WEIGHT = VISION_MAIN_BYTES / VISION_TOTAL_BYTES;

const VISION_MAIN_URL = `https://huggingface.co/${QWEN_VISION_MODEL.repo}/resolve/main/${QWEN_VISION_MODEL.defaultFile}`;
const VISION_MMPROJ_URL = `https://huggingface.co/${QWEN_VISION_MODEL.repo}/resolve/main/${QWEN_VISION_MODEL.defaultMmprojFile}`;
const IMAGEGEN_URL = `https://huggingface.co/${IMAGEGEN_REPO}/resolve/main/${IMAGEGEN_DEFAULT_FILE}`;



export function ImageGenSquircleIcon({
    size = 36,
    gradId = 'rivoImgGenSquircleGrad',
}: {
    size?: number;
    gradId?: string;
}) {
    return (
        <Svg width={size} height={size} viewBox="0 0 72 72" accessible={false}>
            <Defs>
                <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0%" stopColor="#6366F1" />
                    <Stop offset="50%" stopColor="#8B5CF6" />
                    <Stop offset="100%" stopColor="#EC4899" />
                </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={72} height={72} rx={18} fill={`url(#${gradId})`} />
            <Path
                d="M46.5 18.5l7 7-19.5 19.5c-1.4 1.4-3.3 2.1-5.2 2.1H24v-4.8c0-1.9.7-3.8 2.1-5.2L46.5 18.5z"
                fill="#FFFFFF"
            />
            <Path
                d="M22 46c-2.5 0-4.5 2-4.5 4.5 0 1.4-.6 2.6-1.5 3.5 1.8.6 4.4.8 6.4-.8 1.6-1.2 2.3-3.2 1.8-5.1-.3-1.2-1.1-2.1-2.2-2.1z"
                fill="#FFFFFF"
                opacity={0.92}
            />
            <Path
                d="M25 19l1.2 3.1L29.3 23.3l-3.1 1.2L25 27.6l-1.2-3.1-3.1-1.2 3.1-1.2L25 19zm24 23l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1 1-2.4z"
                fill="#FFFFFF"
            />
        </Svg>
    );
}

interface ToolModelSheetProps {
    visible: boolean;
    kind: ToolModelKind;
    reason: 'manage' | 'required';
    accentColor: string;
    onClose: () => void;
    onInstalled?: (kind: ToolModelKind) => void;
}

interface KindProgressState {
    status: DownloadStatus;
    progress: number;
    writtenBytes: number;
    totalBytes: number;
    speedMbps: number;
    error: string;
    phase: 'main' | 'mmproj';
}

const INITIAL_VISION_STATE: KindProgressState = {
    status: 'idle',
    progress: 0,
    writtenBytes: 0,
    totalBytes: VISION_TOTAL_BYTES,
    speedMbps: 0,
    error: '',
    phase: 'main',
};

const INITIAL_IMAGEGEN_STATE: KindProgressState = {
    status: 'idle',
    progress: 0,
    writtenBytes: 0,
    totalBytes: IMAGEGEN_SIZE_BYTES,
    speedMbps: 0,
    error: '',
    phase: 'main',
};


export default function ToolModelSheet({
    visible,
    kind,
    reason,
    accentColor,
    onClose,
    onInstalled,
}: ToolModelSheetProps) {
    const isDark = useColorScheme() === 'dark';
    const [visionState, setVisionState] = useState<KindProgressState>(INITIAL_VISION_STATE);
    const [imageGenState, setImageGenState] = useState<KindProgressState>(INITIAL_IMAGEGEN_STATE);

    const visionMainPathRef = useRef('');
    const visionMainBytesRef = useRef(0);
    const visionMmprojStartedRef = useRef(false);
    const onInstalledRef = useRef(onInstalled);
    onInstalledRef.current = onInstalled;

    const persistVisionMain = useCallback(async (filePath: string, sizeBytes: number) => {
        try {
            const raw = await AsyncStorage.getItem(VISION_FILES_STORAGE_KEY);
            const existing = raw
                ? (JSON.parse(raw) as Record<string, Record<string, unknown>>)
                : {};
            existing[QWEN_VISION_MODEL.id] = {
                ...(existing[QWEN_VISION_MODEL.id] || {}),
                filePath,
                filename: QWEN_VISION_MODEL.defaultFile,
                sizeBytes,
                repo: QWEN_VISION_MODEL.repo,
                mmprojFilename: QWEN_VISION_MODEL.defaultMmprojFile,
            };
            await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existing));
            await AsyncStorage.setItem(VISION_STORAGE_KEY, JSON.stringify([QWEN_VISION_MODEL.id]));
        } catch {
        }
    }, []);

    const persistVisionMmproj = useCallback(async (mmprojPath: string) => {
        try {
            const raw = await AsyncStorage.getItem(VISION_FILES_STORAGE_KEY);
            const existing = raw
                ? (JSON.parse(raw) as Record<string, Record<string, unknown>>)
                : {};
            const prev = existing[QWEN_VISION_MODEL.id] || {};
            existing[QWEN_VISION_MODEL.id] = {
                ...prev,
                filePath: visionMainPathRef.current || (prev.filePath as string) || '',
                filename: QWEN_VISION_MODEL.defaultFile,
                sizeBytes: visionMainBytesRef.current || (prev.sizeBytes as number) || VISION_MAIN_BYTES,
                repo: QWEN_VISION_MODEL.repo,
                mmprojPath,
                mmprojFilename: QWEN_VISION_MODEL.defaultMmprojFile,
            };
            await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existing));
            await AsyncStorage.setItem(VISION_STORAGE_KEY, JSON.stringify([QWEN_VISION_MODEL.id]));
        } catch {
        }
    }, []);

    const persistImageGen = useCallback(async (filePath: string, sizeBytes: number) => {
        try {
            const raw = await AsyncStorage.getItem(IMAGEGEN_FILES_STORAGE_KEY);
            const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
            existing[IMAGEGEN_DEFAULT_MODEL_ID] = {
                filePath,
                filename: IMAGEGEN_DEFAULT_FILE,
                sizeBytes,
                repo: IMAGEGEN_REPO,
            };
            await AsyncStorage.setItem(IMAGEGEN_FILES_STORAGE_KEY, JSON.stringify(existing));
            await AsyncStorage.setItem(IMAGEGEN_STORAGE_KEY, JSON.stringify([IMAGEGEN_DEFAULT_MODEL_ID]));
        } catch {
        }
    }, []);

    const startVisionMmproj = useCallback(async () => {
        if (!RivoModelDownloader?.startDownload || visionMmprojStartedRef.current) return;
        visionMmprojStartedRef.current = true;
        setVisionState((prev) => ({
            ...prev,
            status: 'downloading',
            phase: 'mmproj',
            progress: Math.max(prev.progress, VISION_MAIN_WEIGHT),
            writtenBytes: Math.max(prev.writtenBytes, visionMainBytesRef.current || VISION_MAIN_BYTES),
            totalBytes: VISION_TOTAL_BYTES,
            speedMbps: 0,
            error: '',
        }));
        try {
            await RivoModelDownloader.startDownload(
                QWEN_VISION_MODEL.mmprojId,
                VISION_MMPROJ_URL,
                QWEN_VISION_MODEL.defaultMmprojFile,
                `${QWEN_VISION_MODEL.name} Projector`,
                'vision',
            );
        } catch (err) {
            visionMmprojStartedRef.current = false;
            setVisionState((prev) => ({
                ...prev,
                status: 'error',
                speedMbps: 0,
                error: toFriendlyNetworkError(
                    err instanceof Error ? err.message : 'Unable to start vision projector download.',
                ),
            }));
        }
    }, []);

    const syncState = useCallback(async (target: ToolModelKind) => {
        if (!RivoModelDownloader) return;
        if (target === 'vision') {
            try {
                const [mainDisk, mmprojDisk, mainSnap, mmprojSnap] = await Promise.all([
                    RivoModelDownloader.isDownloaded(QWEN_VISION_MODEL.defaultFile, 0),
                    RivoModelDownloader.isDownloaded(QWEN_VISION_MODEL.defaultMmprojFile, 0),
                    RivoModelDownloader.getDownloadState(QWEN_VISION_MODEL.id),
                    RivoModelDownloader.getDownloadState(QWEN_VISION_MODEL.mmprojId),
                ]);
                if (mainDisk?.exists && mainDisk.filePath) {
                    visionMainPathRef.current = mainDisk.filePath;
                    visionMainBytesRef.current = mainDisk.sizeBytes || VISION_MAIN_BYTES;
                }
                if (mainDisk?.exists && mmprojDisk?.exists) {
                    setVisionState({
                        status: 'done',
                        progress: 1,
                        writtenBytes: VISION_TOTAL_BYTES,
                        totalBytes: VISION_TOTAL_BYTES,
                        speedMbps: 0,
                        error: '',
                        phase: 'mmproj',
                    });
                    return;
                }
                if (mmprojSnap?.status === 'downloading' || mmprojSnap?.status === 'paused') {
                    const written = Math.max(0, mmprojSnap.bytesWritten || 0);
                    const total = mmprojSnap.totalBytes || VISION_MMPROJ_BYTES;
                    const ratio = total > 0 ? Math.min(1, written / total) : 0;
                    visionMmprojStartedRef.current = mmprojSnap.status === 'downloading';
                    setVisionState({
                        status: mmprojSnap.status === 'downloading' ? 'downloading' : 'paused',
                        progress: Math.min(0.99, VISION_MAIN_WEIGHT + ratio * (1 - VISION_MAIN_WEIGHT)),
                        writtenBytes: (visionMainBytesRef.current || VISION_MAIN_BYTES) + written,
                        totalBytes: VISION_TOTAL_BYTES,
                        speedMbps: (mmprojSnap.speedBps || 0) / (1024 * 1024),
                        error: '',
                        phase: 'mmproj',
                    });
                    return;
                }
                if (mainDisk?.exists && !mmprojDisk?.exists) {
                    setVisionState({
                        status: 'idle',
                        progress: VISION_MAIN_WEIGHT,
                        writtenBytes: visionMainBytesRef.current || VISION_MAIN_BYTES,
                        totalBytes: VISION_TOTAL_BYTES,
                        speedMbps: 0,
                        error: '',
                        phase: 'mmproj',
                    });
                    return;
                }
                if (mainSnap?.status === 'downloading' || mainSnap?.status === 'paused') {
                    const written = Math.max(0, mainSnap.bytesWritten || 0);
                    const total = mainSnap.totalBytes || VISION_MAIN_BYTES;
                    const ratio = total > 0 ? Math.min(1, written / total) : 0;
                    setVisionState({
                        status: mainSnap.status === 'downloading' ? 'downloading' : 'paused',
                        progress: ratio * VISION_MAIN_WEIGHT,
                        writtenBytes: written,
                        totalBytes: VISION_TOTAL_BYTES,
                        speedMbps: (mainSnap.speedBps || 0) / (1024 * 1024),
                        error: '',
                        phase: 'main',
                    });
                    return;
                }
                setVisionState(INITIAL_VISION_STATE);
            } catch {
            }
            return;
        }
        try {
            const [disk, snap] = await Promise.all([
                RivoModelDownloader.isDownloaded(IMAGEGEN_DEFAULT_FILE, 0),
                RivoModelDownloader.getDownloadState(IMAGEGEN_DEFAULT_MODEL_ID),
            ]);
            if (disk?.exists) {
                setImageGenState({
                    status: 'done',
                    progress: 1,
                    writtenBytes: disk.sizeBytes || IMAGEGEN_SIZE_BYTES,
                    totalBytes: disk.sizeBytes || IMAGEGEN_SIZE_BYTES,
                    speedMbps: 0,
                    error: '',
                    phase: 'main',
                });
                return;
            }
            if (snap?.status === 'downloading' || snap?.status === 'paused') {
                const written = Math.max(0, snap.bytesWritten || 0);
                const total = snap.totalBytes || IMAGEGEN_SIZE_BYTES;
                setImageGenState({
                    status: snap.status === 'downloading' ? 'downloading' : 'paused',
                    progress: total > 0 ? Math.min(0.99, written / total) : 0,
                    writtenBytes: written,
                    totalBytes: total,
                    speedMbps: (snap.speedBps || 0) / (1024 * 1024),
                    error: '',
                    phase: 'main',
                });
                return;
            }
            setImageGenState(INITIAL_IMAGEGEN_STATE);
        } catch {
        }
    }, []);

    useEffect(() => {
        if (!visible) return;
        syncState(kind);
    }, [visible, kind, syncState]);

    useEffect(() => {
        if (!NativeModules.RivoModelDownloader) return undefined;
        const emitter = new NativeEventEmitter(NativeModules.RivoModelDownloader);
        const sub = emitter.addListener(
            'RivoModelDownloadProgress',
            (event: NativeDownloadSnapshot) => {
                const id = event.modelId;
                const written = Math.max(0, event.bytesWritten || 0);
                const total = Math.max(0, event.totalBytes || 0);
                const speedMbps = (event.speedBps || 0) / (1024 * 1024);

                if (id === QWEN_VISION_MODEL.id) {
                    const effectiveTotal = total > 0 ? total : VISION_MAIN_BYTES;
                    const ratio = Math.min(1, written / effectiveTotal);
                    if (event.status === 'downloading') {
                        setVisionState({
                            status: 'downloading',
                            progress: ratio * VISION_MAIN_WEIGHT,
                            writtenBytes: written,
                            totalBytes: VISION_TOTAL_BYTES,
                            speedMbps,
                            error: '',
                            phase: 'main',
                        });
                    } else if (event.status === 'paused') {
                        setVisionState((prev) => ({
                            ...prev,
                            status: 'paused',
                            progress: ratio * VISION_MAIN_WEIGHT,
                            writtenBytes: written,
                            speedMbps: 0,
                            phase: 'main',
                        }));
                    } else if (event.status === 'done') {
                        visionMainPathRef.current = event.filePath || '';
                        visionMainBytesRef.current = written || VISION_MAIN_BYTES;
                        persistVisionMain(visionMainPathRef.current, visionMainBytesRef.current);
                        startVisionMmproj();
                    } else if (event.status === 'cancelled') {
                        visionMmprojStartedRef.current = false;
                        setVisionState(INITIAL_VISION_STATE);
                    } else if (event.status === 'error') {
                        setVisionState((prev) => ({
                            ...prev,
                            status: 'error',
                            speedMbps: 0,
                            error: toFriendlyNetworkError(event.errorMessage || 'Download failed.'),
                            phase: 'main',
                        }));
                    }
                    return;
                }

                if (id === QWEN_VISION_MODEL.mmprojId) {
                    const effectiveTotal = total > 0 ? total : VISION_MMPROJ_BYTES;
                    const ratio = Math.min(1, written / effectiveTotal);
                    const baseBytes = visionMainBytesRef.current || VISION_MAIN_BYTES;
                    if (event.status === 'downloading') {
                        setVisionState({
                            status: 'downloading',
                            progress: Math.min(
                                0.99,
                                VISION_MAIN_WEIGHT + ratio * (1 - VISION_MAIN_WEIGHT),
                            ),
                            writtenBytes: baseBytes + written,
                            totalBytes: VISION_TOTAL_BYTES,
                            speedMbps,
                            error: '',
                            phase: 'mmproj',
                        });
                    } else if (event.status === 'paused') {
                        setVisionState((prev) => ({
                            ...prev,
                            status: 'paused',
                            progress: Math.min(
                                0.99,
                                VISION_MAIN_WEIGHT + ratio * (1 - VISION_MAIN_WEIGHT),
                            ),
                            writtenBytes: baseBytes + written,
                            speedMbps: 0,
                            phase: 'mmproj',
                        }));
                    } else if (event.status === 'done') {
                        visionMmprojStartedRef.current = false;
                        persistVisionMmproj(event.filePath || '');
                        setVisionState({
                            status: 'done',
                            progress: 1,
                            writtenBytes: VISION_TOTAL_BYTES,
                            totalBytes: VISION_TOTAL_BYTES,
                            speedMbps: 0,
                            error: '',
                            phase: 'mmproj',
                        });
                        onInstalledRef.current?.('vision');
                    } else if (event.status === 'cancelled') {
                        visionMmprojStartedRef.current = false;
                        setVisionState((prev) => ({
                            ...prev,
                            status: 'idle',
                            progress: visionMainPathRef.current ? VISION_MAIN_WEIGHT : 0,
                            writtenBytes: visionMainPathRef.current ? baseBytes : 0,
                            speedMbps: 0,
                            error: '',
                            phase: visionMainPathRef.current ? 'mmproj' : 'main',
                        }));
                    } else if (event.status === 'error') {
                        visionMmprojStartedRef.current = false;
                        setVisionState((prev) => ({
                            ...prev,
                            status: 'error',
                            speedMbps: 0,
                            error: toFriendlyNetworkError(event.errorMessage || 'Download failed.'),
                            phase: 'mmproj',
                        }));
                    }
                    return;
                }

                if (id === IMAGEGEN_DEFAULT_MODEL_ID) {
                    const effectiveTotal = total > 0 ? total : IMAGEGEN_SIZE_BYTES;
                    const ratio = Math.min(1, written / effectiveTotal);
                    if (event.status === 'downloading') {
                        setImageGenState({
                            status: 'downloading',
                            progress: Math.min(0.99, ratio),
                            writtenBytes: written,
                            totalBytes: effectiveTotal,
                            speedMbps,
                            error: '',
                            phase: 'main',
                        });
                    } else if (event.status === 'paused') {
                        setImageGenState({
                            status: 'paused',
                            progress: Math.min(0.99, ratio),
                            writtenBytes: written,
                            totalBytes: effectiveTotal,
                            speedMbps: 0,
                            error: '',
                            phase: 'main',
                        });
                    } else if (event.status === 'done') {
                        persistImageGen(event.filePath || '', written || effectiveTotal);
                        setImageGenState({
                            status: 'done',
                            progress: 1,
                            writtenBytes: written || effectiveTotal,
                            totalBytes: effectiveTotal,
                            speedMbps: 0,
                            error: '',
                            phase: 'main',
                        });
                        onInstalledRef.current?.('imagegen');
                    } else if (event.status === 'cancelled') {
                        setImageGenState(INITIAL_IMAGEGEN_STATE);
                    } else if (event.status === 'error') {
                        setImageGenState((prev) => ({
                            ...prev,
                            status: 'error',
                            speedMbps: 0,
                            error: toFriendlyNetworkError(event.errorMessage || 'Download failed.'),
                        }));
                    }
                }
            },
        );
        return () => sub.remove();
    }, [persistImageGen, persistVisionMain, persistVisionMmproj, startVisionMmproj]);

    const handleStart = async () => {
        if (!RivoModelDownloader?.startDownload) {
            const msg = 'Native downloader unavailable. Please update the app.';
            if (kind === 'vision') {
                setVisionState((prev) => ({ ...prev, status: 'error', error: msg }));
            } else {
                setImageGenState((prev) => ({ ...prev, status: 'error', error: msg }));
            }
            return;
        }
        await ensureNotificationPermission();

        if (kind === 'vision') {
            if (visionState.phase === 'mmproj' && visionMainPathRef.current) {
                visionMmprojStartedRef.current = false;
                await startVisionMmproj();
                return;
            }
            setVisionState((prev) => ({
                ...prev,
                status: 'downloading',
                phase: 'main',
                speedMbps: 0,
                error: '',
            }));
            try {
                await RivoModelDownloader.startDownload(
                    QWEN_VISION_MODEL.id,
                    VISION_MAIN_URL,
                    QWEN_VISION_MODEL.defaultFile,
                    QWEN_VISION_MODEL.name,
                    'vision',
                );
            } catch (err) {
                setVisionState((prev) => ({
                    ...prev,
                    status: 'error',
                    speedMbps: 0,
                    error: toFriendlyNetworkError(
                        err instanceof Error ? err.message : 'Unable to start download.',
                    ),
                }));
            }
            return;
        }

        setImageGenState((prev) => ({
            ...prev,
            status: 'downloading',
            speedMbps: 0,
            error: '',
        }));
        try {
            await RivoModelDownloader.startDownload(
                IMAGEGEN_DEFAULT_MODEL_ID,
                IMAGEGEN_URL,
                IMAGEGEN_DEFAULT_FILE,
                'Realistic Vision V6 Q8',
                'huggingface',
            );
        } catch (err) {
            setImageGenState((prev) => ({
                ...prev,
                status: 'error',
                speedMbps: 0,
                error: toFriendlyNetworkError(
                    err instanceof Error ? err.message : 'Unable to start download.',
                ),
            }));
        }
    };

    const handlePause = () => {
        if (kind === 'vision') {
            const activeId =
                visionState.phase === 'mmproj' ? QWEN_VISION_MODEL.mmprojId : QWEN_VISION_MODEL.id;
            RivoModelDownloader?.pauseDownload?.(activeId).catch(() => {});
            setVisionState((prev) => ({ ...prev, status: 'paused', speedMbps: 0 }));
        } else {
            RivoModelDownloader?.pauseDownload?.(IMAGEGEN_DEFAULT_MODEL_ID).catch(() => {});
            setImageGenState((prev) => ({ ...prev, status: 'paused', speedMbps: 0 }));
        }
    };

    const handleCancel = () => {
        if (kind === 'vision') {
            visionMmprojStartedRef.current = false;
            const activeId =
                visionState.phase === 'mmproj' ? QWEN_VISION_MODEL.mmprojId : QWEN_VISION_MODEL.id;
            RivoModelDownloader?.cancelDownload?.(activeId).catch(() => {});
            setVisionState((prev) => ({
                ...prev,
                status: 'idle',
                progress: visionMainPathRef.current && prev.phase === 'mmproj' ? VISION_MAIN_WEIGHT : 0,
                writtenBytes:
                    visionMainPathRef.current && prev.phase === 'mmproj'
                        ? visionMainBytesRef.current || VISION_MAIN_BYTES
                        : 0,
                speedMbps: 0,
                error: '',
            }));
        } else {
            RivoModelDownloader?.cancelDownload?.(IMAGEGEN_DEFAULT_MODEL_ID).catch(() => {});
            setImageGenState(INITIAL_IMAGEGEN_STATE);
        }
    };

    const active = kind === 'vision' ? visionState : imageGenState;
    const footerAnim = useRef(new Animated.Value(1)).current;
    const barAnim = useRef(new Animated.Value(active.progress)).current;
    const prevStatusRef = useRef<DownloadStatus>(active.status);
    const showProgress =
        active.status === 'downloading' ||
        active.status === 'paused' ||
        active.progress > 0;
    const prevShowProgressRef = useRef<boolean>(showProgress);

    useEffect(() => {
        if (prevStatusRef.current === active.status) return;
        prevStatusRef.current = active.status;
        LayoutAnimation.configureNext(
            LayoutAnimation.create(
                220,
                LayoutAnimation.Types.easeInEaseOut,
                LayoutAnimation.Properties.opacity,
            ),
        );
        footerAnim.setValue(0);
        Animated.timing(footerAnim, {
            toValue: 1,
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [active.status, footerAnim]);

    useEffect(() => {
        if (prevShowProgressRef.current === showProgress) return;
        prevShowProgressRef.current = showProgress;
        LayoutAnimation.configureNext(
            LayoutAnimation.create(
                220,
                LayoutAnimation.Types.easeInEaseOut,
                LayoutAnimation.Properties.opacity,
            ),
        );
    }, [showProgress]);

    useEffect(() => {
        Animated.timing(barAnim, {
            toValue: Math.min(1, Math.max(0, active.progress)),
            duration: 180,
            easing: Easing.out(Easing.quad),
            useNativeDriver: false,
        }).start();
    }, [active.progress, barAnim]);

    const footerTranslateY = footerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [8, 0],
    });
    const footerScale = footerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.97, 1],
    });
    const barWidth = barAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['2%', '100%'],
    });
    const textPrimary = isDark ? '#FFFFFF' : '#000000';
    const mutedColor = isDark ? '#9BA3AD' : '#6E6E73';
    const pillBg = isDark ? '#1F292E' : '#F2F2F7';

    const title =
        kind === 'vision'
            ? reason === 'required'
                ? 'Vision Model required'
                : 'Vision Model'
            : reason === 'required'
              ? 'Image Model required'
              : 'Image Generation';

    const sizeText = kind === 'vision' ? '1.45 GB' : '1.64 GB';
    const bodyText =
        kind === 'vision'
            ? active.phase === 'mmproj' && visionMainPathRef.current && active.status !== 'done'
                ? 'Main model is ready. Download the 424 MB vision projector to enable offline photo and screenshot reading.'
                : reason === 'required'
                  ? 'Install Qwen3-VL 2B Instruct once to read photos, screenshots, and image text offline.'
                  : 'One-time download of Qwen3-VL 2B Instruct to analyze photos, screenshots, and image text offline.'
            : reason === 'required'
              ? 'Install Realistic Vision V6 Q8 once to generate images offline on your device.'
              : 'One-time download of Realistic Vision V6 Q8 to generate images offline on your device.';

    const pct = Math.min(100, Math.round(active.progress * 100));
    const downloadLabel =
        kind === 'vision' && active.phase === 'mmproj' && visionMainPathRef.current
            ? 'Download projector (424 MB)'
            : `Download (${sizeText})`;

    return (
        <BottomSheet
            visible={visible}
            onClose={onClose}
            header={
                <View style={styles.header}>
                    {kind === 'vision' ? (
                        <Image
                            source={VISION_ICON}
                            style={styles.iconImage}
                            resizeMode="contain"
                        />
                    ) : (
                        <View style={styles.iconWrap}>
                            <ImageGenSquircleIcon size={58} gradId="toolSheetImgGenGrad" />
                        </View>
                    )}
                    <Text style={[styles.title, { color: textPrimary }]}>{title}</Text>
                </View>
            }
            footer={
                <Animated.View
                    style={[
                        styles.footer,
                        {
                            opacity: footerAnim,
                            transform: [
                                { translateY: footerTranslateY },
                                { scale: footerScale },
                            ],
                        },
                    ]}
                >
                    {active.status === 'done' ? (
                        <Pressable
                            key="done"
                            onPress={onClose}
                            android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                            style={[styles.primaryBtn, { backgroundColor: '#10B981' }]}
                        >
                            <Text style={styles.primaryBtnText}>Done</Text>
                        </Pressable>
                    ) : active.status === 'downloading' ? (
                        <View key="downloading" style={styles.btnRow}>
                            <Pressable
                                onPress={handlePause}
                                android_ripple={{ color: 'rgba(255,255,255,0.16)' }}
                                style={[styles.secondaryBtn, { backgroundColor: pillBg }]}
                            >
                                <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>
                                    Pause
                                </Text>
                            </Pressable>
                            <Pressable
                                onPress={handleCancel}
                                android_ripple={{ color: 'rgba(255,255,255,0.16)' }}
                                style={[styles.secondaryBtn, { backgroundColor: pillBg }]}
                            >
                                <Text style={[styles.secondaryBtnText, { color: '#EF4444' }]}>
                                    Cancel
                                </Text>
                            </Pressable>
                        </View>
                    ) : active.status === 'paused' ? (
                        <View key="paused" style={styles.btnRow}>
                            <Pressable
                                onPress={handleStart}
                                android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                                style={[styles.primaryBtnFlex, { backgroundColor: accentColor }]}
                            >
                                <Text style={styles.primaryBtnText}>Resume</Text>
                            </Pressable>
                            <Pressable
                                onPress={handleCancel}
                                android_ripple={{ color: 'rgba(255,255,255,0.16)' }}
                                style={[styles.secondaryBtn, { backgroundColor: pillBg }]}
                            >
                                <Text style={[styles.secondaryBtnText, { color: '#EF4444' }]}>
                                    Cancel
                                </Text>
                            </Pressable>
                        </View>
                    ) : (
                        <Pressable
                            key="idle"
                            onPress={handleStart}
                            android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                            style={[styles.primaryBtn, { backgroundColor: accentColor }]}
                        >
                            <Text style={styles.primaryBtnText}>
                                {active.status === 'error' ? `Retry (${sizeText})` : downloadLabel}
                            </Text>
                        </Pressable>
                    )}
                </Animated.View>
            }
        >
            <View style={styles.body}>
                <Text style={[styles.subtitle, { color: mutedColor }]}>{bodyText}</Text>

                {active.status === 'done' ? (
                    <Text style={styles.doneText}>
                        Installed and ready to use offline.
                    </Text>
                ) : null}

                {showProgress ? (
                    <View style={styles.progressBlock}>
                        <View style={[styles.track, { backgroundColor: pillBg }]}>
                            <Animated.View
                                style={[
                                    styles.fill,
                                    {
                                        backgroundColor:
                                            active.status === 'done' ? '#10B981' : accentColor,
                                        width: barWidth,
                                    },
                                ]}
                            />
                        </View>
                        <View style={styles.metaRow}>
                            <Text style={[styles.metaText, { color: textPrimary }]}>
                                {`${formatMbFromBytes(active.writtenBytes)} / ${formatMbFromBytes(active.totalBytes)} (${pct}%)`}
                            </Text>
                            {active.status === 'downloading' && active.speedMbps > 0 ? (
                                <Text style={[styles.metaText, { color: mutedColor }]}>
                                    {`${active.speedMbps.toFixed(1)} MB/s`}
                                </Text>
                            ) : active.status === 'paused' ? (
                                <Text style={[styles.metaText, { color: mutedColor }]}>Paused</Text>
                            ) : null}
                        </View>
                        {active.status === 'downloading' ? (
                            <Text style={[styles.bgHint, { color: mutedColor }]}>
                                {kind === 'vision'
                                    ? active.phase === 'mmproj'
                                        ? 'Step 2 of 2 · Downloading projector in background'
                                        : 'Step 1 of 2 · Continues in background if closed'
                                    : 'Continues downloading in background if closed'}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                {active.status === 'error' && active.error ? (
                    <Text style={styles.errorText}>{active.error}</Text>
                ) : null}
            </View>
        </BottomSheet>
    );
}

const styles = StyleSheet.create({
    header: {
        alignItems: 'center',
        gap: 12,
        paddingTop: 4,
    },
    iconImage: {
        width: 58,
        height: 58,
        borderRadius: 15,
    },
    iconWrap: {
        width: 58,
        height: 58,
        borderRadius: 15,
        overflow: 'hidden',
    },
    title: {
        fontSize: 21,
        fontWeight: '600',
        letterSpacing: -0.35,
        textAlign: 'center',
    },
    body: {
        paddingTop: 8,
        paddingBottom: 14,
        gap: 14,
    },
    subtitle: {
        fontSize: 14.5,
        lineHeight: 20.5,
        textAlign: 'center',
        paddingHorizontal: 8,
    },
    doneText: {
        fontSize: 13.5,
        fontWeight: '600',
        color: '#10B981',
        textAlign: 'center',
    },
    progressBlock: {
        gap: 8,
        paddingHorizontal: 4,
    },
    track: {
        height: 8,
        borderRadius: 999,
        overflow: 'hidden',
    },
    fill: {
        height: '100%',
        borderRadius: 999,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    metaText: {
        fontSize: 12.5,
        fontWeight: '500',
    },
    bgHint: {
        fontSize: 12,
        textAlign: 'center',
    },
    errorText: {
        fontSize: 13,
        color: '#EF4444',
        textAlign: 'center',
        paddingHorizontal: 8,
    },
    footer: {
        paddingHorizontal: 18,
        paddingTop: 4,
        paddingBottom: 6,
    },
    btnRow: {
        flexDirection: 'row',
        gap: 10,
    },
    primaryBtn: {
        height: 50,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    primaryBtnFlex: {
        flex: 1.4,
        height: 50,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    primaryBtnText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    secondaryBtn: {
        flex: 1,
        height: 50,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    secondaryBtnText: {
        fontSize: 15.5,
        fontWeight: '600',
    },
});
