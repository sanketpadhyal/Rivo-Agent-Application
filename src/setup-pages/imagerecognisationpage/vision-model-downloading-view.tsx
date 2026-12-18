import AsyncStorage from '@react-native-async-storage/async-storage';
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
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';

const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const VISION_STORAGE_KEY = 'rivo_downloaded_vision_models_v1';
const VISION_FILES_STORAGE_KEY = '@rivo_downloaded_vision_model_files';
const ACTIVE_VISION_DOWNLOAD_KEY = '@rivo_active_vision_download_model';

const VISION_MODEL = {
  id: 'smolvlm-256m-vision',
  mmprojId: 'smolvlm-256m-vision-mmproj',
  name: 'SmolVLM 256M Vision',
  ownedBy: 'Hugging Face',
  repo: 'ggml-org/SmolVLM-256M-Instruct-GGUF',
  quant: 'Q8_0',
  sizeMb: 167,
  mmprojSizeMb: 99,
  defaultFile: 'SmolVLM-256M-Instruct-Q8_0.gguf',
  defaultMmprojFile: 'mmproj-SmolVLM-256M-Instruct-Q8_0.gguf',
  logo: require('../../assets/hugging-face.png'),
};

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
      deleteModel: (filename: string) => Promise<boolean>;
      isDownloaded: (
        filename: string,
        expectedBytes: number,
      ) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
    }
  | undefined;

function toFriendlyNetworkError(rawMsg: string): string {
  const isNetworkErr =
    /UnknownHostException|Unable to resolve host|Network request failed|ConnectException|SocketTimeoutException|timed out|EAI_AGAIN/i.test(
      rawMsg,
    );
  return isNetworkErr
    ? 'No internet connection or DNS unavailable. Check Wi-Fi / mobile data and try again.'
    : rawMsg;
}

function formatMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

type DownloadStage = 'idle' | 'resolving' | 'downloading' | 'paused' | 'done';

interface VisionModelDownloadingViewProps {
  visible: boolean;
  onInstalledChange?: (installed: boolean) => void;
  onContinue?: () => void;
}

export default function VisionModelDownloadingView({
  visible,
  onInstalledChange,
  onContinue,
}: VisionModelDownloadingViewProps) {
  const isDark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [isEntering, setIsEntering] = useState(false);
  const [stage, setStage] = useState<DownloadStage>('idle');
  const [progress, setProgress] = useState(0);
  const [speedMb, setSpeedMb] = useState('0.0 MB/s');
  const [resolvedFile, setResolvedFile] = useState(VISION_MODEL.defaultFile);
  const [totalMb, setTotalMb] = useState(VISION_MODEL.sizeMb);
  const [statusError, setStatusError] = useState('');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [uninstallConfirmOpen, setUninstallConfirmOpen] = useState(false);
  const [isFooterBlurring, setIsFooterBlurring] = useState(false);

  const enterAnim = useRef(new Animated.Value(0)).current;
  const blurAnim = useRef(new Animated.Value(0)).current;
  const footerAnim = useRef(new Animated.Value(1)).current;
  const footerBlurAnim = useRef(new Animated.Value(1)).current;
  const prevStageRef = useRef<DownloadStage>(stage);
  const barAnim = useRef(new Animated.Value(0)).current;
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);
  const resumeUrlRef = useRef('');
  const mainFilePathRef = useRef('');
  const mainSizeBytesRef = useRef(0);
  const mmprojDownloadingRef = useRef(false);
  const onInstalledRef = useRef(onInstalledChange);
  onInstalledRef.current = onInstalledChange;

  useEffect(() => {
    if (!visible) {
      enterAnim.setValue(0);
      blurAnim.setValue(0);
      setIsEntering(false);
      return;
    }
    enterAnim.setValue(0);
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 320,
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
  }, [visible, enterAnim, blurAnim]);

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
    onInstalledRef.current?.(stage === 'done');
  }, [stage]);

  useEffect(() => {
    let active = true;
    const syncInitialState = async () => {
      if (RivoModelDownloader?.getDownloadState) {
        try {
          const snap = await RivoModelDownloader.getDownloadState(VISION_MODEL.id);
          if (!active) return;
          if (snap.modelId === VISION_MODEL.id && snap.status && snap.status !== 'idle') {
            if (snap.filename) setResolvedFile(snap.filename);
            if (snap.url) resumeUrlRef.current = snap.url;
            const total = snap.totalBytes ?? 0;
            const written = snap.bytesWritten ?? 0;
            if (total > 0) {
              setTotalMb(Math.max(1, total / (1024 * 1024)));
            }
            if (snap.status === 'done' && snap.filePath) {
              mainFilePathRef.current = snap.filePath;
              mainSizeBytesRef.current = written;
              let mmprojPath = '';
              if (RivoModelDownloader?.isDownloaded) {
                try {
                  const mmCheck = await RivoModelDownloader.isDownloaded(
                    VISION_MODEL.defaultMmprojFile,
                    0,
                  );
                  if (mmCheck.exists && mmCheck.filePath) {
                    mmprojPath = mmCheck.filePath;
                  }
                } catch {
                }
              }
              try {
                const raw = await AsyncStorage.getItem(VISION_FILES_STORAGE_KEY);
                const existing = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {};
                const prevEntry = existing[VISION_MODEL.id] || {};
                existing[VISION_MODEL.id] = {
                  ...prevEntry,
                  filePath: snap.filePath,
                  filename: snap.filename || resolvedFile,
                  sizeBytes: written,
                  repo: VISION_MODEL.repo,
                  mmprojPath: mmprojPath || prevEntry.mmprojPath || '',
                  mmprojFilename: VISION_MODEL.defaultMmprojFile,
                };
                await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existing));
                await AsyncStorage.setItem(VISION_STORAGE_KEY, JSON.stringify([VISION_MODEL.id]));
              } catch {
              }
              if (mmprojPath) {
                setStage('done');
                setProgress(100);
                setSpeedMb('0.0 MB/s');
              } else {
                setTotalMb(VISION_MODEL.sizeMb + VISION_MODEL.mmprojSizeMb);
                setProgress(62);
                setStage('idle');
              }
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

      if (!RivoModelDownloader?.isDownloaded) return;
      try {
        const raw = await AsyncStorage.getItem(VISION_FILES_STORAGE_KEY);
        if (!active) return;
        const map = raw
          ? (JSON.parse(raw) as Record<
              string,
              { filename?: string; sizeBytes?: number }
            >)
          : {};
        const entry = map[VISION_MODEL.id];
        if (!entry?.filename) return;
        const check = await RivoModelDownloader.isDownloaded(
          entry.filename,
          entry.sizeBytes ?? 0,
        );
        if (!active) return;
        if (check.exists) {
          mainFilePathRef.current = check.filePath;
          mainSizeBytesRef.current = check.sizeBytes;
          setResolvedFile(entry.filename);
          const mmCheck = await RivoModelDownloader.isDownloaded(
            VISION_MODEL.defaultMmprojFile,
            0,
          );
          if (!active) return;
          if (mmCheck.exists && mmCheck.filePath) {
            try {
              const rawNext = await AsyncStorage.getItem(VISION_FILES_STORAGE_KEY);
              const existingNext = rawNext
                ? (JSON.parse(rawNext) as Record<string, Record<string, unknown>>)
                : {};
              existingNext[VISION_MODEL.id] = {
                ...(existingNext[VISION_MODEL.id] || {}),
                filePath: check.filePath,
                filename: entry.filename,
                sizeBytes: check.sizeBytes,
                repo: VISION_MODEL.repo,
                mmprojPath: mmCheck.filePath,
                mmprojFilename: VISION_MODEL.defaultMmprojFile,
              };
              await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existingNext));
            } catch {
            }
            setTotalMb(VISION_MODEL.sizeMb + VISION_MODEL.mmprojSizeMb);
            setStage('done');
            setProgress(100);
          } else {
            setTotalMb(VISION_MODEL.sizeMb + VISION_MODEL.mmprojSizeMb);
            setProgress(62);
            setStage('idle');
          }
        }
      } catch {
      }
    };

    syncInitialState();
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [resolvedFile]);

  useEffect(() => {
    if (!RivoModelDownloader) return;
    const emitter = new NativeEventEmitter(NativeModules.RivoModelDownloader);
    const sub = emitter.addListener(
      'RivoModelDownloadProgress',
      (event: NativeDownloadSnapshot) => {
        if (cancelledRef.current) return;
        const isMain = event.modelId === VISION_MODEL.id;
        const isMmproj = event.modelId === VISION_MODEL.mmprojId;
        if (!isMain && !isMmproj) return;
        const written = event.bytesWritten ?? 0;
        const total = event.totalBytes ?? 0;
        const speed = event.speedBps ?? 0;
        setTotalMb(VISION_MODEL.sizeMb + VISION_MODEL.mmprojSizeMb);

        if (event.status === 'downloading') {
          if (total > 0) {
            const ratio = Math.min(1, Math.max(0, written / total));
            const pct = isMain
              ? Math.min(62, Math.round(ratio * 62))
              : Math.min(99, 62 + Math.round(ratio * 37));
            setProgress(pct);
          }
          setStage('downloading');
          setSpeedMb(`${(speed / (1024 * 1024)).toFixed(1)} MB/s`);
          return;
        }

        if (event.status === 'paused') {
          if (total > 0) {
            const ratio = Math.min(1, Math.max(0, written / total));
            const pct = isMain
              ? Math.min(62, Math.round(ratio * 62))
              : Math.min(99, 62 + Math.round(ratio * 37));
            setProgress(pct);
          }
          setStage('paused');
          setSpeedMb('0.0 MB/s');
          return;
        }

        if (event.status === 'done' && isMain) {
          mainFilePathRef.current = event.filePath || '';
          mainSizeBytesRef.current = written;
          AsyncStorage.getItem(VISION_FILES_STORAGE_KEY)
            .then(async (raw) => {
              const existing = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {};
              existing[VISION_MODEL.id] = {
                ...(existing[VISION_MODEL.id] || {}),
                filePath: event.filePath || '',
                filename: event.filename || resolvedFile,
                sizeBytes: written,
                repo: VISION_MODEL.repo,
                mmprojFilename: VISION_MODEL.defaultMmprojFile,
              };
              await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existing));
              await AsyncStorage.setItem(VISION_STORAGE_KEY, JSON.stringify([VISION_MODEL.id]));
            })
            .catch(() => { });
          if (RivoModelDownloader?.startDownload && !mmprojDownloadingRef.current) {
            mmprojDownloadingRef.current = true;
            setProgress(62);
            setSpeedMb('0.0 MB/s');
            setStage('downloading');
            const mmprojUrl = `https://huggingface.co/${VISION_MODEL.repo}/resolve/main/${VISION_MODEL.defaultMmprojFile}`;
            RivoModelDownloader.startDownload(
              VISION_MODEL.mmprojId,
              mmprojUrl,
              VISION_MODEL.defaultMmprojFile,
              `${VISION_MODEL.name} Projector`,
              'vision',
            ).catch(() => {
              mmprojDownloadingRef.current = false;
              setStage('paused');
            });
            return;
          }
          setProgress(100);
          setSpeedMb('0.0 MB/s');
          setCancelConfirmOpen(false);
          setStage('done');
          return;
        }

        if (event.status === 'done' && isMmproj) {
          mmprojDownloadingRef.current = false;
          AsyncStorage.getItem(VISION_FILES_STORAGE_KEY)
            .then(async (raw) => {
              const existing = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {};
              const prevEntry = existing[VISION_MODEL.id] || {};
              existing[VISION_MODEL.id] = {
                ...prevEntry,
                filePath: mainFilePathRef.current || prevEntry.filePath || '',
                filename: prevEntry.filename || resolvedFile,
                sizeBytes: mainSizeBytesRef.current || prevEntry.sizeBytes || 0,
                repo: VISION_MODEL.repo,
                mmprojPath: event.filePath || '',
                mmprojFilename: event.filename || VISION_MODEL.defaultMmprojFile,
              };
              await AsyncStorage.setItem(VISION_FILES_STORAGE_KEY, JSON.stringify(existing));
              await AsyncStorage.setItem(VISION_STORAGE_KEY, JSON.stringify([VISION_MODEL.id]));
            })
            .catch(() => { });
          setProgress(100);
          setSpeedMb('0.0 MB/s');
          setCancelConfirmOpen(false);
          setStage('done');
          return;
        }

        if (event.status === 'cancelled') {
          mmprojDownloadingRef.current = false;
          AsyncStorage.removeItem(ACTIVE_VISION_DOWNLOAD_KEY).catch(() => { });
          resumeUrlRef.current = '';
          setStage('idle');
          setProgress(0);
          setSpeedMb('0.0 MB/s');
          barAnim.setValue(0);
          return;
        }

        if (event.status === 'error') {
          mmprojDownloadingRef.current = false;
          setSpeedMb('0.0 MB/s');
          setStatusError(
            toFriendlyNetworkError(event.errorMessage || 'Download failed. Tap Resume to continue.'),
          );
          setStage(written > 0 || resumeUrlRef.current ? 'paused' : 'idle');
        }
      },
    );
    return () => sub.remove();
  }, [resolvedFile, barAnim]);

  useEffect(() => {
    Animated.timing(barAnim, {
      toValue: progress / 100,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [progress, barAnim]);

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

    if (stage === 'paused' && resumeUrlRef.current) {
      if (!RivoModelDownloader?.startDownload) {
        setStatusError('Native downloader unavailable. Rebuild the app.');
        return;
      }
      await ensureNotificationPermission();
      setStage('downloading');
      setSpeedMb('0.0 MB/s');
      try {
        await AsyncStorage.setItem(ACTIVE_VISION_DOWNLOAD_KEY, '1');
        await RivoModelDownloader.startDownload(
          VISION_MODEL.id,
          resumeUrlRef.current,
          resolvedFile,
          VISION_MODEL.name,
          'vision',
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
    setSpeedMb('0.0 MB/s');

    if (mainFilePathRef.current && RivoModelDownloader?.startDownload) {
      try {
        await ensureNotificationPermission();
        mmprojDownloadingRef.current = true;
        setProgress(62);
        setTotalMb(VISION_MODEL.sizeMb + VISION_MODEL.mmprojSizeMb);
        setStage('downloading');
        await AsyncStorage.setItem(ACTIVE_VISION_DOWNLOAD_KEY, '1').catch(() => { });
        const mmprojUrl = `https://huggingface.co/${VISION_MODEL.repo}/resolve/main/${VISION_MODEL.defaultMmprojFile}`;
        await RivoModelDownloader.startDownload(
          VISION_MODEL.mmprojId,
          mmprojUrl,
          VISION_MODEL.defaultMmprojFile,
          `${VISION_MODEL.name} Projector`,
          'vision',
        );
      } catch (err: unknown) {
        mmprojDownloadingRef.current = false;
        setStatusError(
          toFriendlyNetworkError(err instanceof Error ? err.message : 'Unable to download vision projector.'),
        );
        setStage('idle');
      }
      return;
    }

    setProgress(0);
    barAnim.setValue(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const treeRes = await fetch(
        `https://huggingface.co/api/models/${VISION_MODEL.repo}/tree/main?recursive=true`,
        { signal: controller.signal },
      );
      if (!treeRes.ok) {
        throw new Error(`Hugging Face returned HTTP ${treeRes.status}`);
      }
      const files = (await treeRes.json()) as { path?: string; size?: number }[];
      const ggufs = files.filter(
        (f) => f.path?.toLowerCase().endsWith('.gguf') && !/mmproj/i.test(f.path),
      );
      const picked =
        ggufs.find((f) => /q8_0/i.test(f.path || '')) || ggufs[0];

      if (!picked?.path) {
        throw new Error(`No .gguf file found in ${VISION_MODEL.repo}`);
      }
      if (controller.signal.aborted || cancelledRef.current) return;

      const fileLabel = picked.path.split('/').pop() || VISION_MODEL.defaultFile;
      const computedMb =
        picked.size && picked.size > 0
          ? Math.max(1, picked.size / (1024 * 1024))
          : VISION_MODEL.sizeMb;
      const encodedPath = picked.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const downloadUrl = `https://huggingface.co/${VISION_MODEL.repo}/resolve/main/${encodedPath}`;

      if (!RivoModelDownloader?.startDownload) {
        throw new Error('Native downloader unavailable. Rebuild the app.');
      }

      resumeUrlRef.current = downloadUrl;
      setResolvedFile(fileLabel);
      setTotalMb(computedMb);
      setStage('downloading');

      await AsyncStorage.setItem(ACTIVE_VISION_DOWNLOAD_KEY, '1').catch(() => { });
      await ensureNotificationPermission();

      await RivoModelDownloader.startDownload(
        VISION_MODEL.id,
        downloadUrl,
        fileLabel,
        VISION_MODEL.name,
        'vision',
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
    RivoModelDownloader?.pauseDownload?.(VISION_MODEL.id).catch(() => { });
    setSpeedMb('0.0 MB/s');
    setStage('paused');
  };

  const handleConfirmCancel = () => {
    setCancelConfirmOpen(false);
    cancelledRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    RivoModelDownloader?.cancelDownload?.(VISION_MODEL.id).catch(() => { });
    resumeUrlRef.current = '';
    AsyncStorage.removeItem(ACTIVE_VISION_DOWNLOAD_KEY).catch(() => { });
    setStage('idle');
    setProgress(0);
    setSpeedMb('0.0 MB/s');
    barAnim.setValue(0);
  };

  const handleConfirmUninstall = async () => {
    setUninstallConfirmOpen(false);
    try {
      await RivoModelDownloader?.deleteModel?.(resolvedFile);
      await AsyncStorage.removeItem(VISION_FILES_STORAGE_KEY);
      await AsyncStorage.removeItem(VISION_STORAGE_KEY);
      await AsyncStorage.removeItem(ACTIVE_VISION_DOWNLOAD_KEY);
    } catch {
    }
    resumeUrlRef.current = '';
    setStage('idle');
    setProgress(0);
    setSpeedMb('0.0 MB/s');
    barAnim.setValue(0);
  };

  const translateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [24, 0],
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
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.container,
        {
          width,
          height,
          paddingTop: insets.top + 72,
          paddingBottom: Math.max(24, insets.bottom + 20),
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
              accessibilityLabel="Downloading vision model animation"
              style={styles.gifImage}
              resizeMode="contain"
            />
            <Text style={[styles.title, isDark && styles.titleDark]}>
              {stage === 'done'
                ? 'Vision Model Ready'
                : stage === 'downloading'
                  ? 'Downloading Vision Model'
                  : stage === 'paused'
                    ? 'Download Paused'
                    : stage === 'resolving'
                      ? 'Connecting to Hugging Face'
                      : 'Download Vision Model'}
            </Text>
            <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
              {VISION_MODEL.name} · Fast on all devices
            </Text>
          </View>

          <View style={[styles.progressCard, isDark && styles.progressCardDark]}>
            <View style={styles.progressHeader}>
              <View style={styles.modelPill}>
                <Image
                  source={VISION_MODEL.logo}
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
                          : (isDark ? '#10B981' : '#059669'),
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
                      : VISION_MODEL.quant}
              </Text>
            </View>
          </View>

          <AppleCard>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Compatibility
              </Text>
              <Text style={[styles.infoValue, { color: '#16A34A' }]}>
                All Android Devices
              </Text>
            </View>
            <View style={[styles.divider, isDark && styles.dividerDark]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Source
              </Text>
              <Text numberOfLines={1} style={[styles.infoValue, isDark && styles.titleDark]}>
                {VISION_MODEL.repo}
              </Text>
            </View>
            <View style={[styles.divider, isDark && styles.dividerDark]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                Quantization
              </Text>
              <Text style={[styles.infoValue, isDark && styles.titleDark]}>
                {VISION_MODEL.quant} · GGUF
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
                            ? (isDark ? '#34D399' : '#059669')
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
                      color={isDark ? '#34D399' : '#059669'}
                      label="Downloading vision model"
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
                        onPress={() => setCancelConfirmOpen(true)}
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
                    onPress={() => setCancelConfirmOpen(true)}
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
              source={VISION_MODEL.logo}
              accessibilityElementsHidden
              style={styles.confirmLogo}
              resizeMode="contain"
            />
            <View style={styles.confirmHeaderText}>
              <Text style={[styles.confirmTitle, isDark && styles.titleDark]}>
                Cancel Download?
              </Text>
              <Text numberOfLines={1} style={[styles.confirmSub, isDark && styles.mutedDark]}>
                {VISION_MODEL.name} · {progress}% completed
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
              source={VISION_MODEL.logo}
              accessibilityElementsHidden
              style={styles.confirmLogo}
              resizeMode="contain"
            />
            <View style={styles.confirmHeaderText}>
              <Text style={[styles.confirmTitle, isDark && styles.titleDark]}>
                Uninstall Model?
              </Text>
              <Text numberOfLines={1} style={[styles.confirmSub, isDark && styles.mutedDark]}>
                {VISION_MODEL.name} · {formatMb(totalMb)}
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
              onPress={handleConfirmUninstall}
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
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 20,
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
    paddingTop: 8,
    paddingBottom: 18,
  },
  gifImage: {
    width: 112,
    height: 112,
    marginBottom: 10,
  },
  title: {
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#000000',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#6E6E73',
    marginTop: 4,
    textAlign: 'center',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  mutedDark: {
    color: '#94A3B8',
  },
  progressCard: {
    backgroundColor: '#F2F2F7',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  progressCardDark: {
    backgroundColor: '#19282D',
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  modelLogo: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000000',
    flex: 1,
  },
  percentText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#059669',
  },
  percentTextDark: {
    color: '#34D399',
  },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
    marginBottom: 10,
  },
  trackDark: {
    backgroundColor: '#24363D',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    gap: 12,
  },
  infoLabel: {
    fontSize: 14,
    color: '#6E6E73',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000000',
    textAlign: 'right',
    flexShrink: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
  },
  dividerDark: {
    backgroundColor: '#223338',
  },
  errorText: {
    marginTop: 10,
    fontSize: 13,
    color: '#DC2626',
    textAlign: 'center',
  },
  footer: {
    paddingTop: 10,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 999,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnDark: {
    backgroundColor: '#10B981',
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
