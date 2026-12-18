import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';
import type { ModelDetailData } from './model-info-view';

const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const MODEL_FILES_STORAGE_KEY = '@rivo_downloaded_model_files';
const ACTIVE_DOWNLOAD_MODEL_KEY = '@rivo_active_download_model';

interface NativeDownloadSnapshot {
  status?: 'idle' | 'downloading' | 'paused' | 'done' | 'cancelled' | 'error';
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
      clearDownloadState: () => Promise<boolean>;
      isDownloaded: (
        filename: string,
        expectedBytes: number,
      ) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
    }
  | undefined;

function resolveModelIconKey(ownedBy: string, name: string): string {
  const hay = `${ownedBy} ${name}`.toLowerCase();
  if (hay.includes('google') || hay.includes('gemma')) return 'google';
  if (hay.includes('meta') || hay.includes('llama')) return 'meta';
  if (hay.includes('mistral') || hay.includes('ministral') || hay.includes('mathstral')) {
    return 'mistral';
  }
  if (hay.includes('qwen') || hay.includes('alibaba')) return 'qwen';
  if (hay.includes('deepseek')) return 'deepseek';
  if (hay.includes('microsoft') || hay.includes('phi')) return 'microsoft';
  return 'huggingface';
}

function toFriendlyNetworkError(rawMsg: string): string {
  const isNetworkErr =
    /UnknownHostException|Unable to resolve host|Network request failed|ConnectException|SocketTimeoutException|timed out|EAI_AGAIN/i.test(
      rawMsg,
    );
  return isNetworkErr
    ? 'No internet connection or DNS unavailable. Check Wi-Fi / mobile data and try again.'
    : rawMsg;
}

const HF_REPO_MAP: Record<string, string> = {
  'gemma-4-e2b': 'unsloth/gemma-3-1b-it-GGUF',
  'gemma-4-e4b': 'unsloth/gemma-3-4b-it-GGUF',
  'gemma-3-1b': 'bartowski/google_gemma-3-1b-it-GGUF',
  'gemma-3-4b': 'bartowski/google_gemma-3-4b-it-GGUF',
  'llama-3.2-1b': 'bartowski/Llama-3.2-1B-Instruct-GGUF',
  'llama-3.2-3b': 'bartowski/Llama-3.2-3B-Instruct-GGUF',
  'llama-3.1-8b': 'bartowski/Meta-Llama-3.1-8B-Instruct-GGUF',
  'ministral-3b': 'bartowski/mistralai_Ministral-3-3B-Instruct-2512-GGUF',
  'mistral-7b-v0.3': 'bartowski/Mistral-7B-Instruct-v0.3-GGUF',
  'mathstral-7b': 'bartowski/mathstral-7B-v0.1-GGUF',
  'qwen-3.5-0.8b': 'Qwen/Qwen2.5-0.5B-Instruct-GGUF',
  'qwen-3.5-1.7b': 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
  'qwen-3.5-4b': 'Qwen/Qwen3-4B-GGUF',
  'qwen-3-1.7b': 'Qwen/Qwen3-1.7B-GGUF',
  'qwen-2.5-coder-1.5b': 'Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF',
  'deepseek-r1-1.5b': 'bartowski/DeepSeek-R1-Distill-Qwen-1.5B-GGUF',
  'deepseek-r1-8b': 'bartowski/DeepSeek-R1-Distill-Llama-8B-GGUF',
  'phi-4-mini-reasoning': 'bartowski/microsoft_Phi-4-mini-reasoning-GGUF',
  'phi-3.5-mini': 'bartowski/Phi-3.5-mini-instruct-GGUF',
  'smollm2-360m': 'bartowski/SmolLM2-360M-Instruct-GGUF',
  'smollm2-1.7b': 'bartowski/SmolLM2-1.7B-Instruct-GGUF',
  'smollm3-3b': 'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF',
};

function parseTotalMb(size: string): number {
  const match = size.match(/([\d.]+)\s*(GB|MB)/i);
  if (!match) return 1024;
  const val = parseFloat(match[1]);
  if (Number.isNaN(val)) return 1024;
  return match[2].toUpperCase() === 'GB' ? Math.round(val * 1024) : Math.round(val);
}

function formatMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

type DownloadStage = 'idle' | 'resolving' | 'downloading' | 'paused' | 'done';

interface ModelDownloadingViewProps {
  model: ModelDetailData;
  isDownloaded: boolean;
  onComplete: (modelId: string) => void;
  onContinue?: () => void;
  onUninstall?: () => void;
}

export default function ModelDownloadingView({
  model,
  isDownloaded,
  onComplete,
  onContinue,
  onUninstall,
}: ModelDownloadingViewProps) {
  const isDark = useColorScheme() === 'dark';
  const [isEntering, setIsEntering] = useState(SUPPORTS_BLUR);
  const [stage, setStage] = useState<DownloadStage>(isDownloaded ? 'done' : 'idle');
  const [progress, setProgress] = useState(isDownloaded ? 100 : 0);
  const [speedMb, setSpeedMb] = useState('0.0 MB/s');
  const [resolvedFile, setResolvedFile] = useState(`${model.name.replace(/\s+/g, '-')}.${model.quant}.gguf`);
  const [totalMb, setTotalMb] = useState(() => parseTotalMb(model.size));
  const [statusError, setStatusError] = useState('');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [uninstallConfirmOpen, setUninstallConfirmOpen] = useState(false);
  const [isFooterBlurring, setIsFooterBlurring] = useState(false);

  const enterAnim = useRef(new Animated.Value(0)).current;
  const blurAnim = useRef(new Animated.Value(0)).current;
  const footerAnim = useRef(new Animated.Value(1)).current;
  const footerBlurAnim = useRef(new Animated.Value(1)).current;
  const prevStageRef = useRef<DownloadStage>(stage);
  const barAnim = useRef(new Animated.Value(isDownloaded ? 1 : 0)).current;
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);
  const resumeUrlRef = useRef('');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const hfRepo = model.repo || HF_REPO_MAP[model.id] || `huggingface/${model.name}`;

  useEffect(() => {
    enterAnim.setValue(0);
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 300,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();

    if (SUPPORTS_BLUR) {
      blurAnim.setValue(0);
      setIsEntering(true);
      Animated.timing(blurAnim, {
        toValue: 1,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) setIsEntering(false);
      });
    }

    return () => {
      abortRef.current?.abort();
    };
  }, [model.id, enterAnim, blurAnim]);

  useEffect(() => {
    if (prevStageRef.current === stage) return;
    prevStageRef.current = stage;

    footerAnim.setValue(0);
    Animated.timing(footerAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();

    if (SUPPORTS_BLUR) {
      footerBlurAnim.setValue(0);
      setIsFooterBlurring(true);
      Animated.timing(footerBlurAnim, {
        toValue: 1,
        duration: 320,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) setIsFooterBlurring(false);
      });
    }
  }, [stage, footerAnim, footerBlurAnim]);

  useEffect(() => {
    let active = true;
    const syncInitialState = async () => {
      if (RivoModelDownloader?.getDownloadState) {
        try {
          const snap = await RivoModelDownloader.getDownloadState(model.id);
          if (!active) return;
          if (snap.modelId === model.id && snap.status && snap.status !== 'idle') {
            if (snap.filename) setResolvedFile(snap.filename);
            if (snap.url) resumeUrlRef.current = snap.url;
            const total = snap.totalBytes ?? 0;
            const written = snap.bytesWritten ?? 0;
            if (total > 0) {
              setTotalMb(Math.max(1, total / (1024 * 1024)));
            }
            if (snap.status === 'done' && snap.filePath) {
              try {
                const raw = await AsyncStorage.getItem(MODEL_FILES_STORAGE_KEY);
                const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
                existing[model.id] = {
                  filePath: snap.filePath,
                  filename: snap.filename || resolvedFile,
                  sizeBytes: written,
                  repo: hfRepo,
                };
                await AsyncStorage.setItem(MODEL_FILES_STORAGE_KEY, JSON.stringify(existing));
              } catch {
              }
              setStage('done');
              setProgress(100);
              setSpeedMb('0.0 MB/s');
              onCompleteRef.current(model.id);
              return;
            }
            if (snap.status === 'downloading') {
              const pct = total > 0 ? Math.min(99, Math.max(0, Math.round((written / total) * 100))) : 0;
              setStage('downloading');
              setProgress(pct);
              return;
            }
            if (snap.status === 'paused' || snap.status === 'error') {
              const pct = total > 0 ? Math.min(99, Math.max(0, Math.round((written / total) * 100))) : 0;
              setStage(written > 0 || snap.url ? 'paused' : 'idle');
              setProgress(pct);
              setSpeedMb('0.0 MB/s');
              if (snap.status === 'error' && snap.errorMessage) {
                setStatusError(toFriendlyNetworkError(snap.errorMessage));
              }
              return;
            }
          }
        } catch {
        }
      }

      if (!isDownloaded || !RivoModelDownloader?.isDownloaded) return;
      try {
        const raw = await AsyncStorage.getItem(MODEL_FILES_STORAGE_KEY);
        if (!active) return;
        const map = raw
          ? (JSON.parse(raw) as Record<
              string,
              { filename?: string; sizeBytes?: number }
            >)
          : {};
        const entry = map[model.id];
        if (!entry?.filename) {
          setStage('idle');
          setProgress(0);
          return;
        }
        const check = await RivoModelDownloader.isDownloaded(
          entry.filename,
          entry.sizeBytes ?? 0,
        );
        if (!active) return;
        if (check.exists) {
          setResolvedFile(entry.filename);
          if (check.sizeBytes > 0) {
            setTotalMb(Math.max(1, check.sizeBytes / (1024 * 1024)));
          }
          setStage('done');
          setProgress(100);
        } else {
          setStage('idle');
          setProgress(0);
        }
      } catch {
      }
    };

    syncInitialState();
    return () => {
      active = false;
    };
  }, [isDownloaded, model.id, hfRepo]);

  useEffect(() => {
    if (!RivoModelDownloader) return;
    const emitter = new NativeEventEmitter(NativeModules.RivoModelDownloader);
    const sub = emitter.addListener(
      'RivoModelDownloadProgress',
      (event: NativeDownloadSnapshot) => {
        if (event.modelId !== model.id || cancelledRef.current) return;
        const written = event.bytesWritten ?? 0;
        const total = event.totalBytes ?? 0;
        const speed = event.speedBps ?? 0;
        if (total > 0) {
          setTotalMb(Math.max(1, total / (1024 * 1024)));
        }

        if (event.status === 'downloading') {
          if (total > 0) {
            const pct = Math.min(99, Math.max(0, Math.round((written / total) * 100)));
            setProgress(pct);
          }
          setStage('downloading');
          setSpeedMb(`${(speed / (1024 * 1024)).toFixed(1)} MB/s`);
          return;
        }

        if (event.status === 'paused') {
          if (total > 0) {
            const pct = Math.min(99, Math.max(0, Math.round((written / total) * 100)));
            setProgress(pct);
          }
          setStage('paused');
          setSpeedMb('0.0 MB/s');
          return;
        }

        if (event.status === 'done') {
          AsyncStorage.getItem(MODEL_FILES_STORAGE_KEY)
            .then((raw) => {
              const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
              existing[model.id] = {
                filePath: event.filePath || '',
                filename: event.filename || resolvedFile,
                sizeBytes: written,
                repo: hfRepo,
              };
              return AsyncStorage.setItem(MODEL_FILES_STORAGE_KEY, JSON.stringify(existing));
            })
            .catch(() => { });
          setProgress(100);
          setSpeedMb('0.0 MB/s');
          setCancelConfirmOpen(false);
          setStage('done');
          onCompleteRef.current(model.id);
          return;
        }

        if (event.status === 'cancelled') {
          AsyncStorage.removeItem(ACTIVE_DOWNLOAD_MODEL_KEY).catch(() => { });
          resumeUrlRef.current = '';
          setStage('idle');
          setProgress(0);
          setSpeedMb('0.0 MB/s');
          barAnim.setValue(0);
          return;
        }

        if (event.status === 'error') {
          setSpeedMb('0.0 MB/s');
          setStatusError(
            toFriendlyNetworkError(event.errorMessage || 'Download failed. Tap Resume to continue.'),
          );
          setStage(written > 0 || resumeUrlRef.current ? 'paused' : 'idle');
        }
      },
    );
    return () => sub.remove();
  }, [model.id, hfRepo, resolvedFile, barAnim]);

  useEffect(() => {
    Animated.timing(barAnim, {
      toValue: progress / 100,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [progress, barAnim]);

  const stopActiveDownload = () => {
    cancelledRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    RivoModelDownloader?.cancelDownload?.(model.id).catch(() => { });
  };

  const ensureNotificationPermission = async () => {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch {
      }
    }
  };

  const handleStartDownload = async () => {
    if (stage === 'resolving' || stage === 'downloading' || stage === 'done') return;
    cancelledRef.current = false;
    setStatusError('');
    const iconKey = resolveModelIconKey(model.ownedBy, model.name);

    if (stage === 'paused' && resumeUrlRef.current) {
      if (!RivoModelDownloader?.startDownload) {
        setStatusError('Native downloader unavailable. Rebuild the app.');
        return;
      }
      await ensureNotificationPermission();
      setStage('downloading');
      setSpeedMb('0.0 MB/s');
      try {
        const { logo: _logo, ...serializable } = model;
        await AsyncStorage.setItem(ACTIVE_DOWNLOAD_MODEL_KEY, JSON.stringify(serializable));
        await RivoModelDownloader.startDownload(
          model.id,
          resumeUrlRef.current,
          resolvedFile,
          model.name,
          iconKey,
        );
      } catch (err: unknown) {
        setStatusError(
          toFriendlyNetworkError(
            err instanceof Error ? err.message : 'Unable to resume download.',
          ),
        );
        setStage('paused');
      }
      return;
    }

    setStage('resolving');
    setProgress(0);
    setSpeedMb('0.0 MB/s');
    barAnim.setValue(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const treeRes = await fetch(
        `https://huggingface.co/api/models/${hfRepo}/tree/main?recursive=true`,
        { signal: controller.signal },
      );
      if (!treeRes.ok) {
        throw new Error(`Hugging Face returned HTTP ${treeRes.status}`);
      }
      const files = (await treeRes.json()) as { path?: string; size?: number }[];
      const nonChatRe =
        /(mmproj|clip|vae|lora|controlnet|imatrix|audio|whisper|tts|speech|embed|rerank)/i;
      const splitPartRe = /-\d{5}-of-\d{5}\.gguf$/i;
      const draftPathRe = /(^|\/)(mtp|dflash)\b/i;
      const allGgufs = files.filter((f) => f.path?.toLowerCase().endsWith('.gguf'));
      const singleGgufs = allGgufs.filter(
        (f) => f.path && !nonChatRe.test(f.path) && !splitPartRe.test(f.path),
      );
      if (singleGgufs.length === 0 && allGgufs.some((f) => splitPartRe.test(f.path || ''))) {
        throw new Error('This model uses split multi-part GGUF files. Pick a single-file GGUF.');
      }
      const rootGgufs = singleGgufs.filter((f) => f.path && !draftPathRe.test(f.path));
      const ggufs = rootGgufs.length > 0 ? rootGgufs : singleGgufs;
      const exactPrefix = `hf-${hfRepo}/`;
      const exactPath = model.id.startsWith(exactPrefix)
        ? model.id.slice(exactPrefix.length)
        : '';
      const hasSpecificQuant =
        Boolean(model.quant) && model.quant.toUpperCase() !== 'GGUF';
      const picked =
        (exactPath ? allGgufs.find((f) => f.path === exactPath) : undefined) ||
        (hasSpecificQuant
          ? ggufs.find((f) => new RegExp(model.quant, 'i').test(f.path || ''))
          : undefined) ||
        ggufs.find((f) => /q4_k_m/i.test(f.path || '')) ||
        ggufs.find((f) => /q4_k_s|q4_0|q5_k_m/i.test(f.path || '')) ||
        ggufs[0];

      if (!picked?.path) {
        throw new Error(`No .gguf file found in ${hfRepo}`);
      }
      if (controller.signal.aborted || cancelledRef.current) return;

      const fileLabel = picked.path.split('/').pop() || resolvedFile;
      const computedMb =
        picked.size && picked.size > 0
          ? Math.max(1, picked.size / (1024 * 1024))
          : parseTotalMb(model.size);
      const encodedPath = picked.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const downloadUrl = `https://huggingface.co/${hfRepo}/resolve/main/${encodedPath}`;

      if (!RivoModelDownloader?.startDownload) {
        throw new Error('Native downloader unavailable. Rebuild the app.');
      }

      resumeUrlRef.current = downloadUrl;
      setResolvedFile(fileLabel);
      setTotalMb(computedMb);
      setStage('downloading');

      try {
        const { logo: _logo, ...serializable } = model;
        await AsyncStorage.setItem(ACTIVE_DOWNLOAD_MODEL_KEY, JSON.stringify(serializable));
      } catch {
      }

      await ensureNotificationPermission();

      await RivoModelDownloader.startDownload(
        model.id,
        downloadUrl,
        fileLabel,
        model.name,
        iconKey,
      );
    } catch (err: unknown) {
      if (controller.signal.aborted || cancelledRef.current) {
        setStage('idle');
        setProgress(0);
        setSpeedMb('0.0 MB/s');
        return;
      }
      const rawMsg =
        err instanceof Error ? err.message : 'Download failed. Check internet connection.';
      setStatusError(toFriendlyNetworkError(rawMsg));
      setStage('idle');
      setProgress(0);
      setSpeedMb('0.0 MB/s');
    } finally {
      abortRef.current = null;
    }
  };

  const handlePause = () => {
    if (stage !== 'downloading') return;
    RivoModelDownloader?.pauseDownload?.(model.id).catch(() => { });
    setSpeedMb('0.0 MB/s');
    setStage('paused');
  };

  const handleCancel = () => {
    setCancelConfirmOpen(true);
  };

  const handleConfirmCancel = () => {
    setCancelConfirmOpen(false);
    stopActiveDownload();
    resumeUrlRef.current = '';
    AsyncStorage.removeItem(ACTIVE_DOWNLOAD_MODEL_KEY).catch(() => { });
    setStage('idle');
    setProgress(0);
    setSpeedMb('0.0 MB/s');
    barAnim.setValue(0);
  };

  const translateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const blurRadius = blurAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [22, 0],
  });
  const footerTranslateY = footerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });
  const footerScale = footerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1],
  });
  const footerOpacity = footerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.12, 1],
  });
  const footerBlurRadius = footerBlurAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const barWidth = barAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const downloadedMb = (totalMb * progress) / 100;

  return (
    <Animated.View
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
          styles.inner,
          isEntering && SUPPORTS_BLUR && { filter: [{ blur: blurRadius }] },
        ]}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.gifHero}>
            <Image
              source={
                stage === 'resolving' || stage === 'downloading'
                  ? require('../../assets/setup-icons/10-30-23-258_512.gif')
                  : require('../../assets/setup-icons/orb-static.png')
              }
              accessibilityLabel="Downloading model animation"
              style={styles.gifImage}
              resizeMode="contain"
            />
            <Text style={[styles.title, isDark && styles.titleDark]}>
              {stage === 'done'
                ? 'Model Ready'
                : stage === 'downloading'
                  ? 'Downloading Model'
                  : stage === 'paused'
                    ? 'Download Paused'
                    : stage === 'resolving'
                      ? 'Connecting to Hugging Face'
                      : 'Download Model'}
            </Text>
            <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
              {model.name} · {model.ownedBy}
            </Text>
          </View>

          <View style={[styles.progressCard, isDark && styles.progressCardDark]}>
            <View style={styles.progressHeader}>
              <View style={styles.modelPill}>
                <Image
                  source={model.logo}
                  accessibilityElementsHidden
                  style={styles.modelLogo}
                  resizeMode="contain"
                />
                <Text
                  numberOfLines={1}
                  style={[styles.fileName, isDark && styles.titleDark]}
                >
                  {resolvedFile}
                </Text>
              </View>
              <Text style={[styles.percentText, isDark && styles.percentTextDark]}>
                {progress}%
              </Text>
            </View>

            <View style={[styles.track, isDark && styles.trackDark]}>
              <Animated.View
                style={[
                  styles.fill,
                  {
                    width: barWidth,
                    backgroundColor:
                      stage === 'done'
                        ? '#16A34A'
                        : stage === 'paused'
                          ? '#F59E0B'
                          : (isDark ? '#0A84FF' : '#007AFF'),
                  },
                ]}
              />
            </View>

            <View style={styles.progressMetaRow}>
              <Text style={[styles.progressMeta, isDark && styles.mutedDark]}>
                {stage === 'idle'
                  ? `Package size · ${formatMb(totalMb)}`
                  : stage === 'resolving'
                    ? 'Fetching GGUF manifest from Hugging Face…'
                    : stage === 'done'
                      ? `${formatMb(totalMb)} saved locally`
                      : `${formatMb(downloadedMb)} / ${formatMb(totalMb)}`}
              </Text>
              <Text style={[styles.progressMeta, isDark && styles.mutedDark]}>
                {stage === 'downloading'
                  ? speedMb
                  : stage === 'paused'
                    ? 'Cached · Paused'
                    : stage === 'done'
                      ? 'Verified'
                      : model.quant}
              </Text>
            </View>
          </View>

          <AppleCard>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Source
              </Text>
              <Text numberOfLines={1} style={[styles.infoValue, isDark && styles.titleDark]}>
                {hfRepo}
              </Text>
            </View>
            <View style={[styles.divider, isDark && styles.dividerDark]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Quantization
              </Text>
              <Text style={[styles.infoValue, isDark && styles.titleDark]}>
                {model.quant} · GGUF
              </Text>
            </View>
            <View style={[styles.divider, isDark && styles.dividerDark]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Status
              </Text>
              <Text
                style={[
                  styles.infoValue,
                  {
                    color:
                      stage === 'done'
                        ? '#16A34A'
                        : stage === 'paused'
                          ? '#F59E0B'
                          : stage === 'downloading' || stage === 'resolving'
                            ? (isDark ? '#60A5FA' : '#007AFF')
                            : (isDark ? '#F8FAFC' : '#000000'),
                  },
                ]}
              >
                {stage === 'done'
                  ? 'Installed offline'
                  : stage === 'downloading'
                    ? 'Downloading in background…'
                    : stage === 'paused'
                      ? 'Paused · Progress cached'
                      : stage === 'resolving'
                        ? 'Preparing…'
                        : 'Waiting to start'}
              </Text>
            </View>
          </AppleCard>

          {statusError ? (
            <Text style={styles.errorText}>{statusError}</Text>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Animated.View
            style={{
              opacity: footerOpacity,
              transform: [{ translateY: footerTranslateY }, { scale: footerScale }],
            }}
          >
            <Animated.View
              style={
                isFooterBlurring && SUPPORTS_BLUR
                  ? { filter: [{ blur: footerBlurRadius }] }
                  : undefined
              }
            >
              {stage === 'idle' ? (
            <UniversalButton
              onPress={handleStartDownload}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.primaryBtn, isDark && styles.primaryBtnDark]}
            >
              <Text style={styles.primaryBtnText}>Start Download</Text>
            </UniversalButton>
          ) : stage === 'resolving' || stage === 'downloading' ? (
            <View style={styles.activeFooter}>
              <View style={[styles.loadingPill, isDark && styles.loadingPillDark]}>
                <UniversalLoader
                  size="mini"
                  color={isDark ? '#60A5FA' : '#007AFF'}
                  label="Downloading model"
                />
                <Text style={[styles.loadingPillText, isDark && styles.titleDark]}>
                  {stage === 'resolving' ? 'Fetching from Hugging Face…' : `Downloading ${progress}%`}
                </Text>
              </View>
              <View style={styles.actionRow}>
                {stage === 'downloading' ? (
                  <View style={styles.pauseWrap}>
                    <UniversalButton
                      onPress={handlePause}
                      accessibilityRole="button"
                      pressedScale={0.96}
                      style={[styles.pauseBtn, isDark && styles.pauseBtnDark]}
                    >
                      <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                        <Circle
                          cx={12}
                          cy={12}
                          r={10}
                          fill={isDark ? 'rgba(248, 250, 252, 0.14)' : 'rgba(0, 0, 0, 0.08)'}
                        />
                        <Rect
                          x={8.75}
                          y={7.75}
                          width={2.5}
                          height={8.5}
                          rx={1.25}
                          fill={isDark ? '#F8FAFC' : '#000000'}
                        />
                        <Rect
                          x={12.75}
                          y={7.75}
                          width={2.5}
                          height={8.5}
                          rx={1.25}
                          fill={isDark ? '#F8FAFC' : '#000000'}
                        />
                      </Svg>
                      <Text style={[styles.pauseText, isDark && styles.titleDark]}>
                        Pause
                      </Text>
                    </UniversalButton>
                  </View>
                ) : null}
                <View style={styles.cancelWrap}>
                  <UniversalButton
                    onPress={handleCancel}
                    accessibilityRole="button"
                    pressedScale={0.96}
                    style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
                  >
                    <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>
                      Cancel Download
                    </Text>
                  </UniversalButton>
                </View>
              </View>
            </View>
          ) : stage === 'paused' ? (
            <View style={styles.activeFooter}>
              <UniversalButton
                onPress={handleStartDownload}
                accessibilityRole="button"
                pressedScale={0.96}
                style={[styles.primaryBtn, isDark && styles.primaryBtnDark]}
              >
                <Text style={styles.primaryBtnText}>
                  Resume Download ({progress}%)
                </Text>
              </UniversalButton>
              <UniversalButton
                onPress={handleCancel}
                accessibilityRole="button"
                pressedScale={0.96}
                style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
              >
                <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>
                  Cancel Download
                </Text>
              </UniversalButton>
            </View>
          ) : (
            <View style={styles.activeFooter}>
              <UniversalButton
                onPress={onContinue}
                accessibilityRole="button"
                pressedScale={0.96}
                style={[styles.doneBanner, isDark && styles.doneBannerDark]}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </UniversalButton>
              {onUninstall ? (
                <UniversalButton
                  onPress={() => setUninstallConfirmOpen(true)}
                  accessibilityRole="button"
                  pressedScale={0.96}
                  style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
                >
                  <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>
                    Uninstall Model
                  </Text>
                </UniversalButton>
              ) : null}
            </View>
          )}
            </Animated.View>
          </Animated.View>
        </View>
      </Animated.View>

      <BottomSheet
        visible={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        header={
          <View style={styles.confirmHeader}>
            <Image
              source={model.logo}
              accessibilityElementsHidden
              style={styles.confirmLogo}
              resizeMode="contain"
            />
            <View style={styles.confirmHeaderText}>
              <Text style={[styles.confirmTitle, isDark && styles.titleDark]}>
                Cancel Download?
              </Text>
              <Text numberOfLines={1} style={[styles.confirmSub, isDark && styles.mutedDark]}>
                {model.name} · {progress}% completed
              </Text>
            </View>
          </View>
        }
      >
        <View style={styles.confirmBody}>
          <Text style={[styles.confirmDesc, isDark && styles.mutedDark]}>
            Stopping now will discard the partial file saved so far. You can start the download again anytime.
          </Text>
          <View style={styles.confirmActions}>
            <UniversalButton
              onPress={handleConfirmCancel}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
            >
              <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>
                Yes, Cancel Download
              </Text>
            </UniversalButton>
            <UniversalButton
              onPress={() => setCancelConfirmOpen(false)}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.keepBtn, isDark && styles.keepBtnDark]}
            >
              <Text style={[styles.keepBtnText, isDark && styles.titleDark]}>
                Keep Downloading
              </Text>
            </UniversalButton>
          </View>
        </View>
      </BottomSheet>
      <BottomSheet
        visible={uninstallConfirmOpen}
        onClose={() => setUninstallConfirmOpen(false)}
        header={
          <View style={styles.confirmHeader}>
            <Image
              source={model.logo}
              accessibilityElementsHidden
              style={styles.confirmLogo}
              resizeMode="contain"
            />
            <View style={styles.confirmHeaderText}>
              <Text style={[styles.confirmTitle, isDark && styles.titleDark]}>
                Uninstall Model?
              </Text>
              <Text numberOfLines={1} style={[styles.confirmSub, isDark && styles.mutedDark]}>
                {model.name} · {formatMb(totalMb)}
              </Text>
            </View>
          </View>
        }
      >
        <View style={styles.confirmBody}>
          <Text style={[styles.confirmDesc, isDark && styles.mutedDark]}>
            This will remove the downloaded GGUF file from your device and free up {formatMb(totalMb)}. You can download it again anytime.
          </Text>
          <View style={styles.confirmActions}>
            <UniversalButton
              onPress={() => {
                setUninstallConfirmOpen(false);
                resumeUrlRef.current = '';
                setStage('idle');
                setProgress(0);
                setSpeedMb('0.0 MB/s');
                barAnim.setValue(0);
                onUninstall?.();
              }}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
            >
              <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>
                Yes, Uninstall
              </Text>
            </UniversalButton>
            <UniversalButton
              onPress={() => setUninstallConfirmOpen(false)}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.keepBtn, isDark && styles.keepBtnDark]}
            >
              <Text style={[styles.keepBtnText, isDark && styles.titleDark]}>
                Keep Model
              </Text>
            </UniversalButton>
          </View>
        </View>
      </BottomSheet>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 8,
  },
  inner: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  gifHero: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 18,
  },
  gifImage: {
    width: 140,
    height: 140,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#000000',
    textAlign: 'center',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 14.5,
    color: '#8E8E93',
    marginTop: 4,
    textAlign: 'center',
  },
  mutedDark: {
    color: '#94A3B8',
  },
  progressCard: {
    borderRadius: 18,
    backgroundColor: '#F4F5F7',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    padding: 14,
    marginBottom: 16,
  },
  progressCardDark: {
    backgroundColor: '#19282D',
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  modelLogo: {
    width: 20,
    height: 20,
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#000000',
    flexShrink: 1,
  },
  percentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  percentTextDark: {
    color: '#60A5FA',
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  trackDark: {
    backgroundColor: '#24383F',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  progressMeta: {
    fontSize: 12.5,
    color: '#6E6E73',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  infoLabel: {
    fontSize: 14.5,
    color: '#6E6E73',
  },
  infoValue: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#000000',
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
  },
  dividerDark: {
    backgroundColor: '#1F3136',
  },
  errorText: {
    fontSize: 13,
    color: '#FF3B30',
    textAlign: 'center',
    marginTop: 10,
  },
  footer: {
    paddingTop: 10,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnDark: {
    backgroundColor: '#0A84FF',
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  activeFooter: {
    gap: 10,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pauseWrap: {
    flex: 1,
  },
  cancelWrap: {
    flex: 1.45,
  },
  pauseBtn: {
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#F2F2F7',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  pauseBtnDark: {
    backgroundColor: '#1B2B30',
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  pauseText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#000000',
  },
  loadingPill: {
    height: 46,
    borderRadius: 999,
    backgroundColor: '#F2F2F7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingPillDark: {
    backgroundColor: '#1B2B30',
  },
  loadingPillText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#000000',
  },
  cancelBtn: {
    height: 48,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 59, 48, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 59, 48, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cancelBtnDark: {
    backgroundColor: 'rgba(255, 69, 58, 0.14)',
    borderColor: 'rgba(255, 69, 58, 0.28)',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: '#FF3B30',
  },
  cancelTextDark: {
    color: '#FF453A',
  },
  doneBanner: {
    height: 52,
    borderRadius: 999,
    backgroundColor: '#16A34A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  doneBannerDark: {
    backgroundColor: '#15803D',
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  confirmLogo: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  confirmHeaderText: {
    flex: 1,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#000000',
  },
  confirmSub: {
    fontSize: 13.5,
    color: '#6E6E73',
    marginTop: 2,
  },
  confirmBody: {
    gap: 16,
    paddingTop: 4,
  },
  confirmDesc: {
    fontSize: 14.5,
    lineHeight: 20,
    color: '#6E6E73',
  },
  confirmActions: {
    gap: 10,
  },
  keepBtn: {
    height: 46,
    borderRadius: 999,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepBtnDark: {
    backgroundColor: '#1B2B30',
  },
  keepBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#000000',
  },
});
