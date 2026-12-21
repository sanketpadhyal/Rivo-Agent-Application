import { VISION_MODELS } from '../setup-pages/vision-models';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import BottomSheet from '../components/bottom-sheet';
import { CHAT_MODELS } from '../setup-pages/chatmodelpage/chatmodel-download';

export type ModelSuiteType = 'chat' | 'vision' | 'imagegen';

interface InstalledEntry {
  id: string;
  suite: ModelSuiteType;
  name: string;
  company: string;
  params?: string;
  sizeLabel: string;
  sizeBytes: number;
  logo: ImageSourcePropType;
  active: boolean;
  selectable: boolean;
}

export interface ModelsSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenDownloader: (suite: ModelSuiteType) => void;
}

const CHAT_STORAGE_KEY = 'rivo_downloaded_chat_models_v2';
const CHAT_ACTIVE_KEY = 'rivo_selected_chat_model';
const CHAT_FILES_KEY = '@rivo_downloaded_model_files';
const CHAT_CUSTOM_KEY = '@rivo_imported_chat_models_v1';


const VISION_STORAGE_KEY = 'rivo_downloaded_vision_models_v1';
const VISION_FILES_KEY = '@rivo_downloaded_vision_model_files';

const IMAGEGEN_STORAGE_KEY = 'rivo_downloaded_imagegen_models_v1';
const IMAGEGEN_FILES_KEY = '@rivo_downloaded_imagegen_model_files';

const HF_LOGO = require('../assets/hugging-face.png');

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Local';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

function parseSizeToBytes(label?: string): number {
  if (!label) return 0;
  const match = label.match(/([\d.]+)\s*(GB|MB)/i);
  if (!match) return 0;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value)) return 0;
  return match[2].toUpperCase() === 'GB'
    ? Math.round(value * 1024 * 1024 * 1024)
    : Math.round(value * 1024 * 1024);
}

function parseJsonArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseJsonRecord(raw: string | null): Record<string, { sizeBytes?: number; fileName?: string; mmprojPath?: string }> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function parseCustomList(raw: string | null): Array<{ id: string; name?: string; company?: string; params?: string; sizeLabel?: string }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const SUITE_LABEL: Record<ModelSuiteType, string> = {
  chat: 'Chat',
  vision: 'Vision',
  imagegen: 'Image Gen',
};

const ALL_DOWNLOAD_OPTIONS: {
  suite: ModelSuiteType;
  title: string;
  subtitle: string;
  icon?: ImageSourcePropType;
}[] = [
  {
    suite: 'chat',
    title: 'Chat Models',
    subtitle: 'LLMs & reasoning',
    icon: require('../assets/setup-icons/chat-model.png'),
  },
  {
    suite: 'vision',
    title: 'Vision Model',
    subtitle: 'Read photos & PDFs offline',
    icon: require('../assets/setup-icons/image-recognition.png'),
  },
  {
    suite: 'imagegen',
    title: 'Image Generation',
    subtitle: 'Generate images offline',
  },
];

function ModelSkeletonList({ isDark, cardBg }: { isDark: boolean; cardBg: string }) {
  const pulse = useRef(new Animated.Value(0.45)).current;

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
          toValue: 0.45,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const boneBg = isDark ? '#2C2E33' : '#E5E7EB';

  return (
    <Animated.View style={[styles.listCard, { backgroundColor: cardBg, opacity: pulse }]}>
      {[0, 1, 2].map((row) => (
        <View key={row}>
          <View style={styles.modelRow}>
            <View style={[styles.logoTile, { backgroundColor: boneBg }]} />
            <View style={styles.modelInfo}>
              <View style={[styles.skeletonLineLg, { backgroundColor: boneBg }]} />
              <View style={[styles.skeletonLineSm, { backgroundColor: boneBg }]} />
            </View>
            <View style={[styles.skeletonPill, { backgroundColor: boneBg }]} />
          </View>
          {row < 2 ? (
            <View
              style={[
                styles.divider,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(15,23,42,0.06)',
                },
              ]}
            />
          ) : null}
        </View>
      ))}
    </Animated.View>
  );
}

export default function ModelsSheet({
  visible,
  onClose,
  onOpenDownloader,
}: ModelsSheetProps) {
  const isDark = useColorScheme() === 'dark';
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<InstalledEntry[]>([]);
  const hasLoadedOnceRef = useRef(false);

  const loadInstalledModels = useCallback(async (showSpinner = false) => {
    if (showSpinner && !hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const [
        chatIdsRaw,
        chatActive,
        chatFilesRaw,
        chatCustomRaw,
        visionIdsRaw,
        visionFilesRaw,
        imagegenIdsRaw,
        imagegenFilesRaw,
      ] = await Promise.all([
        AsyncStorage.getItem(CHAT_STORAGE_KEY),
        AsyncStorage.getItem(CHAT_ACTIVE_KEY),
        AsyncStorage.getItem(CHAT_FILES_KEY),
        AsyncStorage.getItem(CHAT_CUSTOM_KEY),
        AsyncStorage.getItem(VISION_STORAGE_KEY),
        AsyncStorage.getItem(VISION_FILES_KEY),
        AsyncStorage.getItem(IMAGEGEN_STORAGE_KEY),
        AsyncStorage.getItem(IMAGEGEN_FILES_KEY),
      ]);

      const next: InstalledEntry[] = [];

      const chatIds = parseJsonArray(chatIdsRaw);
      const chatFiles = parseJsonRecord(chatFilesRaw);
      const chatCustoms = parseCustomList(chatCustomRaw);
      const activeChatId = chatActive || chatIds[0] || null;

      chatIds.forEach((id) => {
        const known = CHAT_MODELS.find((m) => m.id === id);
        const custom = chatCustoms.find((m) => m.id === id);
        const file = chatFiles[id];
        const sizeLabel = known?.size || custom?.sizeLabel || formatBytes(file?.sizeBytes ?? 0);
        const sizeBytes = file?.sizeBytes ?? parseSizeToBytes(sizeLabel);
        next.push({
          id,
          suite: 'chat',
          name: known?.name || custom?.name || id,
          company: known?.company || custom?.company || 'Hugging Face',
          params: known?.params || custom?.params,
          sizeLabel,
          sizeBytes,
          logo: known?.logo || HF_LOGO,
          active: activeChatId === id,
          selectable: true,
        });
      });

      const downloader = NativeModules.RivoModelDownloader as
        | {
            isDownloaded?: (
              filename: string,
              expectedBytes: number,
            ) => Promise<{ exists?: boolean; sizeBytes?: number }>;
          }
        | undefined;

      const visionFiles = parseJsonRecord(visionFilesRaw);
      const installedVisionChecks = await Promise.all(
        VISION_MODELS.map(async (model) => {
          const entry = visionFiles[model.id] as
            | { sizeBytes?: number; fileName?: string; mmprojPath?: string; mmprojFilename?: string }
            | undefined;
          const mainName = entry?.fileName || model.defaultFile;
          const mmprojName = entry?.mmprojFilename || model.defaultMmprojFile;
          if (!downloader?.isDownloaded) {
            return null;
          }
          try {
            const [mainDisk, mmprojDisk] = await Promise.all([
              downloader.isDownloaded(mainName, 0),
              downloader.isDownloaded(mmprojName, 0),
            ]);
            if (mainDisk?.exists && mmprojDisk?.exists) {
              const sizeBytes =
                (mainDisk.sizeBytes || 0) + (mmprojDisk.sizeBytes || 0) ||
                Math.round((model.sizeMb + model.mmprojSizeMb) * 1024 * 1024);
              return { model, sizeBytes };
            }
          } catch {
            return null;
          }
          return null;
        }),
      );
      installedVisionChecks
        .filter((item): item is { model: (typeof VISION_MODELS)[number]; sizeBytes: number } => item !== null)
        .forEach(({ model, sizeBytes }, index) => {
          next.push({
            id: model.id,
            suite: 'vision',
            name: model.name,
            company: model.ownedBy,
            params: model.params,
            sizeLabel: formatBytes(sizeBytes),
            sizeBytes,
            logo: model.id === VISION_MODELS[0].id ? require('../assets/model-logos/qwen.png') : HF_LOGO,
            active: index === 0,
            selectable: false,
          });
        });

      const imagegenIds = parseJsonArray(imagegenIdsRaw);
      const imagegenFiles = parseJsonRecord(imagegenFilesRaw);
      const rv6Entry = imagegenFiles['realistic-vision-v6-q8-imagegen'];
      const sd15Entry = imagegenFiles['sd-1.5-q4-imagegen'];
      let rv6OnDisk: { exists?: boolean; sizeBytes?: number } | null = null;
      let sd15OnDisk: { exists?: boolean; sizeBytes?: number } | null = null;
      if (downloader?.isDownloaded) {
        try {
          rv6OnDisk = await downloader.isDownloaded(
            rv6Entry?.fileName || 'realisticVisionV60B1_v51HyperVAE-Q8_0.gguf',
            0,
          );
        } catch {
          rv6OnDisk = null;
        }
        if (!rv6OnDisk?.exists && (imagegenIds.includes('sd-1.5-q4-imagegen') || sd15Entry?.fileName)) {
          try {
            sd15OnDisk = await downloader.isDownloaded(
              sd15Entry?.fileName || 'sd-v1-5-q4_0.gguf',
              0,
            );
          } catch {
            sd15OnDisk = null;
          }
        }
      }
      if (rv6OnDisk?.exists) {
        const sizeBytes = rv6OnDisk.sizeBytes || rv6Entry?.sizeBytes || 1765950304;
        next.push({
          id: 'realistic-vision-v6-q8-imagegen',
          suite: 'imagegen',
          name: 'Realistic Vision V6 Q8',
          company: 'SG161222',
          params: 'Q8_0',
          sizeLabel: formatBytes(sizeBytes),
          sizeBytes,
          logo: HF_LOGO,
          active: true,
          selectable: false,
        });
      } else if (sd15OnDisk?.exists) {
        const sizeBytes = sd15OnDisk.sizeBytes || sd15Entry?.sizeBytes || 1494 * 1024 * 1024;
        next.push({
          id: 'sd-1.5-q4-imagegen',
          suite: 'imagegen',
          name: 'Stable Diffusion 1.5 Q4',
          company: 'Stability AI',
          params: 'Q4_0',
          sizeLabel: formatBytes(sizeBytes),
          sizeBytes,
          logo: HF_LOGO,
          active: true,
          selectable: false,
        });
      }

      hasLoadedOnceRef.current = true;
      setEntries(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadInstalledModels(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [loadInstalledModels]);

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => {
      loadInstalledModels(!hasLoadedOnceRef.current);
    }, 260);
    return () => clearTimeout(timer);
  }, [visible, loadInstalledModels]);

  const handleSelectModel = async (entry: InstalledEntry) => {
    if (!entry.selectable) return;
    if (entry.suite === 'chat') {
      await AsyncStorage.setItem(CHAT_ACTIVE_KEY, entry.id).catch(() => {});
    }
    setEntries((prev) =>
      prev.map((item) =>
        item.suite === entry.suite
          ? { ...item, active: item.id === entry.id }
          : item,
      ),
    );
  };

  const hasVisionInstalled = entries.some((item) => item.suite === 'vision');
  const hasImageGenInstalled = entries.some((item) => item.suite === 'imagegen');
  const downloadOptions = ALL_DOWNLOAD_OPTIONS.filter((opt) => {
    if (opt.suite === 'vision') return !hasVisionInstalled;
    if (opt.suite === 'imagegen') return !hasImageGenInstalled;
    return true;
  });

  const totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0);
  const textPrimary = isDark ? '#FFFFFF' : '#000000';
  const mutedColor = isDark ? '#8E9299' : '#6E6E73';
  const cardBg = isDark ? '#1E2024' : '#F4F5F7';
  const tileBg = isDark ? '#141518' : '#FFFFFF';
  const dividerColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      header={
        <Text style={[styles.sheetTitle, { color: textPrimary }]}>Models</Text>
      }
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionLabel, { color: mutedColor }]}>
            ON DEVICE
          </Text>
          {entries.length > 0 && !loading ? (
            <Text style={[styles.sectionMeta, { color: mutedColor }]}>
              {entries.length} installed · {formatBytes(totalBytes)}
            </Text>
          ) : null}
        </View>

        {loading && entries.length === 0 ? (
          <ModelSkeletonList isDark={isDark} cardBg={cardBg} />
        ) : entries.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: cardBg }]}>
            <Text style={[styles.emptyTitle, { color: textPrimary }]}>
              No models installed yet
            </Text>
            <Text style={[styles.emptySubtitle, { color: mutedColor }]}>
              Download a model below to run Rivo offline on your device.
            </Text>
          </View>
        ) : (
          <View style={[styles.listCard, { backgroundColor: cardBg }]}>
            {entries.map((item, idx) => (
              <View key={`${item.suite}-${item.id}`}>
                <Pressable
                  onPress={() => handleSelectModel(item)}
                  disabled={!item.selectable}
                  android_ripple={
                    item.selectable
                      ? {
                          color: isDark
                            ? 'rgba(255,255,255,0.07)'
                            : 'rgba(15,23,42,0.05)',
                        }
                      : undefined
                  }
                  style={styles.modelRow}
                >
                  <View style={[styles.logoTile, { backgroundColor: tileBg }]}>
                    <Image
                      source={item.logo}
                      accessibilityLabel={item.company}
                      style={styles.logo}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.modelInfo}>
                    <Text
                      numberOfLines={1}
                      style={[styles.modelName, { color: textPrimary }]}
                    >
                      {item.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.modelMeta, { color: mutedColor }]}
                    >
                      {[SUITE_LABEL[item.suite], item.params, item.sizeLabel]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </Pressable>

                {idx < entries.length - 1 ? (
                  <View style={[styles.divider, { backgroundColor: dividerColor }]} />
                ) : null}
              </View>
            ))}
          </View>
        )}

        <View style={styles.downloadSection}>
          <Text style={[styles.sectionLabel, { color: mutedColor }]}>
            DOWNLOAD NEW MODEL
          </Text>
          <View style={[styles.listCard, { backgroundColor: cardBg }]}>
            {downloadOptions.map((opt, idx) => (
              <View key={opt.suite}>
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenDownloader(opt.suite);
                  }}
                  android_ripple={{
                    color: isDark
                      ? 'rgba(255,255,255,0.07)'
                      : 'rgba(15,23,42,0.05)',
                  }}
                  style={styles.downloadRow}
                >
                  {opt.icon ? (
                    <Image
                      source={opt.icon}
                      accessibilityElementsHidden
                      style={styles.downloadIconImage}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={styles.downloadIconImage}>
                      <Svg width={36} height={36} viewBox="0 0 72 72" accessible={false}>
                        <Defs>
                          <LinearGradient id="sheetImgGenGrad" x1="0" y1="0" x2="1" y2="1">
                            <Stop offset="0%" stopColor="#6366F1" />
                            <Stop offset="50%" stopColor="#8B5CF6" />
                            <Stop offset="100%" stopColor="#EC4899" />
                          </LinearGradient>
                        </Defs>
                        <Rect x={0} y={0} width={72} height={72} rx={18} fill="url(#sheetImgGenGrad)" />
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
                    </View>
                  )}
                  <View style={styles.modelInfo}>
                    <Text style={[styles.modelName, { color: textPrimary }]}>
                      {opt.title}
                    </Text>
                    <Text style={[styles.modelMeta, { color: mutedColor }]}>
                      {opt.subtitle}
                    </Text>
                  </View>
                  <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                    <Path
                      d="M9 6l6 6-6 6"
                      fill="none"
                      stroke={mutedColor}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </Pressable>
                {idx < downloadOptions.length - 1 ? (
                  <View style={[styles.divider, { backgroundColor: dividerColor }]} />
                ) : null}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetTitle: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  scroll: {
    maxHeight: 480,
  },
  scrollContent: {
    paddingTop: 4,
    paddingBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  sectionMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyCard: {
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  listCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  logoTile: {
    width: 38,
    height: 38,
    borderRadius: 10,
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
  modelName: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  modelMeta: {
    fontSize: 12.5,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
  downloadSection: {
    marginTop: 18,
    gap: 8,
  },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  downloadIconImage: {
    width: 36,
    height: 36,
    borderRadius: 9,
  },
  downloadIconFallback: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonLineLg: {
    width: '58%',
    height: 14,
    borderRadius: 7,
  },
  skeletonLineSm: {
    width: '40%',
    height: 11,
    borderRadius: 6,
    marginTop: 7,
  },
  skeletonPill: {
    width: 48,
    height: 18,
    borderRadius: 9,
  },
});
