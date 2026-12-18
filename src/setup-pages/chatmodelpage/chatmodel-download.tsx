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
import Svg, { Path } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';
import ModelDownloadingView from './model-downloading-view';
import ModelInfoView, { type ModelDetailData } from './model-info-view';

const STORAGE_KEY = 'rivo_downloaded_chat_models_v2';
const ACTIVE_MODEL_KEY = 'rivo_selected_chat_model';
const CUSTOM_MODELS_KEY = 'rivo_custom_chat_models';
const MODEL_FILES_STORAGE_KEY = '@rivo_downloaded_model_files';
const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;

export interface ChatModelItem {
    id: string;
    name: string;
    company: string;
    providerKey: ProviderKey;
    params: string;
    quant: string;
    size: string;
    downloads: string;
    summary: string;
    reasoning?: boolean;
    recommended?: boolean;
    imported?: boolean;
    logo: ReturnType<typeof require>;
}

type ProviderKey =
    | 'google'
    | 'meta'
    | 'mistral'
    | 'qwen'
    | 'deepseek'
    | 'microsoft'
    | 'huggingface';

type FilterKey = 'all' | 'recommended' | 'reasoning' | ProviderKey;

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
    require('../../assets/model-logos/mistral.png'),
    require('../../assets/model-logos/meta.png'),
    require('../../assets/Google_Favicon_2025.svg.webp'),
] as const;

const PROVIDER_FILTERS: {
    key: FilterKey;
    label: string;
    logo?: ReturnType<typeof require>;
}[] = [
        { key: 'all', label: 'All' },
        { key: 'recommended', label: 'Recommended' },
        {
            key: 'reasoning',
            label: 'Reasoning',
            logo: require('../../assets/model-logos/reasoning.png'),
        },
        {
            key: 'google',
            label: 'Google',
            logo: require('../../assets/Google_Favicon_2025.svg.webp'),
        },
        {
            key: 'meta',
            label: 'Meta',
            logo: require('../../assets/model-logos/meta.png'),
        },
        {
            key: 'mistral',
            label: 'Mistral',
            logo: require('../../assets/model-logos/mistral.png'),
        },
        {
            key: 'qwen',
            label: 'Qwen',
            logo: require('../../assets/model-logos/qwen.png'),
        },
        {
            key: 'deepseek',
            label: 'DeepSeek',
            logo: require('../../assets/model-logos/deepseek.png'),
        },
        {
            key: 'microsoft',
            label: 'Phi',
            logo: require('../../assets/model-logos/microsoft.png'),
        },
        {
            key: 'huggingface',
            label: 'Hugging Face',
            logo: require('../../assets/hugging-face.png'),
        },
    ];

export const CHAT_MODELS: ChatModelItem[] = [
    {
        id: 'gemma-4-e2b',
        name: 'Gemma 4 E2B',
        company: 'Google DeepMind',
        providerKey: 'google',
        params: '2B',
        quant: 'Q4_K_M',
        size: '1.5 GB',
        downloads: '1.8M',
        summary: 'Fast everyday reasoning & multimodal-ready chat',
        reasoning: true,
        recommended: true,
        logo: require('../../assets/Google_Favicon_2025.svg.webp'),
    },
    {
        id: 'gemma-4-e4b',
        name: 'Gemma 4 E4B',
        company: 'Google DeepMind',
        providerKey: 'google',
        params: '4B',
        quant: 'Q4_K_M',
        size: '2.8 GB',
        downloads: '1.2M',
        summary: 'Higher accuracy for complex writing & coding',
        reasoning: true,
        logo: require('../../assets/Google_Favicon_2025.svg.webp'),
    },
    {
        id: 'gemma-3-1b',
        name: 'Gemma 3 1B IT',
        company: 'Google DeepMind',
        providerKey: 'google',
        params: '1B',
        quant: 'Q4_K_M',
        size: '740 MB',
        downloads: '980K',
        summary: 'Compact Google model built for instant replies',
        logo: require('../../assets/Google_Favicon_2025.svg.webp'),
    },
    {
        id: 'gemma-3-4b',
        name: 'Gemma 3 4B IT',
        company: 'Google DeepMind',
        providerKey: 'google',
        params: '4B',
        quant: 'Q4_K_M',
        size: '2.6 GB',
        downloads: '1.1M',
        summary: 'Rich context understanding & creative writing',
        logo: require('../../assets/Google_Favicon_2025.svg.webp'),
    },
    {
        id: 'llama-3.2-1b',
        name: 'Llama 3.2 1B Instruct',
        company: 'Meta',
        providerKey: 'meta',
        params: '1B',
        quant: 'Q4_K_M',
        size: '770 MB',
        downloads: '2.4M',
        summary: 'Ultra-lightweight model for instant offline chat',
        logo: require('../../assets/model-logos/meta.png'),
    },
    {
        id: 'llama-3.2-3b',
        name: 'Llama 3.2 3B Instruct',
        company: 'Meta',
        providerKey: 'meta',
        params: '3B',
        quant: 'Q4_K_M',
        size: '2.0 GB',
        downloads: '3.1M',
        summary: 'Balanced daily assistant for summaries & Q&A',
        recommended: true,
        logo: require('../../assets/model-logos/meta.png'),
    },
    {
        id: 'llama-3.1-8b',
        name: 'Llama 3.1 8B Instruct',
        company: 'Meta',
        providerKey: 'meta',
        params: '8B',
        quant: 'Q4_K_M',
        size: '4.9 GB',
        downloads: '4.6M',
        summary: 'Flagship Meta open model for 8 GB+ RAM devices',
        logo: require('../../assets/model-logos/meta.png'),
    },
    {
        id: 'ministral-3b',
        name: 'Ministral 3B Instruct',
        company: 'Mistral AI',
        providerKey: 'mistral',
        params: '3B',
        quant: 'Q4_K_M',
        size: '2.1 GB',
        downloads: '640K',
        summary: 'Sharp instruction following & structured replies',
        logo: require('../../assets/model-logos/mistral.png'),
    },
    {
        id: 'mistral-7b-v0.3',
        name: 'Mistral 7B v0.3',
        company: 'Mistral AI',
        providerKey: 'mistral',
        params: '7B',
        quant: 'Q4_K_M',
        size: '4.4 GB',
        downloads: '2.2M',
        summary: 'Deep general reasoning for 8 GB+ RAM devices',
        logo: require('../../assets/model-logos/mistral.png'),
    },
    {
        id: 'mathstral-7b',
        name: 'Mathstral 7B',
        company: 'Mistral AI',
        providerKey: 'mistral',
        params: '7B',
        quant: 'Q4_K_M',
        size: '4.3 GB',
        downloads: '310K',
        summary: 'Step-by-step math & STEM reasoning specialist',
        reasoning: true,
        logo: require('../../assets/model-logos/mistral.png'),
    },
    {
        id: 'qwen-3.5-0.8b',
        name: 'Qwen 3.5 0.8B',
        company: 'Alibaba Qwen',
        providerKey: 'qwen',
        params: '0.8B',
        quant: 'Q4_K_M',
        size: '580 MB',
        downloads: '870K',
        summary: 'Minimal footprint with quick multilingual responses',
        logo: require('../../assets/model-logos/qwen.png'),
    },
    {
        id: 'qwen-3.5-1.7b',
        name: 'Qwen 3.5 1.7B',
        company: 'Alibaba Qwen',
        providerKey: 'qwen',
        params: '1.7B',
        quant: 'Q4_K_M',
        size: '1.2 GB',
        downloads: '1.5M',
        summary: 'Compact coding, math & multilingual chat',
        recommended: true,
        logo: require('../../assets/model-logos/qwen.png'),
    },
    {
        id: 'qwen-3.5-4b',
        name: 'Qwen 3.5 4B Thinking',
        company: 'Alibaba Qwen',
        providerKey: 'qwen',
        params: '4B',
        quant: 'Q4_K_M',
        size: '2.6 GB',
        downloads: '1.4M',
        summary: 'Chain-of-thought reasoning & high accuracy',
        reasoning: true,
        logo: require('../../assets/model-logos/qwen.png'),
    },
    {
        id: 'qwen-3-1.7b',
        name: 'Qwen 3 1.7B Reasoning',
        company: 'Alibaba Qwen',
        providerKey: 'qwen',
        params: '1.7B',
        quant: 'Q4_K_M',
        size: '1.1 GB',
        downloads: '1.1M',
        summary: 'Fast hybrid thinking mode on mobile CPUs',
        reasoning: true,
        logo: require('../../assets/model-logos/qwen.png'),
    },
    {
        id: 'qwen-2.5-coder-1.5b',
        name: 'Qwen 2.5 Coder 1.5B',
        company: 'Alibaba Qwen',
        providerKey: 'qwen',
        params: '1.5B',
        quant: 'Q4_K_M',
        size: '1.0 GB',
        downloads: '920K',
        summary: 'Offline code completion & debugging helper',
        logo: require('../../assets/model-logos/qwen.png'),
    },
    {
        id: 'deepseek-r1-1.5b',
        name: 'DeepSeek R1 Distill 1.5B',
        company: 'DeepSeek',
        providerKey: 'deepseek',
        params: '1.5B',
        quant: 'Q4_K_M',
        size: '1.1 GB',
        downloads: '2.9M',
        summary: 'Compact step-by-step reasoning & math thinking',
        reasoning: true,
        recommended: true,
        logo: require('../../assets/model-logos/deepseek.png'),
    },
    {
        id: 'deepseek-r1-8b',
        name: 'DeepSeek R1 Distill 8B',
        company: 'DeepSeek',
        providerKey: 'deepseek',
        params: '8B',
        quant: 'Q4_K_M',
        size: '4.9 GB',
        downloads: '2.1M',
        summary: 'Deep analytical reasoning for 8 GB+ RAM phones',
        reasoning: true,
        logo: require('../../assets/model-logos/deepseek.png'),
    },
    {
        id: 'phi-4-mini-reasoning',
        name: 'Phi-4 Mini Reasoning',
        company: 'Microsoft',
        providerKey: 'microsoft',
        params: '3.8B',
        quant: 'Q4_K_M',
        size: '2.4 GB',
        downloads: '780K',
        summary: 'Dense logic, math & structured problem solving',
        reasoning: true,
        logo: require('../../assets/model-logos/microsoft.png'),
    },
    {
        id: 'phi-3.5-mini',
        name: 'Phi-3.5 Mini Instruct',
        company: 'Microsoft',
        providerKey: 'microsoft',
        params: '3.8B',
        quant: 'Q4_K_M',
        size: '2.3 GB',
        downloads: '1.3M',
        summary: 'Fast long-context summaries & mobile chat',
        logo: require('../../assets/model-logos/microsoft.png'),
    },
    {
        id: 'smollm2-360m',
        name: 'SmolLM2 360M',
        company: 'Hugging Face',
        providerKey: 'huggingface',
        params: '360M',
        quant: 'Q8_0',
        size: '390 MB',
        downloads: '540K',
        summary: 'Battery-friendly nano model for any phone',
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'smollm2-1.7b',
        name: 'SmolLM2 1.7B Instruct',
        company: 'Hugging Face',
        providerKey: 'huggingface',
        params: '1.7B',
        quant: 'Q4_K_M',
        size: '1.1 GB',
        downloads: '760K',
        summary: 'Compact open-source assistant tuned for mobile',
        logo: require('../../assets/hugging-face.png'),
    },
    {
        id: 'smollm3-3b',
        name: 'SmolLM3 3B',
        company: 'Hugging Face',
        providerKey: 'huggingface',
        params: '3B',
        quant: 'Q4_K_M',
        size: '2.0 GB',
        downloads: '490K',
        summary: 'Dual-mode reasoning & everyday assistant',
        reasoning: true,
        logo: require('../../assets/hugging-face.png'),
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
    if (!count || count <= 0) return '0';
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${Math.round(count / 1_000)}K`;
    return String(count);
}

function extractRepoFromInput(raw: string): string | null {
    const cleaned = raw.trim().replace(/^https?:\/\/huggingface\.co\//i, '').replace(/^\/+|\/+$/g, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 2 && !parts[0].includes(' ')) {
        return `${parts[0]}/${parts[1]}`;
    }
    return null;
}

const NON_CHAT_PATTERN =
    /(audio|whisper|tts|speech|kokoro|bark|embed|bge-|rerank|diffusion|flux|sdxl|stable-diffusion|ocr|vad|diarization|mmproj|clip|vae|lora|controlnet)/i;
const NON_CHAT_TAGS = new Set([
    'text-to-image',
    'image-to-image',
    'text-to-audio',
    'text-to-speech',
    'automatic-speech-recognition',
    'audio-to-audio',
    'feature-extraction',
    'sentence-similarity',
    'diffusers',
    'stable-diffusion',
]);

function isChatModelRepo(
    id: string,
    pipelineTag?: string,
    tags?: string[],
    requirePipelineTag = false,
): boolean {
    if (requirePipelineTag && !pipelineTag) return false;
    if (pipelineTag && pipelineTag !== 'text-generation' && pipelineTag !== 'conversational') {
        return false;
    }
    if (tags?.some((tag) => NON_CHAT_TAGS.has(tag.toLowerCase()))) {
        return false;
    }
    return !NON_CHAT_PATTERN.test(id);
}

function extractQuant(filename: string): string {
    const match = filename.match(/(Q\d+_[A-Z0-9_]+|F16|BF16|IQ\d+_[A-Z0-9_]+)/i);
    return match ? match[1].toUpperCase() : 'GGUF';
}

function parseSizeGb(size: string, name?: string): number {
    const match = size.match(/([\d.]+)\s*(GB|MB)/i);
    if (match) {
        const val = parseFloat(match[1]);
        if (!Number.isNaN(val)) {
            return match[2].toUpperCase() === 'MB' ? val / 1024 : val;
        }
    }
    if (name) {
        const paramMatch = name.match(/(\d+(?:\.\d+)?)\s*B\b/i);
        if (paramMatch) {
            const billions = parseFloat(paramMatch[1]);
            if (!Number.isNaN(billions)) return Math.max(0.4, billions * 0.6);
        }
    }
    return 1.5;
}

function estimateResponseMetrics(
    sizeGb: number,
    specs: DeviceSpecsInfo | null,
): { responseTime: string; firstToken: string; speedRating: string } {
    const cores = specs?.cpuCores || 6;
    const coreBoost = Math.min(1.45, Math.max(0.7, cores / 6));
    const tokPerSec = Math.max(2, Math.round((28 / Math.max(0.45, sizeGb)) * coreBoost));
    const lowTok = Math.max(1, Math.round(tokPerSec * 0.8));
    const highTok = Math.max(lowTok + 2, Math.round(tokPerSec * 1.15));
    const ttftSec = Math.max(0.3, sizeGb * 0.65 / coreBoost).toFixed(1);
    const speedRating =
        tokPerSec >= 18 ? 'Very Fast' : tokPerSec >= 9 ? 'Smooth' : tokPerSec >= 5 ? 'Moderate' : 'Slow';
    return {
        responseTime: `~${lowTok}–${highTok} tok/s`,
        firstToken: `~${ttftSec}s`,
        speedRating,
    };
}

function getMinRamGb(sizeGb: number): number {
    return Math.max(1.5, Math.ceil((sizeGb * 1.45 + 1.2) * 2) / 2);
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
    item: ChatModelItem,
    specs: DeviceSpecsInfo | null,
): ModelCompat {
    const sizeGb = parseSizeGb(item.size, item.name);
    const minRamGb = getMinRamGb(sizeGb);
    const totalRamGb = specs?.totalRamBytes ? specs.totalRamBytes / (1024 ** 3) : null;
    const availRomGb = specs?.availRomBytes ? specs.availRomBytes / (1024 ** 3) : null;

    if (availRomGb !== null && availRomGb < sizeGb + 0.3) {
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

interface ChatModelDownloadProps {
    visible: boolean;
    onInstalledChange?: (hasInstalled: boolean) => void;
    onViewingModelChange?: (viewing: boolean) => void;
    onDownloadingModelChange?: (downloading: boolean) => void;
    onContinue?: () => void;
    closeModelRef?: React.MutableRefObject<(() => void) | null>;
    closeDownloadingRef?: React.MutableRefObject<(() => void) | null>;
}

export default function ChatModelDownload({
    visible,
    onInstalledChange,
    onViewingModelChange,
    onDownloadingModelChange,
    onContinue,
    closeModelRef,
    closeDownloadingRef,
}: ChatModelDownloadProps) {
    const isDark = useColorScheme() === 'dark';
    const { width, height } = useWindowDimensions();
    const [query, setQuery] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [provider, setProvider] = useState<FilterKey>('all');
    const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
    const [customModels, setCustomModels] = useState<ChatModelItem[]>([]);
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
    const enterBlurAnim = useRef(new Animated.Value(1)).current;
    const resultsAnim = useRef(new Animated.Value(1)).current;
    const prevViewingRef = useRef(false);
    const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (visible) {
            setDownloadViewModel(null);
            setSelectedModelInfo(null);
            listRef.current?.scrollTo({ y: 0, animated: false });
            filterScrollRef.current?.scrollTo({ x: 0, animated: false });
            if (SUPPORTS_BLUR) {
                enterBlurAnim.stopAnimation();
                enterBlurAnim.setValue(0);
                setIsEntering(true);
                Animated.timing(enterBlurAnim, {
                    toValue: 1,
                    duration: 300,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: false,
                }).start(({ finished }) => {
                    if (finished) setIsEntering(false);
                });
            }
        } else {
            setIsEntering(false);
        }
        Animated.timing(enterAnim, {
            toValue: visible ? 1 : 0,
            duration: 280,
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
            AsyncStorage.getItem(MODEL_FILES_STORAGE_KEY),
            AsyncStorage.getItem('@rivo_active_download_model'),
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
                            const builtIn = CHAT_MODELS.find((m) => m.id === saved.id);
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
    }, [downloadViewModel]);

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
                enterBlurAnim.stopAnimation();
                enterBlurAnim.setValue(0);
                setIsEntering(true);
                Animated.timing(enterBlurAnim, {
                    toValue: 1,
                    duration: 300,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: false,
                }).start(({ finished }) => {
                    if (finished) setIsEntering(false);
                });
            }
        }
        prevViewingRef.current = isViewing;
    }, [selectedModelInfo, visible, onViewingModelChange, enterAnim, enterBlurAnim]);

    useEffect(() => {
        onDownloadingModelChange?.(Boolean(downloadViewModel));
    }, [downloadViewModel, onDownloadingModelChange]);

    useEffect(() => {
        if (!closeDownloadingRef) return undefined;
        closeDownloadingRef.current = () => setDownloadViewModel(null);
        return () => {
            closeDownloadingRef.current = null;
        };
    }, [closeDownloadingRef]);

    useEffect(() => {
        if (!closeModelRef) return undefined;
        closeModelRef.current = () => setSelectedModelInfo(null);
        return () => {
            closeModelRef.current = null;
        };
    }, [closeModelRef]);

    useEffect(() => {
        const nativeSpecs = NativeModules.RivoDeviceSpecs as
            | { getSpecs?: () => Promise<DeviceSpecsInfo> }
            | undefined;
        if (nativeSpecs?.getSpecs) {
            nativeSpecs
                .getSpecs()
                .then((res) => setDeviceSpecs(res))
                .catch(() => { });
        }
    }, [specsOpen]);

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
                    if (!isChatModelRepo(directRepo, meta.pipeline_tag, meta.tags, true)) {
                        throw new Error('Only text-generation chat GGUF models can be imported.');
                    }
                    const files = treeRes.ok
                        ? ((await treeRes.json()) as { path?: string; size?: number }[])
                        : [];
                    const ggufFiles = files
                        .filter(
                            (f) =>
                                f.path?.toLowerCase().endsWith('.gguf') &&
                                !NON_CHAT_PATTERN.test(f.path) &&
                                !/-\d{5}-of-\d{5}\.gguf$/i.test(f.path) &&
                                !/(^|\/)(mtp|dflash)\b/i.test(f.path),
                        )
                        .slice(0, 12);

                    if (ggufFiles.length === 0) {
                        const modelName = directRepo.split('/').pop() || directRepo;
                        const fallbackRes = await fetch(
                            `https://huggingface.co/api/models?search=${encodeURIComponent(modelName)}&pipeline_tag=text-generation&filter=gguf&sort=downloads&direction=-1&limit=12`,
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
                                isChatModelRepo(r.id as string, r.pipeline_tag, r.tags),
                        );
                        if (matchingGgufs.length === 0) {
                            throw new Error('This repo has Safetensors weights only (no GGUF files found).');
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
                    const searchTerm = trimmed || 'gguf';
                    const res = await fetch(
                        `https://huggingface.co/api/models?search=${encodeURIComponent(searchTerm)}&pipeline_tag=text-generation&filter=gguf&sort=downloads&direction=-1&limit=20`,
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
                                    isChatModelRepo(r.id as string, r.pipeline_tag, r.tags),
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
        const allModels = [...customModels, ...CHAT_MODELS];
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
                } else if (provider === 'reasoning') {
                    if (!item.reasoning) return false;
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
                const aImported = Number(Boolean(a.item.imported || a.item.id.startsWith('hf-')));
                const bImported = Number(Boolean(b.item.imported || b.item.id.startsWith('hf-')));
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
        if (!isChatModelRepo(hf.repo) || NON_CHAT_PATTERN.test(hf.name)) {
            setImportError('Only chat GGUF models can be imported.');
            return;
        }
        const newId = `hf-${hf.id}`;
        const existing = customModels.find((m) => m.id === newId);
        if (!existing) {
            const newModel: ChatModelItem = {
                id: newId,
                name: hf.name,
                company: hf.repo.split('/')[0] || 'Hugging Face',
                providerKey: 'huggingface',
                params: hf.quant,
                quant: hf.quant,
                size: hf.size,
                downloads: hf.downloads,
                summary: hf.repo,
                reasoning: /r1|think|reason|qwq/i.test(hf.name),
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

    const handleOpenModelInfo = async (item: ChatModelItem, compat: ModelCompat) => {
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
                            !NON_CHAT_PATTERN.test(f.path) &&
                            !/-\d{5}-of-\d{5}\.gguf$/i.test(f.path) &&
                            !/(^|\/)(mtp|dflash)\b/i.test(f.path),
                    );
                    const preferred =
                        ggufs.find((f) => /q4_k_m/i.test(f.path || '')) ||
                        ggufs.find((f) => /q4_k_s|q4_0|q5_k_m/i.test(f.path || '')) ||
                        ggufs[0];
                    if (preferred) {
                        if (preferred.size) liveSize = formatBytes(preferred.size);
                        liveQuant = extractQuant(preferred.path || '');
                    }
                }
            } else {
                await new Promise((resolve) => setTimeout(resolve, 320));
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
            reasoning: item.reasoning,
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

    const handleUninstallModel = async (modelId: string) => {
        try {
            const rawFiles = await AsyncStorage.getItem(MODEL_FILES_STORAGE_KEY);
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
            await AsyncStorage.setItem(MODEL_FILES_STORAGE_KEY, JSON.stringify(fileMap));
        } catch {
        }
        await AsyncStorage.removeItem('@rivo_active_download_model').catch(() => { });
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

    const handleResumeFromList = (item: ChatModelItem, compat: ModelCompat) => {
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
            reasoning: item.reasoning,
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

    const handleModelAction = (modelId: string) => {
        if (downloadingId === modelId) {
            if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
            setDownloadingId(null);
            return;
        }

        if (downloadedIds.includes(modelId)) {
            setActiveId(modelId);
            AsyncStorage.setItem(ACTIVE_MODEL_KEY, modelId).catch(() => { });
            return;
        }

        if (downloadingId) return;
        setDownloadingId(modelId);
        downloadTimerRef.current = setTimeout(() => {
            setDownloadedIds((prev) => {
                const next = prev.includes(modelId) ? prev : [...prev, modelId];
                AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => { });
                return next;
            });
            setActiveId(modelId);
            AsyncStorage.setItem(ACTIVE_MODEL_KEY, modelId).catch(() => { });
            setDownloadingId(null);
        }, 1100);
    };

    const translateY = enterAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [26, 0],
    });
    const enterBlur = enterBlurAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [12, 0],
    });
    const resultsOpacity = resultsAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.55, 1],
    });
    const resultsBlur = resultsAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [10, 0],
    });

    const handleSelectProvider = (nextProvider: FilterKey) => {
        if (nextProvider === provider) return;
        setProvider(nextProvider);
        listRef.current?.scrollTo({ y: 0, animated: false });
        resultsAnim.stopAnimation();
        resultsAnim.setValue(0);
        setIsFiltering(true);
        Animated.timing(resultsAnim, {
            toValue: 1,
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: !SUPPORTS_BLUR,
        }).start(({ finished }) => {
            if (finished) setIsFiltering(false);
        });
    };

    const platformConstants = Platform.constants as {
        Brand?: string;
        Manufacturer?: string;
        Model?: string;
        Release?: string;
        model?: string;
    };
    const phoneBrand =
        deviceSpecs?.manufacturer ||
        deviceSpecs?.brand ||
        platformConstants?.Manufacturer ||
        platformConstants?.Brand ||
        (Platform.OS === 'ios' ? 'Apple' : 'Android');
    const phoneModel =
        deviceSpecs?.model ||
        platformConstants?.Model ||
        platformConstants?.model ||
        'Device';
    const phoneName = phoneModel.toLowerCase().startsWith(phoneBrand.toLowerCase())
        ? phoneModel
        : `${phoneBrand} ${phoneModel}`;
    const totalRam = deviceSpecs?.totalRamBytes;
    const recommendedTier = totalRam
        ? totalRam >= 7.5 * 1024 * 1024 * 1024
            ? 'Up to 7B (Q4_K_M)'
            : totalRam >= 5 * 1024 * 1024 * 1024
                ? '1B – 4B (Q4_K_M)'
                : '0.3B – 2B (Q4_K_M)'
        : '0.8B – 3B (Q4_K_M)';

    const specRows: { label: string; value: string }[] = [
        { label: 'Phone', value: phoneName },
        {
            label: 'OS',
            value:
                Platform.OS === 'android'
                    ? `Android ${deviceSpecs?.androidRelease || platformConstants?.Release || ''} (API ${deviceSpecs?.sdkInt || Platform.Version})`.trim()
                    : `iOS ${Platform.Version}`,
        },
        {
            label: 'RAM',
            value: deviceSpecs?.totalRamBytes
                ? `${formatBytes(deviceSpecs.availRamBytes)} free / ${formatBytes(deviceSpecs.totalRamBytes)}`
                : 'Unavailable',
        },
        {
            label: 'Storage (ROM)',
            value: deviceSpecs?.totalRomBytes
                ? `${formatBytes(deviceSpecs.availRomBytes)} free / ${formatBytes(deviceSpecs.totalRomBytes)}`
                : 'Unavailable',
        },
        {
            label: 'Processor',
            value: deviceSpecs?.cpuCores
                ? `${deviceSpecs.cpuCores} cores${deviceSpecs.abi ? ` · ${deviceSpecs.abi}` : ''}`
                : deviceSpecs?.hardware || 'ARM64 / Local CPU',
        },
        {
            label: 'Display',
            value: `${Math.round(width)} × ${Math.round(height)} pt`,
        },
        {
            label: 'Recommended',
            value: recommendedTier,
        },
    ];

    const tileBg = isDark ? '#1E293B' : '#F2F2F7';

    return (
        <Animated.View
            pointerEvents={visible ? 'auto' : 'none'}
            style={[
                styles.root,
                {
                    opacity: enterAnim,
                    transform: [{ translateY }],
                },
            ]}
        >
            <Animated.View
                style={[
                    styles.blurWrap,
                    isEntering && SUPPORTS_BLUR && { filter: [{ blur: enterBlur }] },
                ]}
            >
                {downloadViewModel ? (
                    <ModelDownloadingView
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
                    <ModelInfoView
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
                            style={styles.list}
                            contentContainerStyle={styles.listContent}
                            stickyHeaderIndices={[1]}
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                        >
                            <View style={styles.catalogInset}>
                                <Text style={[styles.title, isDark && styles.titleDark]}>
                                    Download Chat Model
                                </Text>
                                <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
                                    Pick a local GGUF model to run offline on your phone.
                                </Text>
                            </View>

                            <View
                                style={[
                                    styles.stickyControls,
                                    { backgroundColor: isDark ? '#131F22' : '#FFFFFF' },
                                ]}
                            >
                                <Pressable
                                    onPress={() => inputRef.current?.focus()}
                                    style={[
                                        styles.searchBox,
                                        isDark && styles.searchBoxDark,
                                        searchFocused && (isDark ? styles.searchBoxFocusedDark : styles.searchBoxFocused),
                                    ]}
                                >
                                    <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35"
                                            fill="none"
                                            stroke={
                                                searchFocused
                                                    ? (isDark ? '#0A84FF' : '#007AFF')
                                                    : (isDark ? '#94A3B8' : '#8E8E93')
                                            }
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
                                        placeholder="Search models or providers"
                                        placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
                                        selectionColor={isDark ? '#0A84FF' : '#007AFF'}
                                        returnKeyType="search"
                                        blurOnSubmit={false}
                                        autoCorrect={false}
                                        autoCapitalize="none"
                                        style={[styles.searchInput, isDark && styles.titleDark]}
                                    />
                                    {query.length > 0 ? (
                                        <UniversalButton
                                            onPress={() => setQuery('')}
                                            accessibilityRole="button"
                                            accessibilityLabel="Clear search"
                                            style={[styles.clearBtn, isDark && styles.clearBtnDark]}
                                        >
                                            <Svg width={12} height={12} viewBox="0 0 24 24" accessible={false}>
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
                                    style={styles.filterScroll}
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
                                style={[
                                    styles.catalogInset,
                                    isFiltering && {
                                        opacity: resultsOpacity,
                                        filter: SUPPORTS_BLUR ? [{ blur: resultsBlur }] : undefined,
                                    },
                                ]}
                            >
                                {filteredModels.length === 0 ? (
                                    <View style={styles.emptyWrap}>
                                        <Text style={[styles.emptyTitle, isDark && styles.titleDark]}>
                                            No matching models
                                        </Text>
                                        <Text style={[styles.emptySubtitle, isDark && styles.mutedDark]}>
                                            Try searching by model name, provider, or parameter size.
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
                                                                {item.imported || item.id.startsWith('hf-') ? (
                                                                    <View
                                                                        style={[
                                                                            styles.importedBadge,
                                                                            isDark && styles.importedBadgeDark,
                                                                        ]}
                                                                    >
                                                                        <Text
                                                                            style={[
                                                                                styles.importedBadgeText,
                                                                                isDark && styles.importedBadgeTextDark,
                                                                            ]}
                                                                        >
                                                                            Imported
                                                                        </Text>
                                                                    </View>
                                                                ) : null}
                                                                {item.reasoning ? (
                                                                    <View
                                                                        style={[
                                                                            styles.reasonBadge,
                                                                            isDark && styles.reasonBadgeDark,
                                                                        ]}
                                                                    >
                                                                        <Text
                                                                            style={[
                                                                                styles.reasonBadgeText,
                                                                                isDark && styles.reasonBadgeTextDark,
                                                                            ]}
                                                                        >
                                                                            Reasoning
                                                                        </Text>
                                                                    </View>
                                                                ) : null}
                                                                {compat.tier === 'perfect' && item.recommended ? (
                                                                    <View
                                                                        style={[
                                                                            styles.badge,
                                                                            isDark && styles.badgeDark,
                                                                        ]}
                                                                    >
                                                                        <Text
                                                                            style={[
                                                                                styles.badgeText,
                                                                                isDark && styles.badgeTextDark,
                                                                            ]}
                                                                        >
                                                                            Recommended
                                                                        </Text>
                                                                    </View>
                                                                ) : compat.tier === 'tight' ? (
                                                                    <View
                                                                        style={[
                                                                            styles.tightBadge,
                                                                            isDark && styles.tightBadgeDark,
                                                                        ]}
                                                                    >
                                                                        <Text
                                                                            style={[
                                                                                styles.tightBadgeText,
                                                                                isDark && styles.tightBadgeTextDark,
                                                                            ]}
                                                                        >
                                                                            Heavy
                                                                        </Text>
                                                                    </View>
                                                                ) : null}
                                                            </View>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={[styles.modelMeta, isDark && styles.mutedDark]}
                                                            >
                                                                {item.company} · {item.params} · {item.size} · ↓ {item.downloads}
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
                                                                    Ready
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

                        <View style={styles.floatingDock}>
                            <UniversalButton
                                onPress={() => {
                                    setImportError('');
                                    setImportOpen(true);
                                }}
                                accessibilityRole="button"
                                accessibilityLabel="Import model from Hugging Face"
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
                                Device specs for local GGUF models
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
                                    Hugging Face GGUF
                                </Text>
                                <Text style={[styles.sheetSubtitle, isDark && styles.mutedDark]}>
                                    Search or paste a repo to fetch live downloads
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
                                placeholder="Search Hugging Face or paste owner/repo"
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
                    ) : importError ? (
                        <Text style={styles.importError}>{importError}</Text>
                    ) : hfResults.length === 0 ? (
                        <Text style={[styles.emptySubtitle, isDark && styles.mutedDark]}>
                            No GGUF models found for this query.
                        </Text>
                    ) : (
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
                                    return rank[a.hfCompat.tier] - rank[b.hfCompat.tier];
                                })
                                .map(({ hf, hfCompat }, index) => {
                                    const added = customModels.some((m) => m.id === `hf-${hf.id}`);
                                    const hfIncompatible = hfCompat.tier === 'incompatible' && !added;
                                    return (
                                        <View key={hf.id}>
                                            <View style={[styles.modelRow, hfIncompatible && styles.modelRowFaded]}>
                                                <View style={[styles.logoTile, { backgroundColor: tileBg }]}>
                                                    <Image
                                                        source={require('../../assets/hugging-face.png')}
                                                        accessibilityElementsHidden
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
                                                            {hf.name}
                                                        </Text>
                                                        {hfCompat.tier === 'tight' ? (
                                                            <View
                                                                style={[
                                                                    styles.tightBadge,
                                                                    isDark && styles.tightBadgeDark,
                                                                ]}
                                                            >
                                                                <Text
                                                                    style={[
                                                                        styles.tightBadgeText,
                                                                        isDark && styles.tightBadgeTextDark,
                                                                    ]}
                                                                >
                                                                    Heavy
                                                                </Text>
                                                            </View>
                                                        ) : null}
                                                    </View>
                                                    <Text
                                                        numberOfLines={1}
                                                        style={[styles.modelMeta, isDark && styles.mutedDark]}
                                                    >
                                                        {hf.quant} · {hf.size} · ↓ {hf.downloads} · ♥ {hf.likes}
                                                    </Text>
                                                    <Text
                                                        numberOfLines={1}
                                                        style={[
                                                            styles.modelSummary,
                                                            isDark && styles.mutedDark,
                                                            hfIncompatible && styles.incompatibleDetail,
                                                        ]}
                                                    >
                                                        {hfIncompatible || hfCompat.tier === 'tight'
                                                            ? hfCompat.detail
                                                            : hf.repo}
                                                    </Text>
                                                </View>
                                                <UniversalButton
                                                    onPress={() => handleImportHfItem(hf)}
                                                    disabled={hfIncompatible}
                                                    accessibilityRole="button"
                                                    pressedScale={0.93}
                                                    style={[
                                                        styles.actionBtn,
                                                        isDark && styles.actionBtnDark,
                                                        hfIncompatible && (isDark ? styles.actionBtnDisabledDark : styles.actionBtnDisabled),
                                                        added && (isDark ? styles.actionBtnSelectedDark : styles.actionBtnSelected),
                                                    ]}
                                                >
                                                    {hfIncompatible ? (
                                                        <Text style={[styles.actionTextDisabled, isDark && styles.mutedDark]}>
                                                            {hfCompat.pillLabel}
                                                        </Text>
                                                    ) : (
                                                        <Text
                                                            style={[
                                                                styles.actionText,
                                                                isDark && styles.actionTextDark,
                                                                added && styles.actionTextSelected,
                                                            ]}
                                                        >
                                                            {added ? 'Added' : 'Import'}
                                                        </Text>
                                                    )}
                                                </UniversalButton>
                                            </View>
                                            {index < hfResults.length - 1 ? (
                                                <View style={[styles.divider, isDark && styles.dividerDark]} />
                                            ) : null}
                                        </View>
                                    );
                                })}
                        </AppleCard>
                    )}
                </View>
            </BottomSheet>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        paddingTop: 12,
    },
    blurWrap: {
        flex: 1,
    },
    stickyControls: {
        paddingTop: 4,
        paddingBottom: 8,
    },
    title: {
        fontSize: 25,
        fontWeight: '700',
        letterSpacing: -0.45,
        color: '#000000',
        marginBottom: 6,
    },
    titleDark: {
        color: '#F8FAFC',
    },
    subtitle: {
        fontSize: 15,
        lineHeight: 20,
        color: '#8E8E93',
        marginBottom: 14,
    },
    mutedDark: {
        color: '#94A3B8',
    },
    searchBox: {
        marginHorizontal: 22,
        height: 44,
        borderRadius: 999,
        backgroundColor: '#F4F5F7',
        borderWidth: 1.2,
        borderColor: 'rgba(15, 23, 42, 0.08)',
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        marginBottom: 12,
    },
    searchBoxDark: {
        backgroundColor: '#19282D',
        borderColor: 'rgba(255, 255, 255, 0.09)',
    },
    searchBoxFocused: {
        backgroundColor: '#FFFFFF',
        borderColor: '#007AFF',
    },
    searchBoxFocusedDark: {
        backgroundColor: '#1E3036',
        borderColor: '#0A84FF',
    },
    searchInput: {
        flex: 1,
        fontSize: 15,
        letterSpacing: -0.15,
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
        backgroundColor: '#475569',
    },
    filterScroll: {
        flexGrow: 0,
    },
    filterContent: {
        gap: 8,
        paddingHorizontal: 22,
    },
    filterPill: {
        height: 34,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: '#F4F5F7',
        borderWidth: 1,
        borderColor: 'rgba(15, 23, 42, 0.08)',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    filterPillDark: {
        backgroundColor: '#19282D',
        borderColor: 'rgba(255, 255, 255, 0.09)',
    },
    filterPillActive: {
        backgroundColor: '#EAF3FF',
        borderColor: '#007AFF',
    },
    filterPillActiveDark: {
        backgroundColor: '#132C47',
        borderColor: '#0A84FF',
    },
    filterLogo: {
        width: 16,
        height: 16,
    },
    allLogoStack: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    stackCircle: {
        width: 17,
        height: 17,
        borderRadius: 9,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    stackLogo: {
        width: 12,
        height: 12,
    },
    filterText: {
        fontSize: 13,
        fontWeight: '600',
        letterSpacing: -0.1,
        color: '#3A3A3C',
    },
    filterTextDark: {
        color: '#CBD5E1',
    },
    filterTextActive: {
        color: '#007AFF',
    },
    filterTextActiveDark: {
        color: '#60A5FA',
    },
    list: {
        flex: 1,
        marginHorizontal: -22,
    },
    catalogInset: {
        paddingHorizontal: 22,
    },
    listContent: {
        paddingBottom: 78,
    },
    floatingDock: {
        position: 'absolute',
        right: 0,
        bottom: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    dockButton: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#F2F2F7',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(15, 23, 42, 0.12)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dockButtonDark: {
        backgroundColor: '#1B2B30',
        borderColor: 'rgba(255, 255, 255, 0.14)',
    },
    dockHfIcon: {
        width: 28,
        height: 28,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    sheetHeaderIcon: {
        width: 36,
        height: 36,
    },
    phoneHeaderIcon: {
        width: 24,
        height: 44,
    },
    sheetHeaderText: {
        flex: 1,
    },
    sheetTitle: {
        fontSize: 18,
        fontWeight: '700',
        letterSpacing: -0.3,
        color: '#000000',
    },
    sheetSubtitle: {
        fontSize: 13.5,
        color: '#8E8E93',
        marginTop: 2,
    },
    specRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 13,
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
        marginLeft: 12,
    },
    specDivider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: '#E5E5EA',
    },
    importForm: {
        gap: 12,
        minHeight: 220,
    },
    hfSheetHeader: {
        width: '100%',
        gap: 12,
    },
    hfHeaderTitleRow: {
        paddingRight: 40,
    },
    hfSearchBox: {
        height: 42,
        borderRadius: 999,
        backgroundColor: '#F4F5F7',
        borderWidth: 1,
        borderColor: 'rgba(15, 23, 42, 0.08)',
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    hfSearchBoxDark: {
        backgroundColor: '#19282D',
        borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    hfSearchInput: {
        flex: 1,
        fontSize: 14.5,
        color: '#000000',
        paddingVertical: 0,
    },
    importError: {
        fontSize: 13,
        color: '#FF3B30',
        textAlign: 'center',
        paddingVertical: 12,
    },
    modelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 11,
    },
    modelRowFaded: {
        opacity: 0.42,
    },
    logoTile: {
        width: 36,
        height: 36,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    logo: {
        width: 24,
        height: 24,
    },
    modelInfo: {
        flex: 1,
        paddingRight: 10,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    modelName: {
        fontSize: 15.5,
        fontWeight: '600',
        color: '#000000',
        letterSpacing: -0.2,
        flexShrink: 1,
    },
    reasonBadge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        backgroundColor: '#F3E8FF',
    },
    reasonBadgeDark: {
        backgroundColor: '#2E1A47',
    },
    reasonBadgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#7C3AED',
    },
    reasonBadgeTextDark: {
        color: '#C084FC',
    },
    badge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        backgroundColor: '#E5F1FF',
    },
    badgeDark: {
        backgroundColor: '#1E3A5F',
    },
    badgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#007AFF',
    },
    badgeTextDark: {
        color: '#60A5FA',
    },
    importedBadge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        backgroundColor: '#DCFCE7',
    },
    importedBadgeDark: {
        backgroundColor: '#143524',
    },
    importedBadgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#15803D',
    },
    importedBadgeTextDark: {
        color: '#4ADE80',
    },
    tightBadge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 6,
        backgroundColor: '#FEF3C7',
    },
    tightBadgeDark: {
        backgroundColor: '#3B2F12',
    },
    tightBadgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#D97706',
    },
    tightBadgeTextDark: {
        color: '#FBBF24',
    },
    incompatibleDetail: {
        color: '#EF4444',
    },
    actionBtnDisabled: {
        backgroundColor: '#E5E7EB',
    },
    actionBtnDisabledDark: {
        backgroundColor: '#1F2D33',
    },
    actionTextDisabled: {
        fontSize: 11.5,
        fontWeight: '600',
        color: '#6B7280',
    },
    modelMeta: {
        fontSize: 12.5,
        fontWeight: '500',
        color: '#6E6E73',
        marginTop: 2,
    },
    modelSummary: {
        fontSize: 12.5,
        color: '#8E8E93',
        marginTop: 1,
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
        color: '#007AFF',
    },
    actionTextDark: {
        color: '#60A5FA',
    },
    actionTextSelected: {
        color: '#FFFFFF',
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: '#E5E5EA',
        marginLeft: 48,
    },
    dividerDark: {
        backgroundColor: '#1F3136',
    },
    skeletonIcon: {
        width: 36,
        height: 36,
        borderRadius: 9,
        marginRight: 12,
    },
    skeletonTitle: {
        width: '62%',
        height: 14,
        borderRadius: 7,
        marginBottom: 7,
    },
    skeletonSub: {
        width: '44%',
        height: 11,
        borderRadius: 5.5,
    },
    skeletonPill: {
        width: 68,
        height: 30,
        borderRadius: 15,
    },
    emptyWrap: {
        paddingVertical: 40,
        alignItems: 'center',
    },
    emptyTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#000000',
        marginBottom: 4,
    },
    emptySubtitle: {
        fontSize: 13.5,
        color: '#8E8E93',
        textAlign: 'center',
    },
});
