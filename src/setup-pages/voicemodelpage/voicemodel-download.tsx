import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    Image,
    Keyboard,
    NativeEventEmitter,
    NativeModules,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    useColorScheme,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';
import type { ModelDetailData } from '../chatmodelpage/model-info-view';
import VoiceModelDownloadingView from './voice-model-downloading-view';
import VoiceModelInfoView from './voice-model-info-view';

const STORAGE_KEY = 'rivo_downloaded_voice_models_v1';
const ACTIVE_MODEL_KEY = 'rivo_selected_voice_model';
const CUSTOM_MODELS_KEY = 'rivo_custom_voice_models';
const VOICE_FILES_STORAGE_KEY = '@rivo_downloaded_voice_model_files';
const ACTIVE_VOICE_DOWNLOAD_MODEL_KEY = '@rivo_active_voice_download_model';
const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;

export interface VoiceModelItem {
    id: string;
    name: string;
    company: string;
    providerKey: VoiceProviderKey;
    params: string;
    quant: string;
    size: string;
    downloads: string;
    summary: string;
    streaming?: boolean;
    tts?: boolean;
    recommended?: boolean;
    imported?: boolean;
    logo: ReturnType<typeof require>;
}

type VoiceProviderKey = 'whisper' | 'moonshine' | 'parakeet' | 'kokoro' | 'huggingface';
type FilterKey = 'all' | 'recommended' | 'streaming' | 'tts' | VoiceProviderKey;

interface HfFetchedItem {
    id: string;
    name: string;
    repo: string;
    quant: string;
    size: string;
    downloads: string;
    likes: number;
}

const ALL_STACK_LOGOS = [
    require('../../assets/setup-icons/voice-model.png'),
    require('../../assets/hugging-face.png'),
] as const;

const PROVIDER_FILTERS: {
    key: FilterKey;
    label: string;
    logo?: ReturnType<typeof require>;
}[] = [
        { key: 'all', label: 'All' },
        { key: 'recommended', label: 'Recommended' },
        { key: 'streaming', label: 'Live STT' },
        { key: 'tts', label: 'Voice TTS' },
        {
            key: 'whisper',
            label: 'Whisper',
            logo: require('../../assets/setup-icons/voice-model.png'),
        },
        {
            key: 'moonshine',
            label: 'Moonshine',
            logo: require('../../assets/hugging-face.png'),
        },
        {
            key: 'parakeet',
            label: 'Parakeet',
            logo: require('../../assets/hugging-face.png'),
        },
        {
            key: 'huggingface',
            label: 'Hugging Face',
            logo: require('../../assets/hugging-face.png'),
        },
    ];

export const VOICE_MODELS: VoiceModelItem[] = [
    {
        id: 'moonshine-tiny',
        name: 'Moonshine Tiny',
        company: 'Useful Sensors',
        providerKey: 'moonshine',
        params: '27M',
        quant: 'F16',
        size: '57 MB',
        downloads: '240K',
        summary: 'Ultra-fast edge speech recognition for any phone',
        streaming: true,
        recommended: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'kokoro-82m',
        name: 'Kokoro 82M TTS',
        company: 'Kokoro',
        providerKey: 'kokoro',
        params: '82M',
        quant: 'F32',
        size: '59 MB',
        downloads: '310K',
        summary: 'Natural offline text-to-speech voice synthesis',
        tts: true,
        recommended: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'whisper-tiny',
        name: 'Whisper Tiny',
        company: 'OpenAI',
        providerKey: 'whisper',
        params: '39M',
        quant: 'F16',
        size: '76 MB',
        downloads: '1.2M',
        summary: 'Compact multilingual voice-to-text in 99 languages',
        recommended: true,
        logo: require('../../assets/setup-icons/voice-model.png'),
    },
    {
        id: 'moonshine-base',
        name: 'Moonshine Base',
        company: 'Useful Sensors',
        providerKey: 'moonshine',
        params: '61M',
        quant: 'F16',
        size: '126 MB',
        downloads: '190K',
        summary: 'Accurate low-latency voice commands on mobile CPUs',
        streaming: true,
        recommended: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'moonshine-streaming-small',
        name: 'Moonshine Streaming Small',
        company: 'Useful Sensors',
        providerKey: 'moonshine',
        params: '123M',
        quant: 'F16',
        size: '269 MB',
        downloads: '110K',
        summary: 'Real-time live streaming captions while speaking',
        streaming: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'whisper-small',
        name: 'Whisper Small',
        company: 'OpenAI',
        providerKey: 'whisper',
        params: '244M',
        quant: 'F16',
        size: '470 MB',
        downloads: '940K',
        summary: 'Balanced accuracy & punctuation for everyday dictation',
        recommended: true,
        logo: require('../../assets/setup-icons/voice-model.png'),
    },
    {
        id: 'moonshine-streaming-medium',
        name: 'Moonshine Streaming Medium',
        company: 'Useful Sensors',
        providerKey: 'moonshine',
        params: '245M',
        quant: 'F16',
        size: '509 MB',
        downloads: '85K',
        summary: 'High-accuracy live streaming speech recognition',
        streaming: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'parakeet-unified-en',
        name: 'Parakeet Unified EN 0.6B',
        company: 'NVIDIA',
        providerKey: 'parakeet',
        params: '0.6B',
        quant: 'F16',
        size: '1.18 GB',
        downloads: '2.1M',
        summary: 'Crisp English transcription with automatic punctuation',
        streaming: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'parakeet-tdt-v3',
        name: 'Parakeet TDT 0.6B v3',
        company: 'NVIDIA',
        providerKey: 'parakeet',
        params: '0.6B',
        quant: 'F16',
        size: '1.20 GB',
        downloads: '925K',
        summary: 'Multilingual fast TDT speech recognition model',
        streaming: true,
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'parakeet-ultra',
        name: 'Parakeet Ultra',
        company: 'NVIDIA',
        providerKey: 'parakeet',
        params: '0.6B',
        quant: 'F16',
        size: '1.20 GB',
        downloads: '3.5M',
        summary: 'Top-ranked accuracy for noisy environments',
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'whisper-medium',
        name: 'Whisper Medium',
        company: 'OpenAI',
        providerKey: 'whisper',
        params: '769M',
        quant: 'F16',
        size: '1.47 GB',
        downloads: '680K',
        summary: 'Studio-grade multilingual transcription on 6 GB+ RAM',
        logo: require('../../assets/setup-icons/voice-model.png'),
    },
    {
        id: 'whisper-large-v3-turbo',
        name: 'Whisper Large v3 Turbo',
        company: 'OpenAI',
        providerKey: 'whisper',
        params: '809M',
        quant: 'F16',
        size: '1.55 GB',
        downloads: '800K',
        summary: 'Fast pruned Whisper v3 with near-flagship accuracy',
        logo: require('../../assets/setup-icons/voice-model.png'),
    },
    {
        id: 'whisper-large-v3',
        name: 'Whisper Large v3',
        company: 'OpenAI',
        providerKey: 'whisper',
        params: '1.55B',
        quant: 'F16',
        size: '2.96 GB',
        downloads: '1.3M',
        summary: 'Flagship Whisper model for 8 GB+ RAM devices',
        logo: require('../../assets/setup-icons/voice-model.png'),
    },
];

interface DeviceSpecsInfo {
    brand?: string;
    manufacturer?: string;
    model?: string;
    device?: string;
    hardware?: string;
    abi?: string;
    androidRelease?: string;
    sdkInt?: number;
    cpuCores?: number;
    totalRamBytes?: number;
    availRamBytes?: number;
    totalRomBytes?: number;
    availRomBytes?: number;
}

function formatBytes(bytes?: number): string {
    if (!bytes || bytes <= 0) return 'Unavailable';
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
    const mb = bytes / (1024 * 1024);
    return `${Math.round(mb)} MB`;
}

function formatDownloads(count?: number): string {
    if (!count || count <= 0) return '1K+';
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${Math.round(count / 1_000)}K`;
    return `${count}`;
}

function extractQuant(filename: string): string {
    const match = filename.match(/(Q\d+_[A-Z0-9_]+|F16|F32|BF16)/i);
    return match ? match[1].toUpperCase() : 'GGUF';
}

const VOICE_ONLY_PATTERN =
    /(whisper|moonshine|parakeet|kokoro|piper|tts|speech|audio|voice|asr|stt|wav2vec|hubert|silero)/i;
const NON_VOICE_PATTERN =
    /(diffusion|flux|sdxl|stable-diffusion|controlnet|lora|vision|vlm|llava|embedding|rerank|coder|deepseek-r1|llama-3|gemma-3)/i;

function isVoiceModelRepo(
    repoId: string,
    pipelineTag?: string,
    tags?: string[],
    allowDirect = false,
): boolean {
    if (NON_VOICE_PATTERN.test(repoId)) return false;
    const tagList = (tags || []).map((t) => t.toLowerCase());
    if (
        pipelineTag === 'automatic-speech-recognition' ||
        pipelineTag === 'text-to-speech' ||
        pipelineTag === 'audio-to-audio' ||
        tagList.includes('automatic-speech-recognition') ||
        tagList.includes('text-to-speech')
    ) {
        return true;
    }
    if (VOICE_ONLY_PATTERN.test(repoId)) return true;
    return allowDirect && !pipelineTag;
}

function extractRepoFromInput(raw: string): string | null {
    const cleaned = raw.trim().replace(/^https?:\/\/huggingface\.co\//i, '').replace(/\/+$/, '');
    const match = cleaned.match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/);
    return match ? match[1] : null;
}

function parseSizeGb(size: string, name: string): number {
    const match = size.match(/([\d.]+)\s*(GB|MB)/i);
    if (match) {
        const val = parseFloat(match[1]);
        if (!Number.isNaN(val)) {
            return match[2].toUpperCase() === 'MB' ? val / 1024 : val;
        }
    }
    const paramMatch = name.match(/(\d+(?:\.\d+)?)\s*B\b/i);
    if (paramMatch) return parseFloat(paramMatch[1]) * 0.65;
    return 0.5;
}

function estimateResponseMetrics(
    sizeGb: number,
    specs: DeviceSpecsInfo | null,
): { responseTime: string; firstToken: string; speedRating: string } {
    const cores = specs?.cpuCores || 6;
    const coreBoost = Math.min(1.45, Math.max(0.7, cores / 6));
    const rtf = Math.max(1.2, Math.round((8 / Math.max(0.12, sizeGb)) * coreBoost));
    const firstWord = Math.max(0.1, sizeGb * 0.45 / coreBoost).toFixed(1);
    const speedRating =
        rtf >= 12 ? 'Real-Time+' : rtf >= 5 ? 'Real-Time' : rtf >= 2 ? 'Smooth' : 'Slow';
    return {
        responseTime: `~${rtf}x real-time`,
        firstToken: `~${firstWord}s`,
        speedRating,
    };
}

function getMinRamGb(sizeGb: number): number {
    return Math.max(1.0, Math.ceil((sizeGb * 1.45 + 0.9) * 2) / 2);
}

type CompatTier = 'perfect' | 'tight' | 'incompatible';

interface ModelCompat {
    tier: CompatTier;
    sizeGb: number;
    minRamGb: number;
    pillLabel: string;
    detail: string;
}

function getModelCompatibility(
    item: VoiceModelItem,
    specs: DeviceSpecsInfo | null,
): ModelCompat {
    const sizeGb = parseSizeGb(item.size, item.name);
    const minRamGb = getMinRamGb(sizeGb);
    const totalRamGb = specs?.totalRamBytes ? specs.totalRamBytes / (1024 ** 3) : null;
    const availRomGb = specs?.availRomBytes ? specs.availRomBytes / (1024 ** 3) : null;

    if (availRomGb !== null && availRomGb < sizeGb + 0.25) {
        return {
            tier: 'incompatible',
            sizeGb,
            minRamGb,
            pillLabel: 'Low ROM',
            detail: `Needs ${item.size} free · only ${availRomGb.toFixed(1)} GB storage left`,
        };
    }
    if (totalRamGb !== null && totalRamGb < minRamGb - 0.35) {
        return {
            tier: 'incompatible',
            sizeGb,
            minRamGb,
            pillLabel: 'Too heavy',
            detail: `Needs ${minRamGb} GB+ RAM · device has ${totalRamGb.toFixed(1)} GB`,
        };
    }
    if (totalRamGb !== null && totalRamGb < minRamGb + 0.8) {
        return {
            tier: 'tight',
            sizeGb,
            minRamGb,
            pillLabel: 'Tight fit',
            detail: `Runs tight on ${totalRamGb.toFixed(1)} GB RAM · may be slower`,
        };
    }
    return {
        tier: 'perfect',
        sizeGb,
        minRamGb,
        pillLabel: item.recommended ? 'Recommended' : 'Works great',
        detail: item.summary,
    };
}

function SkeletonRows({ isDark }: { isDark: boolean }) {
    const pulse = useRef(new Animated.Value(0.42)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, {
                    toValue: 0.9,
                    duration: 650,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: true,
                }),
                Animated.timing(pulse, {
                    toValue: 0.42,
                    duration: 650,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [pulse]);

    const blockBg = isDark ? '#21353B' : '#E5E7EB';

    return (
        <AppleCard>
            {[0, 1, 2].map((index) => (
                <View key={index}>
                    <View style={styles.modelRow}>
                        <Animated.View
                            style={[
                                styles.skeletonIcon,
                                { backgroundColor: blockBg, opacity: pulse },
                            ]}
                        />
                        <View style={styles.modelInfo}>
                            <Animated.View
                                style={[
                                    styles.skeletonTitle,
                                    { backgroundColor: blockBg, opacity: pulse },
                                ]}
                            />
                            <Animated.View
                                style={[
                                    styles.skeletonSub,
                                    { backgroundColor: blockBg, opacity: pulse },
                                ]}
                            />
                        </View>
                        <Animated.View
                            style={[
                                styles.skeletonPill,
                                { backgroundColor: blockBg, opacity: pulse },
                            ]}
                        />
                    </View>
                    {index < 2 ? (
                        <View style={[styles.divider, isDark && styles.dividerDark]} />
                    ) : null}
                </View>
            ))}
        </AppleCard>
    );
}

interface VoiceModelDownloadProps {
    visible: boolean;
    onInstalledChange?: (hasInstalled: boolean) => void;
    onViewingModelChange?: (viewing: boolean) => void;
    onDownloadingModelChange?: (downloading: boolean) => void;
    onContinue?: () => void;
    closeModelRef?: React.MutableRefObject<(() => void) | null>;
    closeDownloadingRef?: React.MutableRefObject<(() => void) | null>;
}

export default function VoiceModelDownload({
    visible,
    onInstalledChange,
    onViewingModelChange,
    onDownloadingModelChange,
    onContinue,
    closeModelRef,
    closeDownloadingRef,
}: VoiceModelDownloadProps) {
    const isDark = useColorScheme() === 'dark';
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const [query, setQuery] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [provider, setProvider] = useState<FilterKey>('all');
    const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
    const [customModels, setCustomModels] = useState<VoiceModelItem[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [fetchingInfoId, setFetchingInfoId] = useState<string | null>(null);
    const [selectedModelInfo, setSelectedModelInfo] = useState<ModelDetailData | null>(null);
    const [downloadViewModel, setDownloadViewModel] = useState<ModelDetailData | null>(null);
    const [cachedDownload, setCachedDownload] = useState<{
        modelId: string;
        status: 'downloading' | 'paused' | 'error';
        percent: number;
    } | null>(null);
    const [isFiltering, setIsFiltering] = useState(false);
    const [isEntering, setIsEntering] = useState(false);
    const [specsOpen, setSpecsOpen] = useState(false);
    const [deviceSpecs, setDeviceSpecs] = useState<DeviceSpecsInfo | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [importRepo, setImportRepo] = useState('');
    const [importLoading, setImportLoading] = useState(false);
    const [importError, setImportError] = useState('');
    const [hfResults, setHfResults] = useState<HfFetchedItem[]>([]);
    const inputRef = useRef<TextInput>(null);
    const hfInputRef = useRef<TextInput>(null);
    const listRef = useRef<ScrollView>(null);
    const filterScrollRef = useRef<ScrollView>(null);
    const enterAnim = useRef(new Animated.Value(0)).current;
    const enterBlurAnim = useRef(new Animated.Value(0)).current;
    const listBlurAnim = useRef(new Animated.Value(1)).current;
    const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const prevViewingRef = useRef(false);

    useEffect(() => {
        if (!visible) {
            enterAnim.setValue(0);
            enterBlurAnim.setValue(0);
            setIsEntering(false);
            return;
        }
        listRef.current?.scrollTo({ y: 0, animated: false });
        enterAnim.setValue(0);
        if (SUPPORTS_BLUR) {
            enterBlurAnim.setValue(0);
            setIsEntering(true);
            Animated.timing(enterBlurAnim, {
                toValue: 1,
                duration: 360,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: false,
            }).start(({ finished }) => {
                if (finished) setIsEntering(false);
            });
        }
        Animated.timing(enterAnim, {
            toValue: 1,
            duration: 320,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [visible, enterAnim, enterBlurAnim]);

    useEffect(() => {
        let mounted = true;
        Promise.all([
            AsyncStorage.getItem(STORAGE_KEY),
            AsyncStorage.getItem(ACTIVE_MODEL_KEY),
            AsyncStorage.getItem(CUSTOM_MODELS_KEY),
            AsyncStorage.getItem(VOICE_FILES_STORAGE_KEY),
            AsyncStorage.getItem(ACTIVE_VOICE_DOWNLOAD_MODEL_KEY),
            NativeModules.RivoModelDownloader?.getDownloadState?.(null),
        ])
            .then(async ([rawList, rawActive, rawCustom, rawFiles, rawResumeModel, nativeState]) => {
                if (!mounted) return;
                let verifiedIds: string[] = [];
                if (rawList) {
                    const parsed = JSON.parse(rawList);
                    if (Array.isArray(parsed)) {
                        const downloader = NativeModules.RivoModelDownloader as
                            | {
                                isDownloaded?: (
                                    filename: string,
                                    expectedBytes: number,
                                ) => Promise<{ exists: boolean }>;
                            }
                            | undefined;
                        const fileMap = rawFiles
                            ? (JSON.parse(rawFiles) as Record<
                                string,
                                { filename?: string; sizeBytes?: number }
                            >)
                            : {};
                        if (downloader?.isDownloaded) {
                            const verified: string[] = [];
                            for (const id of parsed) {
                                const meta = fileMap[id];
                                if (!meta?.filename) continue;
                                try {
                                    const res = await downloader.isDownloaded(
                                        meta.filename,
                                        meta.sizeBytes ?? 0,
                                    );
                                    if (res.exists) verified.push(id);
                                } catch {
                                }
                            }
                            if (!mounted) return;
                            verifiedIds = verified;
                            setDownloadedIds(verified);
                            if (verified.length !== parsed.length) {
                                AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(verified)).catch(() => { });
                            }
                        } else {
                            verifiedIds = parsed;
                            setDownloadedIds(parsed);
                        }
                    }
                }
                if (rawActive) setActiveId(rawActive);
                if (rawResumeModel && nativeState) {
                    const st = nativeState.status as string | undefined;
                    if (st === 'downloading' || st === 'paused' || st === 'error') {
                        const written = Number(nativeState.bytesWritten ?? 0);
                        const total = Number(nativeState.totalBytes ?? 0);
                        const pct = total > 0 ? Math.min(99, Math.max(0, Math.round((written / total) * 100))) : 0;
                        if (nativeState.modelId) {
                            setCachedDownload({
                                modelId: nativeState.modelId as string,
                                status: st,
                                percent: pct,
                            });
                        }
                    }
                    if (st === 'downloading' || st === 'paused' || st === 'done' || st === 'error') {
                        try {
                            const saved = JSON.parse(rawResumeModel) as ModelDetailData;
                            const builtIn = VOICE_MODELS.find((m) => m.id === saved.id);
                            const restored: ModelDetailData = {
                                ...saved,
                                logo: builtIn?.logo || require('../../assets/hugging-face.png'),
                            };
                            if (st === 'done' && saved.id && !verifiedIds.includes(saved.id)) {
                                const next = [...verifiedIds, saved.id];
                                setDownloadedIds(next);
                                setActiveId(saved.id);
                                AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => { });
                                AsyncStorage.setItem(ACTIVE_MODEL_KEY, saved.id).catch(() => { });
                            }
                            setSelectedModelInfo(restored);
                            setDownloadViewModel(restored);
                        } catch {
                        }
                    }
                }
                if (rawCustom) {
                    const parsedCustom = JSON.parse(rawCustom);
                    if (Array.isArray(parsedCustom)) {
                        setCustomModels(
                            parsedCustom.map((item) => ({
                                ...item,
                                logo: require('../../assets/hugging-face.png'),
                            })),
                        );
                    }
                }
            })
            .catch(() => { });
        return () => {
            mounted = false;
            if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
        };
    }, []);

    useEffect(() => {
        const downloader = NativeModules.RivoModelDownloader as
            | {
                getDownloadState?: (id: string | null) => Promise<{
                    status?: string;
                    modelId?: string;
                    bytesWritten?: number;
                    totalBytes?: number;
                }>;
            }
            | undefined;
        if (!downloader) return;

        const syncState = () => {
            downloader
                .getDownloadState?.(null)
                .then((snap) => {
                    const st = snap?.status;
                    if ((st === 'downloading' || st === 'paused' || st === 'error') && snap?.modelId) {
                        const isVoice =
                            VOICE_MODELS.some((m) => m.id === snap.modelId) ||
                            customModels.some((m) => m.id === snap.modelId);
                        if (!isVoice) return;
                        const written = Number(snap.bytesWritten ?? 0);
                        const total = Number(snap.totalBytes ?? 0);
                        const pct = total > 0 ? Math.min(99, Math.max(0, Math.round((written / total) * 100))) : 0;
                        setCachedDownload({
                            modelId: snap.modelId,
                            status: st,
                            percent: pct,
                        });
                    } else {
                        setCachedDownload(null);
                    }
                })
                .catch(() => { });
        };

        syncState();
        const emitter = new NativeEventEmitter(NativeModules.RivoModelDownloader);
        const sub = emitter.addListener(
            'RivoModelDownloadProgress',
            (snap: {
                status?: string;
                modelId?: string;
                bytesWritten?: number;
                totalBytes?: number;
            }) => {
                const st = snap?.status;
                if ((st === 'downloading' || st === 'paused' || st === 'error') && snap?.modelId) {
                    const isVoice =
                        VOICE_MODELS.some((m) => m.id === snap.modelId) ||
                        customModels.some((m) => m.id === snap.modelId);
                    if (!isVoice) return;
                    const written = Number(snap.bytesWritten ?? 0);
                    const total = Number(snap.totalBytes ?? 0);
                    const pct = total > 0 ? Math.min(99, Math.max(0, Math.round((written / total) * 100))) : 0;
                    setCachedDownload({
                        modelId: snap.modelId,
                        status: st,
                        percent: pct,
                    });
                } else if (st === 'done' || st === 'cancelled' || st === 'idle') {
                    setCachedDownload(null);
                }
            },
        );
        return () => sub.remove();
    }, [downloadViewModel, customModels]);

    useEffect(() => {
        onInstalledChange?.(downloadedIds.length > 0);
    }, [downloadedIds.length, onInstalledChange]);

    useEffect(() => {
        onViewingModelChange?.(Boolean(selectedModelInfo));
        const isViewing = Boolean(selectedModelInfo);
        if (prevViewingRef.current && !isViewing && visible) {
            enterAnim.setValue(0.55);
            Animated.timing(enterAnim, {
                toValue: 1,
                duration: 280,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: true,
            }).start();
            if (SUPPORTS_BLUR) {
                enterBlurAnim.setValue(0);
                setIsEntering(true);
                Animated.timing(enterBlurAnim, {
                    toValue: 1,
                    duration: 320,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: false,
                }).start(({ finished }) => {
                    if (finished) setIsEntering(false);
                });
            }
        }
        prevViewingRef.current = isViewing;
    }, [selectedModelInfo, onViewingModelChange, visible, enterAnim, enterBlurAnim]);

    useEffect(() => {
        onDownloadingModelChange?.(Boolean(downloadViewModel));
    }, [downloadViewModel, onDownloadingModelChange]);

    useEffect(() => {
        if (closeModelRef) {
            closeModelRef.current = () => setSelectedModelInfo(null);
        }
    }, [closeModelRef]);

    useEffect(() => {
        if (closeDownloadingRef) {
            closeDownloadingRef.current = () => setDownloadViewModel(null);
        }
    }, [closeDownloadingRef]);

    useEffect(() => {
        let mounted = true;
        NativeModules.RivoDeviceSpecs?.getSpecs?.()
            .then((specs: DeviceSpecsInfo) => {
                if (mounted && specs) setDeviceSpecs(specs);
            })
            .catch(() => { });
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (!importOpen) return undefined;
        const trimmed = importRepo.trim();
        const controller = new AbortController();

        const timer = setTimeout(async () => {
            setImportLoading(true);
            setImportError('');
            try {
                const directRepo = extractRepoFromInput(trimmed);
                if (directRepo) {
                    const [metaRes, treeRes] = await Promise.all([
                        fetch(`https://huggingface.co/api/models/${directRepo}`, {
                            signal: controller.signal,
                        }),
                        fetch(`https://huggingface.co/api/models/${directRepo}/tree/main?recursive=true`, {
                            signal: controller.signal,
                        }),
                    ]);
                    if (!metaRes.ok) throw new Error('Repository not found on Hugging Face.');
                    const meta = (await metaRes.json()) as {
                        id?: string;
                        downloads?: number;
                        likes?: number;
                        pipeline_tag?: string;
                        tags?: string[];
                    };
                    if (!isVoiceModelRepo(directRepo, meta.pipeline_tag, meta.tags, true)) {
                        throw new Error('Only voice / speech GGUF models can be imported here.');
                    }
                    const files = treeRes.ok
                        ? ((await treeRes.json()) as { path?: string; size?: number }[])
                        : [];
                    const ggufFiles = files
                        .filter(
                            (f) =>
                                f.path?.toLowerCase().endsWith('.gguf') &&
                                !NON_VOICE_PATTERN.test(f.path) &&
                                !/-\d{5}-of-\d{5}\.gguf$/i.test(f.path),
                        )
                        .slice(0, 12);

                    if (ggufFiles.length === 0) {
                        const modelName = directRepo.split('/').pop() || directRepo;
                        const fallbackRes = await fetch(
                            `https://huggingface.co/api/models?search=${encodeURIComponent(modelName)}&filter=gguf&sort=downloads&direction=-1&limit=12`,
                            { signal: controller.signal },
                        );
                        const fallbackRows = fallbackRes.ok
                            ? ((await fallbackRes.json()) as {
                                id?: string;
                                downloads?: number;
                                likes?: number;
                                pipeline_tag?: string;
                                tags?: string[];
                            }[])
                            : [];
                        const matchingGgufs = fallbackRows.filter(
                            (r) =>
                                Boolean(r.id) &&
                                isVoiceModelRepo(r.id as string, r.pipeline_tag, r.tags),
                        );
                        if (matchingGgufs.length === 0) {
                            throw new Error('No voice GGUF files found in this repository.');
                        }
                        setImportError(`No GGUF in ${directRepo} — showing GGUF versions:`);
                        setHfResults(
                            matchingGgufs.map((r) => ({
                                id: r.id as string,
                                name: (r.id as string).split('/').pop() || (r.id as string),
                                repo: r.id as string,
                                quant: 'GGUF',
                                size: 'Hugging Face',
                                downloads: formatDownloads(r.downloads),
                                likes: r.likes ?? 0,
                            })),
                        );
                    } else {
                        setHfResults(
                            ggufFiles.map((f) => ({
                                id: `${directRepo}/${f.path}`,
                                name: f.path?.split('/').pop()?.replace(/\.gguf$/i, '') || directRepo,
                                repo: directRepo,
                                quant: extractQuant(f.path || ''),
                                size: formatBytes(f.size),
                                downloads: formatDownloads(meta.downloads),
                                likes: meta.likes ?? 0,
                            })),
                        );
                    }
                } else {
                    const searchTerm = trimmed || 'whisper gguf';
                    const res = await fetch(
                        `https://huggingface.co/api/models?search=${encodeURIComponent(searchTerm)}&filter=gguf&sort=downloads&direction=-1&limit=24`,
                        { signal: controller.signal },
                    );
                    if (!res.ok) throw new Error('Could not reach Hugging Face.');
                    const rows = (await res.json()) as {
                        id?: string;
                        downloads?: number;
                        likes?: number;
                        pipeline_tag?: string;
                        tags?: string[];
                    }[];
                    setHfResults(
                        rows
                            .filter(
                                (r) =>
                                    Boolean(r.id) &&
                                    isVoiceModelRepo(r.id as string, r.pipeline_tag, r.tags),
                            )
                            .slice(0, 12)
                            .map((r) => ({
                                id: r.id as string,
                                name: (r.id as string).split('/').pop() || (r.id as string),
                                repo: r.id as string,
                                quant: 'GGUF',
                                size: 'Hugging Face',
                                downloads: formatDownloads(r.downloads),
                                likes: r.likes ?? 0,
                            })),
                    );
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setHfResults([]);
                    const rawMsg =
                        err instanceof Error ? err.message : 'Unable to fetch Hugging Face models.';
                    const isNetworkErr =
                        /UnknownHostException|Unable to resolve host|Network request failed|ConnectException|SocketTimeoutException|timed out|EAI_AGAIN/i.test(
                            rawMsg,
                        );
                    setImportError(
                        isNetworkErr
                            ? 'No internet connection or DNS unavailable. Check Wi-Fi / mobile data and try again.'
                            : rawMsg,
                    );
                }
            } finally {
                if (!controller.signal.aborted) setImportLoading(false);
            }
        }, 320);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [importOpen, importRepo]);

    const filteredModels = useMemo(() => {
        const q = query.trim().toLowerCase();
        const allModels = [...customModels, ...VOICE_MODELS];
        const tierRank: Record<CompatTier, number> = {
            perfect: 0,
            tight: 1,
            incompatible: 2,
        };
        return allModels
            .map((item) => ({ item, compat: getModelCompatibility(item, deviceSpecs) }))
            .filter(({ item, compat }) => {
                if (provider === 'recommended') {
                    if (compat.tier !== 'perfect') return false;
                } else if (provider === 'streaming') {
                    if (!item.streaming) return false;
                } else if (provider === 'tts') {
                    if (!item.tts) return false;
                } else if (provider !== 'all' && item.providerKey !== provider) {
                    return false;
                }
                if (!q) return true;
                return (
                    item.name.toLowerCase().includes(q) ||
                    item.company.toLowerCase().includes(q) ||
                    item.params.toLowerCase().includes(q) ||
                    item.summary.toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (provider === 'recommended') {
                    return a.compat.sizeGb - b.compat.sizeGb;
                }
                const aImported = Number(Boolean(a.item.imported || a.item.id.startsWith('hf-voice-')));
                const bImported = Number(Boolean(b.item.imported || b.item.id.startsWith('hf-voice-')));
                if (bImported !== aImported) return bImported - aImported;
                const rankDiff = tierRank[a.compat.tier] - tierRank[b.compat.tier];
                if (rankDiff !== 0) return rankDiff;
                if (a.compat.tier !== 'incompatible') {
                    const recDiff = Number(Boolean(b.item.recommended)) - Number(Boolean(a.item.recommended));
                    if (recDiff !== 0) return recDiff;
                }
                return a.compat.sizeGb - b.compat.sizeGb;
            });
    }, [query, provider, customModels, deviceSpecs]);

    const handleImportHfItem = (hf: HfFetchedItem) => {
        if (!isVoiceModelRepo(hf.repo) || NON_VOICE_PATTERN.test(hf.name)) {
            setImportError('Only voice / speech GGUF models can be imported.');
            return;
        }
        const newId = `hf-voice-${hf.id}`;
        const existing = customModels.find((m) => m.id === newId);
        if (!existing) {
            const newModel: VoiceModelItem = {
                id: newId,
                name: hf.name,
                company: hf.repo.split('/')[0] || 'Hugging Face',
                providerKey: 'huggingface',
                params: hf.quant,
                quant: hf.quant,
                size: hf.size,
                downloads: hf.downloads,
                summary: hf.repo,
                streaming: /moonshine|parakeet|streaming/i.test(hf.name),
                tts: /kokoro|piper|tts/i.test(hf.name),
                imported: true,
                logo: require('../../assets/hugging-face.png'),
            };
            const nextCustom = [newModel, ...customModels];
            setCustomModels(nextCustom);
            AsyncStorage.setItem(
                CUSTOM_MODELS_KEY,
                JSON.stringify(nextCustom.map(({ logo: _logo, ...rest }) => rest)),
            ).catch(() => { });
        }

        setProvider('all');
        setQuery('');
        Keyboard.dismiss();
        setImportOpen(false);
        setTimeout(() => {
            listRef.current?.scrollTo({ y: 0, animated: true });
        }, 120);
    };

    const handleOpenModelInfo = async (item: VoiceModelItem, compat: ModelCompat) => {
        if (fetchingInfoId || downloadingId) return;
        setFetchingInfoId(item.id);
        let liveSize = item.size;
        let liveDownloads = item.downloads;
        let liveLikes: number | undefined;
        let liveQuant = item.quant;
        const isHfRepo = item.summary.includes('/');

        try {
            if (isHfRepo) {
                const repo = item.summary;
                const [metaRes, treeRes] = await Promise.all([
                    fetch(`https://huggingface.co/api/models/${repo}`),
                    fetch(`https://huggingface.co/api/models/${repo}/tree/main?recursive=true`),
                ]);
                if (metaRes.ok) {
                    const meta = (await metaRes.json()) as {
                        downloads?: number;
                        likes?: number;
                    };
                    if (meta.downloads) liveDownloads = formatDownloads(meta.downloads);
                    if (typeof meta.likes === 'number') liveLikes = meta.likes;
                }
                if (treeRes.ok) {
                    const files = (await treeRes.json()) as { path?: string; size?: number }[];
                    const ggufs = files.filter(
                        (f) =>
                            f.path?.toLowerCase().endsWith('.gguf') &&
                            !NON_VOICE_PATTERN.test(f.path) &&
                            !/-\d{5}-of-\d{5}\.gguf$/i.test(f.path),
                    );
                    const preferred =
                        ggufs.find((f) => /q8_0|q5_0|q4_k_m/i.test(f.path || '')) || ggufs[0];
                    if (preferred) {
                        if (preferred.size) liveSize = formatBytes(preferred.size);
                        liveQuant = extractQuant(preferred.path || '');
                    }
                }
            } else {
                await new Promise((resolve) => setTimeout(resolve, 260));
            }
        } catch {
        }

        const effectiveSizeGb = parseSizeGb(liveSize, item.name);
        const metrics = estimateResponseMetrics(effectiveSizeGb, deviceSpecs);
        const updatedItem = { ...item, size: liveSize, quant: liveQuant };
        const liveCompat = getModelCompatibility(updatedItem, deviceSpecs);

        setFetchingInfoId(null);
        setSelectedModelInfo({
            id: item.id,
            name: item.name,
            ownedBy: item.company,
            params: item.params,
            quant: liveQuant,
            size: liveSize,
            downloads: liveDownloads,
            likes: liveLikes,
            summary: isHfRepo ? `Hugging Face repository ${item.summary}` : item.summary,
            repo: isHfRepo ? item.summary : undefined,
            reasoning: item.streaming,
            compatTier: liveCompat.tier,
            compatLabel: liveCompat.pillLabel,
            compatDetail: liveCompat.detail,
            responseTime: metrics.responseTime,
            firstToken: metrics.firstToken,
            speedRating: metrics.speedRating,
            phoneName,
            logo: item.logo,
        });
    };

    const handleResumeFromList = (item: VoiceModelItem, compat: ModelCompat) => {
        const effectiveSizeGb = parseSizeGb(item.size, item.name);
        const metrics = estimateResponseMetrics(effectiveSizeGb, deviceSpecs);
        const isHfRepo = item.summary.includes('/');
        const detail: ModelDetailData = {
            id: item.id,
            name: item.name,
            ownedBy: item.company,
            params: item.params,
            quant: item.quant,
            size: item.size,
            downloads: item.downloads,
            summary: isHfRepo ? `Hugging Face repository ${item.summary}` : item.summary,
            repo: isHfRepo ? item.summary : undefined,
            reasoning: item.streaming,
            compatTier: compat.tier,
            compatLabel: compat.pillLabel,
            compatDetail: compat.detail,
            responseTime: metrics.responseTime,
            firstToken: metrics.firstToken,
            speedRating: metrics.speedRating,
            phoneName,
            logo: item.logo,
        };
        setSelectedModelInfo(detail);
        setDownloadViewModel(detail);
    };

    const handleUninstallModel = async (modelId: string) => {
        try {
            const rawFiles = await AsyncStorage.getItem(VOICE_FILES_STORAGE_KEY);
            const fileMap = rawFiles
                ? (JSON.parse(rawFiles) as Record<string, { filename?: string }>)
                : {};
            const entry = fileMap[modelId];
            if (entry?.filename) {
                const downloader = NativeModules.RivoModelDownloader as
                    | { deleteModel?: (filename: string) => Promise<boolean> }
                    | undefined;
                await downloader?.deleteModel?.(entry.filename);
            }
            delete fileMap[modelId];
            await AsyncStorage.setItem(VOICE_FILES_STORAGE_KEY, JSON.stringify(fileMap));
        } catch {
        }
        await AsyncStorage.removeItem(ACTIVE_VOICE_DOWNLOAD_MODEL_KEY).catch(() => { });
        setDownloadedIds((prev) => {
            const next = prev.filter((id) => id !== modelId);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => { });
            if (activeId === modelId) {
                const fallback = next[0] || null;
                setActiveId(fallback);
                if (fallback) {
                    AsyncStorage.setItem(ACTIVE_MODEL_KEY, fallback).catch(() => { });
                } else {
                    AsyncStorage.removeItem(ACTIVE_MODEL_KEY).catch(() => { });
                }
            }
            return next;
        });
    };

    const handleSelectProvider = (key: FilterKey) => {
        if (key === provider) return;
        setProvider(key);
        listBlurAnim.setValue(0);
        setIsFiltering(true);
        Animated.timing(listBlurAnim, {
            toValue: 1,
            duration: 280,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: !SUPPORTS_BLUR,
        }).start(({ finished }) => {
            if (finished) setIsFiltering(false);
        });
    };

    const translateY = enterAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [28, 0],
    });
    const enterBlurRadius = enterBlurAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [16, 0],
    });
    const listTranslateY = listBlurAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [10, 0],
    });
    const listBlurRadius = listBlurAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [12, 0],
    });
    const tileBg = isDark ? '#1D2D33' : '#F4F5F7';
    const phoneName = deviceSpecs
        ? `${deviceSpecs.manufacturer || deviceSpecs.brand || 'Android'} ${deviceSpecs.model || ''}`.trim()
        : 'Android Device';
    const specRows = [
        { label: 'Device', value: phoneName },
        { label: 'Chipset', value: deviceSpecs?.hardware || deviceSpecs?.device || 'ARM64' },
        { label: 'Architecture', value: deviceSpecs?.abi || 'arm64-v8a' },
        { label: 'CPU Cores', value: deviceSpecs?.cpuCores ? `${deviceSpecs.cpuCores} cores` : 'Unavailable' },
        { label: 'Total RAM', value: formatBytes(deviceSpecs?.totalRamBytes) },
        { label: 'Available RAM', value: formatBytes(deviceSpecs?.availRamBytes) },
        { label: 'Total Storage', value: formatBytes(deviceSpecs?.totalRomBytes) },
        { label: 'Free Storage', value: formatBytes(deviceSpecs?.availRomBytes) },
        { label: 'Android', value: deviceSpecs?.androidRelease ? `Android ${deviceSpecs.androidRelease}` : 'Android' },
    ];

    return (
        <Animated.View
            pointerEvents={visible ? 'auto' : 'none'}
            style={[
                styles.container,
                {
                    width,
                    height,
                    paddingTop: insets.top + 68,
                    paddingBottom: Math.max(24, insets.bottom + 16),
                    opacity: enterAnim,
                    transform: [{ translateY }],
                },
            ]}
        >
            <Animated.View
                style={[
                    styles.innerBlurWrap,
                    isEntering && SUPPORTS_BLUR && { filter: [{ blur: enterBlurRadius }] },
                ]}
            >
                {downloadViewModel ? (
                    <VoiceModelDownloadingView
                        model={downloadViewModel}
                        isDownloaded={downloadedIds.includes(downloadViewModel.id)}
                        onContinue={onContinue}
                        onUninstall={() => handleUninstallModel(downloadViewModel.id)}
                        onComplete={(modelId) => {
                            setDownloadedIds((prev) => {
                                const next = prev.includes(modelId) ? prev : [...prev, modelId];
                                AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => { });
                                return next;
                            });
                            setActiveId(modelId);
                            AsyncStorage.setItem(ACTIVE_MODEL_KEY, modelId).catch(() => { });
                        }}
                    />
                ) : selectedModelInfo ? (
                    <VoiceModelInfoView
                        model={selectedModelInfo}
                        isDownloaded={downloadedIds.includes(selectedModelInfo.id)}
                        isDownloading={downloadingId === selectedModelInfo.id}
                        resumePercent={
                            cachedDownload?.modelId === selectedModelInfo.id
                                ? cachedDownload.percent
                                : undefined
                        }
                        onDownload={() => setDownloadViewModel(selectedModelInfo)}
                        onContinue={onContinue}
                        onUninstall={() => handleUninstallModel(selectedModelInfo.id)}
                    />
                ) : (
                    <>
                        <ScrollView
                            ref={listRef}
                            style={styles.scroll}
                            contentContainerStyle={[
                                styles.scrollContent,
                                { paddingBottom: Math.max(108, insets.bottom + 96) },
                            ]}
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="always"
                            stickyHeaderIndices={[1]}
                        >
                            <View style={styles.titleSection}>
                                <Text style={[styles.title, isDark && styles.titleDark]}>
                                    Download Voice Model
                                </Text>
                                <Text style={[styles.subtitle, isDark && styles.subtitleDark]}>
                                    Pick a local GGUF speech or TTS model to run offline.
                                </Text>
                            </View>

                            <View style={[styles.stickyControls, isDark && styles.stickyControlsDark]}>
                                <Pressable
                                    onPress={() => inputRef.current?.focus()}
                                    style={[
                                        styles.searchBar,
                                        isDark && styles.searchBarDark,
                                        searchFocused && (isDark ? styles.searchBarFocusedDark : styles.searchBarFocused),
                                    ]}
                                >
                                    <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35"
                                            fill="none"
                                            stroke={isDark ? '#94A3B8' : '#8E8E93'}
                                            strokeWidth={2.2}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>
                                    <TextInput
                                        ref={inputRef}
                                        value={query}
                                        onChangeText={setQuery}
                                        onFocus={() => setSearchFocused(true)}
                                        onBlur={() => setSearchFocused(false)}
                                        placeholder="Search voice models or providers"
                                        placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
                                        selectionColor={isDark ? '#0A84FF' : '#007AFF'}
                                        returnKeyType="search"
                                        onSubmitEditing={() => Keyboard.dismiss()}
                                        autoCorrect={false}
                                        autoCapitalize="none"
                                        blurOnSubmit={false}
                                        style={[styles.searchInput, isDark && styles.titleDark]}
                                    />
                                    {query.length > 0 ? (
                                        <UniversalButton
                                            onPress={() => setQuery('')}
                                            accessibilityRole="button"
                                            accessibilityLabel="Clear search"
                                            style={[styles.clearBtn, isDark && styles.clearBtnDark]}
                                        >
                                            <Svg width={11} height={11} viewBox="0 0 24 24" accessible={false}>
                                                <Path
                                                    d="M18 6 6 18M6 6l12 12"
                                                    fill="none"
                                                    stroke={isDark ? '#E2E8F0' : '#FFFFFF'}
                                                    strokeWidth={2.6}
                                                    strokeLinecap="round"
                                                />
                                            </Svg>
                                        </UniversalButton>
                                    ) : null}
                                </Pressable>

                                <ScrollView
                                    ref={filterScrollRef}
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    style={styles.filterRow}
                                    contentContainerStyle={styles.filterContent}
                                    keyboardShouldPersistTaps="handled"
                                >
                                    {PROVIDER_FILTERS.map((item) => {
                                        const selected = provider === item.key;
                                        return (
                                            <UniversalButton
                                                key={item.key}
                                                onPress={() => handleSelectProvider(item.key)}
                                                accessibilityRole="button"
                                                pressedScale={0.95}
                                                style={[
                                                    styles.filterPill,
                                                    isDark && styles.filterPillDark,
                                                    selected && (isDark ? styles.filterPillActiveDark : styles.filterPillActive),
                                                ]}
                                            >
                                                {item.key === 'all' ? (
                                                    <View style={styles.allLogoStack}>
                                                        {ALL_STACK_LOGOS.map((stackLogo, stackIndex) => (
                                                            <View
                                                                key={stackIndex}
                                                                style={[
                                                                    styles.stackCircle,
                                                                    {
                                                                        marginLeft: stackIndex === 0 ? 0 : -6,
                                                                        zIndex: stackIndex + 1,
                                                                        backgroundColor: isDark ? '#19282D' : '#FFFFFF',
                                                                        borderColor: selected
                                                                            ? (isDark ? '#132C47' : '#EAF3FF')
                                                                            : (isDark ? '#19282D' : '#F4F5F7'),
                                                                    },
                                                                ]}
                                                            >
                                                                <Image
                                                                    source={stackLogo}
                                                                    accessibilityElementsHidden
                                                                    style={styles.stackLogo}
                                                                    resizeMode="contain"
                                                                />
                                                            </View>
                                                        ))}
                                                    </View>
                                                ) : item.key === 'recommended' ? (
                                                    <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                                        <Path
                                                            d="M12 2.5l2.8 6.1 6.7.8-5 4.6 1.3 6.6L12 17.3l-5.8 3.3 1.3-6.6-5-4.6 6.7-.8z"
                                                            fill={selected ? (isDark ? '#60A5FA' : '#007AFF') : '#007AFF'}
                                                        />
                                                    </Svg>
                                                ) : item.key === 'streaming' ? (
                                                    <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                                        <Path
                                                            d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3"
                                                            fill="none"
                                                            stroke={selected ? (isDark ? '#60A5FA' : '#007AFF') : (isDark ? '#CBD5E1' : '#3A3A3C')}
                                                            strokeWidth={2.1}
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        />
                                                    </Svg>
                                                ) : item.key === 'tts' ? (
                                                    <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                                        <Path
                                                            d="M11 5L6 9H2v6h4l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6"
                                                            fill="none"
                                                            stroke={selected ? (isDark ? '#60A5FA' : '#007AFF') : (isDark ? '#CBD5E1' : '#3A3A3C')}
                                                            strokeWidth={2}
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        />
                                                    </Svg>
                                                ) : (
                                                    <Image
                                                        source={item.logo}
                                                        accessibilityElementsHidden
                                                        style={styles.filterLogo}
                                                        resizeMode="contain"
                                                    />
                                                )}
                                                <Text
                                                    style={[
                                                        styles.filterText,
                                                        isDark && styles.filterTextDark,
                                                        selected && (isDark ? styles.filterTextActiveDark : styles.filterTextActive),
                                                    ]}
                                                >
                                                    {item.label}
                                                </Text>
                                            </UniversalButton>
                                        );
                                    })}
                                </ScrollView>
                            </View>

                            <Animated.View
                                style={{
                                    opacity: listBlurAnim,
                                    transform: [{ translateY: listTranslateY }],
                                    ...(isFiltering && SUPPORTS_BLUR
                                        ? { filter: [{ blur: listBlurRadius }] }
                                        : null),
                                }}
                            >
                                {filteredModels.length === 0 ? (
                                    <View style={[styles.emptyCard, isDark && styles.emptyCardDark]}>
                                        <Text style={[styles.emptyTitle, isDark && styles.titleDark]}>
                                            No matching voice models
                                        </Text>
                                        <Text style={[styles.emptySubtitle, isDark && styles.mutedDark]}>
                                            Try searching by model name, provider, or Whisper / Moonshine / Parakeet.
                                        </Text>
                                    </View>
                                ) : (
                                    <AppleCard>
                                        {filteredModels.map(({ item, compat }, index) => {
                                            const isDownloaded = downloadedIds.includes(item.id);
                                            const isDownloading = downloadingId === item.id;
                                            const isCachedResume =
                                                !isDownloaded && cachedDownload?.modelId === item.id;
                                            const isSelected = activeId === item.id;
                                            const isIncompatible =
                                                compat.tier === 'incompatible' && !isDownloaded && !isCachedResume;

                                            return (
                                                <View key={item.id}>
                                                    <View style={[styles.modelRow, isIncompatible && styles.modelRowFaded]}>
                                                        <View style={[styles.logoTile, { backgroundColor: tileBg }]}>
                                                            <Image
                                                                source={item.logo}
                                                                accessibilityLabel={item.company}
                                                                style={styles.logo}
                                                                resizeMode="contain"
                                                            />
                                                        </View>

                                                        <View style={styles.modelInfo}>
                                                            <View style={styles.nameRow}>
                                                                <Text
                                                                    numberOfLines={1}
                                                                    style={[styles.modelName, isDark && styles.titleDark]}
                                                                >
                                                                    {item.name}
                                                                </Text>
                                                                {item.imported ? (
                                                                    <View style={[styles.importedBadge, isDark && styles.importedBadgeDark]}>
                                                                        <Text style={[styles.importedBadgeText, isDark && styles.importedBadgeTextDark]}>
                                                                            Imported
                                                                        </Text>
                                                                    </View>
                                                                ) : compat.tier === 'incompatible' ? (
                                                                    <View style={[styles.heavyBadge, isDark && styles.heavyBadgeDark]}>
                                                                        <Text style={[styles.heavyBadgeText, isDark && styles.heavyBadgeTextDark]}>
                                                                            {compat.pillLabel}
                                                                        </Text>
                                                                    </View>
                                                                ) : compat.tier === 'tight' ? (
                                                                    <View style={[styles.tightBadge, isDark && styles.tightBadgeDark]}>
                                                                        <Text style={[styles.tightBadgeText, isDark && styles.tightBadgeTextDark]}>
                                                                            Heavy
                                                                        </Text>
                                                                    </View>
                                                                ) : item.recommended ? (
                                                                    <View style={[styles.recBadge, isDark && styles.recBadgeDark]}>
                                                                        <Text style={[styles.recBadgeText, isDark && styles.recBadgeTextDark]}>
                                                                            Recommended
                                                                        </Text>
                                                                    </View>
                                                                ) : item.streaming ? (
                                                                    <View style={[styles.reasoningBadge, isDark && styles.reasoningBadgeDark]}>
                                                                        <Text style={[styles.reasoningBadgeText, isDark && styles.reasoningBadgeTextDark]}>
                                                                            Live STT
                                                                        </Text>
                                                                    </View>
                                                                ) : item.tts ? (
                                                                    <View style={[styles.reasoningBadge, isDark && styles.reasoningBadgeDark]}>
                                                                        <Text style={[styles.reasoningBadgeText, isDark && styles.reasoningBadgeTextDark]}>
                                                                            TTS
                                                                        </Text>
                                                                    </View>
                                                                ) : null}
                                                            </View>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={[styles.modelMeta, isDark && styles.mutedDark]}
                                                            >
                                                                {item.company} · {item.params} · {item.size}
                                                                {item.streaming ? ' · Live STT' : item.tts ? ' · TTS' : ''}
                                                                {' · ↓ '}
                                                                {item.downloads}
                                                            </Text>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={[
                                                                    styles.modelSummary,
                                                                    isDark && styles.mutedDark,
                                                                    isIncompatible && styles.incompatibleDetail,
                                                                ]}
                                                            >
                                                                {compat.detail}
                                                            </Text>
                                                        </View>

                                                        <UniversalButton
                                                            onPress={() =>
                                                                isCachedResume
                                                                    ? handleResumeFromList(item, compat)
                                                                    : handleOpenModelInfo(item, compat)
                                                            }
                                                            accessibilityRole="button"
                                                            pressedScale={0.93}
                                                            style={[
                                                                styles.actionBtn,
                                                                isDark && styles.actionBtnDark,
                                                                isIncompatible && (isDark ? styles.actionBtnDisabledDark : styles.actionBtnDisabled),
                                                                isDownloaded && (isDark ? styles.actionBtnSelectedDark : styles.actionBtnSelected),
                                                                isCachedResume && (isDark ? styles.actionBtnResumeDark : styles.actionBtnResume),
                                                            ]}
                                                        >
                                                            {fetchingInfoId === item.id || isDownloading ? (
                                                                <UniversalLoader
                                                                    size="mini"
                                                                    color={
                                                                        isDownloaded
                                                                            ? '#FFFFFF'
                                                                            : (isDark ? '#60A5FA' : '#007AFF')
                                                                    }
                                                                    label={`Loading ${item.name}`}
                                                                />
                                                            ) : isDownloaded ? (
                                                                <Text
                                                                    style={[
                                                                        styles.actionText,
                                                                        styles.actionTextSelected,
                                                                    ]}
                                                                >
                                                                    {isSelected ? 'Active' : 'Ready'}
                                                                </Text>
                                                            ) : isCachedResume ? (
                                                                <Text
                                                                    style={[
                                                                        styles.actionTextResume,
                                                                        isDark && styles.actionTextResumeDark,
                                                                    ]}
                                                                >
                                                                    {cachedDownload.percent > 0
                                                                        ? `Continue ${cachedDownload.percent}%`
                                                                        : 'Continue'}
                                                                </Text>
                                                            ) : isIncompatible ? (
                                                                <Text style={[styles.actionTextDisabled, isDark && styles.mutedDark]}>
                                                                    {compat.pillLabel}
                                                                </Text>
                                                            ) : (
                                                                <Text
                                                                    style={[
                                                                        styles.actionText,
                                                                        isDark && styles.actionTextDark,
                                                                    ]}
                                                                >
                                                                    Get
                                                                </Text>
                                                            )}
                                                        </UniversalButton>
                                                    </View>
                                                    {index < filteredModels.length - 1 ? (
                                                        <View style={[styles.divider, isDark && styles.dividerDark]} />
                                                    ) : null}
                                                </View>
                                            );
                                        })}
                                    </AppleCard>
                                )}
                            </Animated.View>
                        </ScrollView>

                        <View style={[styles.floatingDock, { bottom: Math.max(20, insets.bottom + 14) }]}>
                            <UniversalButton
                                onPress={() => {
                                    setImportError('');
                                    setImportOpen(true);
                                }}
                                accessibilityRole="button"
                                accessibilityLabel="Import voice model from Hugging Face"
                                pressedScale={0.92}
                                style={[styles.dockButton, isDark && styles.dockButtonDark]}
                            >
                                <Image
                                    source={require('../../assets/hugging-face.png')}
                                    accessibilityElementsHidden
                                    style={styles.dockHfIcon}
                                    resizeMode="contain"
                                />
                            </UniversalButton>
                            <UniversalButton
                                onPress={() => setSpecsOpen(true)}
                                accessibilityRole="button"
                                accessibilityLabel="System specs"
                                pressedScale={0.92}
                                style={[styles.dockButton, isDark && styles.dockButtonDark]}
                            >
                                <Image
                                    source={require('../../assets/model-logos/settings.png')}
                                    accessibilityElementsHidden
                                    style={styles.dockHfIcon}
                                    resizeMode="contain"
                                />
                            </UniversalButton>
                        </View>
                    </>
                )}
            </Animated.View>

            <BottomSheet
                visible={specsOpen}
                onClose={() => setSpecsOpen(false)}
                header={
                    <View style={styles.sheetHeader}>
                        <Image
                            source={require('../../assets/setup-icons/phone-preview.png')}
                            accessibilityElementsHidden
                            style={styles.phoneHeaderIcon}
                            resizeMode="contain"
                        />
                        <View style={styles.sheetHeaderText}>
                            <Text style={[styles.sheetTitle, isDark && styles.titleDark]}>
                                {phoneName}
                            </Text>
                            <Text style={[styles.sheetSubtitle, isDark && styles.mutedDark]}>
                                Device specs for local voice GGUF models
                            </Text>
                        </View>
                    </View>
                }
            >
                <AppleCard>
                    {specRows.map((row, index) => (
                        <View key={row.label}>
                            <View style={styles.specRow}>
                                <Text style={[styles.specLabel, isDark && styles.mutedDark]}>
                                    {row.label}
                                </Text>
                                <Text
                                    numberOfLines={1}
                                    style={[styles.specValue, isDark && styles.titleDark]}
                                >
                                    {row.value}
                                </Text>
                            </View>
                            {index < specRows.length - 1 ? (
                                <View style={[styles.specDivider, isDark && styles.dividerDark]} />
                            ) : null}
                        </View>
                    ))}
                </AppleCard>
            </BottomSheet>

            <BottomSheet
                visible={importOpen}
                onClose={() => {
                    Keyboard.dismiss();
                    setImportOpen(false);
                }}
                header={
                    <View style={styles.hfSheetHeader}>
                        <View style={[styles.sheetHeader, styles.hfHeaderTitleRow]}>
                            <Image
                                source={require('../../assets/hugging-face.png')}
                                accessibilityElementsHidden
                                style={styles.sheetHeaderIcon}
                                resizeMode="contain"
                            />
                            <View style={styles.sheetHeaderText}>
                                <Text style={[styles.sheetTitle, isDark && styles.titleDark]}>
                                    Hugging Face Voice GGUF
                                </Text>
                                <Text style={[styles.sheetSubtitle, isDark && styles.mutedDark]}>
                                    Search or paste a speech / TTS GGUF repo
                                </Text>
                            </View>
                        </View>
                        <Pressable
                            onPress={() => hfInputRef.current?.focus()}
                            style={[styles.hfSearchBox, isDark && styles.hfSearchBoxDark]}
                        >
                            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35"
                                    fill="none"
                                    stroke={isDark ? '#94A3B8' : '#8E8E93'}
                                    strokeWidth={2.2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                            <TextInput
                                ref={hfInputRef}
                                value={importRepo}
                                onChangeText={setImportRepo}
                                placeholder="Search Whisper, Moonshine, Parakeet or owner/repo"
                                placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
                                selectionColor={isDark ? '#0A84FF' : '#007AFF'}
                                returnKeyType="search"
                                onSubmitEditing={() => Keyboard.dismiss()}
                                autoCapitalize="none"
                                autoCorrect={false}
                                blurOnSubmit={false}
                                style={[styles.hfSearchInput, isDark && styles.titleDark]}
                            />
                            {importRepo.length > 0 ? (
                                <UniversalButton
                                    onPress={() => setImportRepo('')}
                                    accessibilityRole="button"
                                    accessibilityLabel="Clear Hugging Face query"
                                    style={[styles.clearBtn, isDark && styles.clearBtnDark]}
                                >
                                    <Svg width={11} height={11} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M18 6 6 18M6 6l12 12"
                                            fill="none"
                                            stroke={isDark ? '#E2E8F0' : '#FFFFFF'}
                                            strokeWidth={2.6}
                                            strokeLinecap="round"
                                        />
                                    </Svg>
                                </UniversalButton>
                            ) : null}
                        </Pressable>
                    </View>
                }
            >
                <View style={styles.importForm}>
                    {importLoading ? (
                        <SkeletonRows isDark={isDark} />
                    ) : importError && hfResults.length === 0 ? (
                        <Text style={styles.importError}>{importError}</Text>
                    ) : hfResults.length === 0 ? (
                        <Text style={[styles.emptySubtitle, isDark && styles.mutedDark]}>
                            No voice GGUF models found for this query.
                        </Text>
                    ) : (
                        <>
                            {importError ? <Text style={styles.importError}>{importError}</Text> : null}
                            <AppleCard>
                                {hfResults
                                    .map((hf) => ({
                                        hf,
                                        hfCompat: getModelCompatibility(
                                            {
                                                id: hf.id,
                                                name: hf.name,
                                                company: hf.repo.split('/')[0] || 'Hugging Face',
                                                providerKey: 'huggingface',
                                                params: hf.quant,
                                                quant: hf.quant,
                                                size: hf.size,
                                                downloads: hf.downloads,
                                                summary: hf.repo,
                                                logo: require('../../assets/hugging-face.png'),
                                            },
                                            deviceSpecs,
                                        ),
                                    }))
                                    .sort((a, b) => {
                                        const rank: Record<CompatTier, number> = {
                                            perfect: 0,
                                            tight: 1,
                                            incompatible: 2,
                                        };
                                        return rank[a.hfCompat.tier] - rank[b.hfCompat.tier] || a.hfCompat.sizeGb - b.hfCompat.sizeGb;
                                    })
                                    .map(({ hf, hfCompat }, idx, sortedRows) => {
                                        const hfBlocked = hfCompat.tier === 'incompatible';
                                        const hfTight = hfCompat.tier === 'tight';
                                        return (
                                            <View key={hf.id}>
                                                <View style={[styles.hfRow, hfBlocked && styles.modelRowFaded]}>
                                                    <Image
                                                        source={require('../../assets/hugging-face.png')}
                                                        accessibilityElementsHidden
                                                        style={styles.hfRowLogo}
                                                        resizeMode="contain"
                                                    />
                                                    <View style={styles.hfRowText}>
                                                        <View style={styles.nameRow}>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={[styles.hfRowTitle, isDark && styles.titleDark]}
                                                            >
                                                                {hf.name}
                                                            </Text>
                                                            {hfBlocked ? (
                                                                <View style={[styles.heavyBadge, isDark && styles.heavyBadgeDark]}>
                                                                    <Text style={[styles.heavyBadgeText, isDark && styles.heavyBadgeTextDark]}>
                                                                        {hfCompat.pillLabel}
                                                                    </Text>
                                                                </View>
                                                            ) : hfTight ? (
                                                                <View style={[styles.tightBadge, isDark && styles.tightBadgeDark]}>
                                                                    <Text style={[styles.tightBadgeText, isDark && styles.tightBadgeTextDark]}>
                                                                        Heavy
                                                                    </Text>
                                                                </View>
                                                            ) : null}
                                                        </View>
                                                        <Text
                                                            numberOfLines={1}
                                                            style={[styles.hfRowSub, isDark && styles.mutedDark]}
                                                        >
                                                            {hf.quant} · {hf.size} · ↓ {hf.downloads} · ♥ {hf.likes}
                                                        </Text>
                                                        <Text
                                                            numberOfLines={1}
                                                            style={[
                                                                styles.hfRepoSub,
                                                                isDark && styles.mutedDark,
                                                                hfBlocked && styles.incompatibleDetail,
                                                            ]}
                                                        >
                                                            {hfBlocked || hfTight ? hfCompat.detail : hf.repo}
                                                        </Text>
                                                    </View>
                                                    <UniversalButton
                                                        onPress={() => handleImportHfItem(hf)}
                                                        disabled={hfBlocked}
                                                        accessibilityRole="button"
                                                        pressedScale={0.94}
                                                        style={[
                                                            styles.hfImportBtn,
                                                            isDark && styles.hfImportBtnDark,
                                                            hfBlocked && (isDark ? styles.actionBtnDisabledDark : styles.actionBtnDisabled),
                                                        ]}
                                                    >
                                                        <Text
                                                            style={[
                                                                styles.hfImportText,
                                                                isDark && styles.actionTextDark,
                                                                hfBlocked && styles.actionTextDisabled,
                                                            ]}
                                                        >
                                                            {hfBlocked ? hfCompat.pillLabel : 'Import'}
                                                        </Text>
                                                    </UniversalButton>
                                                </View>
                                                {idx < sortedRows.length - 1 ? (
                                                    <View style={[styles.divider, isDark && styles.dividerDark]} />
                                                ) : null}
                                            </View>
                                        );
                                    })}
                            </AppleCard>
                        </>
                    )}
                </View>
            </BottomSheet>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        top: 0,
        left: 0,
        paddingHorizontal: 20,
    },
    innerBlurWrap: {
        flex: 1,
    },
    titleSection: {
        marginBottom: 14,
    },
    title: {
        fontSize: 28,
        fontWeight: '700',
        letterSpacing: -0.5,
        color: '#000000',
    },
    titleDark: {
        color: '#F8FAFC',
    },
    subtitle: {
        fontSize: 15,
        color: '#6E6E73',
        marginTop: 4,
    },
    subtitleDark: {
        color: '#94A3B8',
    },
    stickyControls: {
        backgroundColor: '#FFFFFF',
        paddingTop: 2,
        paddingBottom: 6,
    },
    stickyControlsDark: {
        backgroundColor: '#121E22',
    },
    searchBar: {
        height: 44,
        borderRadius: 22,
        backgroundColor: '#F2F2F7',
        borderWidth: 1,
        borderColor: 'transparent',
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 12,
    },
    searchBarDark: {
        backgroundColor: '#19282D',
    },
    searchBarFocused: {
        backgroundColor: '#FFFFFF',
        borderColor: '#007AFF',
    },
    searchBarFocusedDark: {
        backgroundColor: '#17252A',
        borderColor: '#0A84FF',
    },
    searchInput: {
        flex: 1,
        fontSize: 16,
        color: '#000000',
        paddingVertical: 0,
    },
    clearBtn: {
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: '#8E8E93',
        alignItems: 'center',
        justifyContent: 'center',
    },
    clearBtnDark: {
        backgroundColor: '#334155',
    },
    filterRow: {
        flexGrow: 0,
        marginBottom: 12,
    },
    filterContent: {
        gap: 8,
        paddingRight: 8,
    },
    filterPill: {
        height: 36,
        paddingHorizontal: 13,
        borderRadius: 18,
        backgroundColor: '#F2F2F7',
        borderWidth: 1,
        borderColor: 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    filterPillDark: {
        backgroundColor: '#19282D',
    },
    filterPillActive: {
        backgroundColor: '#FFF1F2',
        borderColor: '#F43F5E',
    },
    filterPillActiveDark: {
        backgroundColor: '#3B1420',
        borderColor: '#FB7185',
    },
    allLogoStack: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    stackCircle: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stackLogo: {
        width: 13,
        height: 13,
    },
    filterLogo: {
        width: 18,
        height: 18,
    },
    filterText: {
        fontSize: 13.5,
        fontWeight: '600',
        color: '#3A3A3C',
    },
    filterTextDark: {
        color: '#CBD5E1',
    },
    filterTextActive: {
        color: '#F43F5E',
    },
    filterTextActiveDark: {
        color: '#FB7185',
    },
    scroll: {
        flex: 1,
    },
    scrollContent: {
        paddingBottom: 92,
    },
    floatingDock: {
        position: 'absolute',
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    dockButton: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dockButtonDark: {
        backgroundColor: '#1D2C32',
    },
    dockHfIcon: {
        width: 26,
        height: 26,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    hfSheetHeader: {
        gap: 12,
    },
    hfHeaderTitleRow: {
        paddingBottom: 2,
    },
    sheetHeaderIcon: {
        width: 40,
        height: 40,
    },
    phoneHeaderIcon: {
        width: 52,
        height: 52,
    },
    sheetHeaderText: {
        flex: 1,
    },
    sheetTitle: {
        fontSize: 20,
        fontWeight: '700',
        letterSpacing: -0.3,
        color: '#000000',
    },
    sheetSubtitle: {
        fontSize: 13.5,
        color: '#6E6E73',
        marginTop: 2,
    },
    specRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 13,
        gap: 12,
    },
    specLabel: {
        fontSize: 14.5,
        color: '#6E6E73',
    },
    specValue: {
        fontSize: 14.5,
        fontWeight: '600',
        color: '#000000',
        flexShrink: 1,
        textAlign: 'right',
    },
    specDivider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: '#E5E7EB',
    },
    importForm: {
        gap: 12,
        paddingBottom: 12,
    },
    hfSearchBox: {
        height: 44,
        borderRadius: 22,
        backgroundColor: '#F2F2F7',
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    hfSearchBoxDark: {
        backgroundColor: '#19282D',
    },
    hfSearchInput: {
        flex: 1,
        fontSize: 15,
        color: '#000000',
        paddingVertical: 0,
    },
    hfRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        gap: 11,
    },
    hfRowLogo: {
        width: 28,
        height: 28,
    },
    hfRowText: {
        flex: 1,
    },
    hfRowTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: '#000000',
    },
    hfRowSub: {
        fontSize: 12.5,
        color: '#6E6E73',
        marginTop: 2,
    },
    hfRepoSub: {
        fontSize: 11.5,
        color: '#8E8E93',
        marginTop: 1,
    },
    hfImportBtn: {
        minWidth: 66,
        height: 30,
        paddingHorizontal: 12,
        borderRadius: 15,
        backgroundColor: '#EAF3FF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    hfImportBtnDark: {
        backgroundColor: '#132C47',
    },
    hfImportText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#007AFF',
    },
    importError: {
        fontSize: 13,
        color: '#EF4444',
        paddingHorizontal: 2,
    },
    skeletonIcon: {
        width: 40,
        height: 40,
        borderRadius: 11,
    },
    skeletonTitle: {
        width: '58%',
        height: 15,
        borderRadius: 7,
        marginBottom: 8,
    },
    skeletonSub: {
        width: '82%',
        height: 12,
        borderRadius: 6,
    },
    skeletonPill: {
        width: 64,
        height: 30,
        borderRadius: 15,
    },
    modelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        gap: 12,
    },
    modelRowFaded: {
        opacity: 0.44,
    },
    logoTile: {
        width: 40,
        height: 40,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    logo: {
        width: 24,
        height: 24,
    },
    modelInfo: {
        flex: 1,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    modelName: {
        fontSize: 16,
        fontWeight: '600',
        color: '#000000',
        flexShrink: 1,
    },
    recBadge: {
        backgroundColor: '#EAF3FF',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
    },
    recBadgeDark: {
        backgroundColor: '#132C47',
    },
    recBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#007AFF',
    },
    recBadgeTextDark: {
        color: '#60A5FA',
    },
    importedBadge: {
        backgroundColor: '#DCFCE7',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
    },
    importedBadgeDark: {
        backgroundColor: '#143323',
    },
    importedBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#15803D',
    },
    importedBadgeTextDark: {
        color: '#4ADE80',
    },
    reasoningBadge: {
        backgroundColor: '#F3E8FF',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
    },
    reasoningBadgeDark: {
        backgroundColor: '#2E1F47',
    },
    reasoningBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#7E22CE',
    },
    reasoningBadgeTextDark: {
        color: '#C084FC',
    },
    tightBadge: {
        backgroundColor: '#FEF3C7',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
    },
    tightBadgeDark: {
        backgroundColor: '#3D2B10',
    },
    tightBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#B45309',
    },
    tightBadgeTextDark: {
        color: '#FBBF24',
    },
    heavyBadge: {
        backgroundColor: '#FEE2E2',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
    },
    heavyBadgeDark: {
        backgroundColor: '#3F181B',
    },
    heavyBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#DC2626',
    },
    heavyBadgeTextDark: {
        color: '#F87171',
    },
    modelMeta: {
        fontSize: 13,
        color: '#6E6E73',
        marginTop: 2,
    },
    modelSummary: {
        fontSize: 12.5,
        color: '#8E8E93',
        marginTop: 2,
    },
    incompatibleDetail: {
        color: '#DC2626',
    },
    mutedDark: {
        color: '#94A3B8',
    },
    actionBtn: {
        minWidth: 68,
        height: 30,
        paddingHorizontal: 12,
        borderRadius: 15,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionBtnDark: {
        backgroundColor: '#1B2B30',
    },
    actionBtnSelected: {
        backgroundColor: '#007AFF',
    },
    actionBtnSelectedDark: {
        backgroundColor: '#0A84FF',
    },
    actionBtnResume: {
        backgroundColor: 'rgba(245, 158, 11, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245, 158, 11, 0.30)',
    },
    actionBtnResumeDark: {
        backgroundColor: 'rgba(245, 158, 11, 0.18)',
        borderWidth: 1,
        borderColor: 'rgba(245, 158, 11, 0.36)',
    },
    actionTextResume: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#D97706',
    },
    actionTextResumeDark: {
        color: '#FBBF24',
    },
    actionText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#F43F5E',
    },
    actionTextDark: {
        color: '#FB7185',
    },
    actionTextSelected: {
        color: '#FFFFFF',
    },
    actionBtnDisabled: {
        backgroundColor: '#E5E7EB',
    },
    actionBtnDisabledDark: {
        backgroundColor: '#223338',
    },
    actionTextDisabled: {
        fontSize: 12,
        fontWeight: '600',
        color: '#6B7280',
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: '#E5E7EB',
    },
    dividerDark: {
        backgroundColor: '#223338',
    },
    emptyCard: {
        backgroundColor: '#F2F2F7',
        borderRadius: 18,
        padding: 24,
        alignItems: 'center',
    },
    emptyCardDark: {
        backgroundColor: '#19282D',
    },
    emptyTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#000000',
        marginBottom: 4,
    },
    emptySubtitle: {
        fontSize: 13.5,
        color: '#6E6E73',
        textAlign: 'center',
    },
});
