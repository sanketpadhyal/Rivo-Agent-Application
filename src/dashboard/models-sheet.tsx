import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import BottomSheet from '../components/bottom-sheet';
import { CHAT_MODELS } from '../setup-pages/chatmodelpage/chatmodel-download';
import { VOICE_MODELS } from '../setup-pages/voicemodelpage/voicemodel-download';

export type ModelSuiteType = 'chat' | 'vision' | 'voice' | 'imagegen';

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

const VOICE_STORAGE_KEY = 'rivo_downloaded_voice_models_v1';
const VOICE_ACTIVE_KEY = 'rivo_selected_voice_model';
const VOICE_FILES_KEY = '@rivo_downloaded_voice_model_files';
const VOICE_CUSTOM_KEY = '@rivo_imported_voice_models_v1';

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

function parseJsonRecord(raw: string | null): Record<string, { sizeBytes?: number; fileName?: string }> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function parseCustomList(raw: string | null): Array<{ id: string; name?: string; company?: string; params?: string; sizeLabel?: string; sizeMb?: number }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const SUITE_META: Record<ModelSuiteType, { label: string; accent: string }> = {
  chat: { label: 'Chat', accent: '#7C3AED' },
  vision: { label: 'Vision', accent: '#059669' },
  voice: { label: 'Voice', accent: '#F43F5E' },
  imagegen: { label: 'Image Gen', accent: '#6366F1' },
};

const DOWNLOAD_OPTIONS: {
  suite: ModelSuiteType;
  title: string;
  subtitle: string;
  icon: ImageSourcePropType;
}[] = [
  {
    suite: 'chat',
    title: 'Chat',
    subtitle: 'LLMs & reasoning',
    icon: require('../assets/setup-icons/chat-model.png'),
  },
  {
    suite: 'voice',
    title: 'Voice',
    subtitle: 'Talk-back TTS',
    icon: require('../assets/setup-icons/voice-model.png'),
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

  const boneBg = isDark ? '#27353A' : '#E5E7EB';

  return (
    <Animated.View style={[styles.groupCard, { backgroundColor: cardBg, opacity: pulse }]}>
      {[0, 1].map((row) => (
        <View key={row}>
          <View style={styles.modelRow}>
            <View style={[styles.logoTile, { backgroundColor: boneBg }]} />
            <View style={styles.modelInfo}>
              <View style={[styles.skeletonLineLg, { backgroundColor: boneBg }]} />
              <View style={[styles.skeletonLineSm, { backgroundColor: boneBg }]} />
            </View>
            <View style={[styles.skeletonPill, { backgroundColor: boneBg }]} />
          </View>
          {row === 0 ? (
            <View
              style={[
                styles.divider,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.07)'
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
        voiceIdsRaw,
        voiceActive,
        voiceFilesRaw,
        voiceCustomRaw,
        visionIdsRaw,
        visionFilesRaw,
        imagegenIdsRaw,
        imagegenFilesRaw,
      ] = await Promise.all([
        AsyncStorage.getItem(CHAT_STORAGE_KEY),
        AsyncStorage.getItem(CHAT_ACTIVE_KEY),
        AsyncStorage.getItem(CHAT_FILES_KEY),
        AsyncStorage.getItem(CHAT_CUSTOM_KEY),
        AsyncStorage.getItem(VOICE_STORAGE_KEY),
        AsyncStorage.getItem(VOICE_ACTIVE_KEY),
        AsyncStorage.getItem(VOICE_FILES_KEY),
        AsyncStorage.getItem(VOICE_CUSTOM_KEY),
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

      const visionIds = parseJsonArray(visionIdsRaw);
      const visionFiles = parseJsonRecord(visionFilesRaw);
      if (visionIds.length > 0 || visionFiles['smolvlm-256m-vision']) {
        const file = visionFiles['smolvlm-256m-vision'];
        const sizeBytes = file?.sizeBytes ?? 167 * 1024 * 1024;
        next.push({
          id: 'smolvlm-256m-vision',
          suite: 'vision',
          name: 'SmolVLM 256M Vision',
          company: 'Hugging Face',
          params: '256M · Q8_0',
          sizeLabel: formatBytes(sizeBytes),
          sizeBytes,
          logo: HF_LOGO,
          active: true,
          selectable: false,
        });
      }

      const voiceIds = parseJsonArray(voiceIdsRaw);
      const voiceFiles = parseJsonRecord(voiceFilesRaw);
      const voiceCustoms = parseCustomList(voiceCustomRaw);
      const activeVoiceId = voiceActive || voiceIds[0] || null;

      voiceIds.forEach((id) => {
        const known = VOICE_MODELS.find((m) => m.id === id);
        const custom = voiceCustoms.find((m) => m.id === id);
        const file = voiceFiles[id];
        const sizeLabel = known?.size || custom?.sizeLabel || formatBytes(file?.sizeBytes ?? 0);
        const sizeBytes = file?.sizeBytes ?? parseSizeToBytes(sizeLabel);
        next.push({
          id,
          suite: 'voice',
          name: known?.name || custom?.name || id,
          company: known?.company || custom?.company || 'Hugging Face',
          params: known?.params || custom?.params,
          sizeLabel,
          sizeBytes,
          logo: known?.logo || HF_LOGO,
          active: activeVoiceId === id,
          selectable: true,
        });
      });

      const imagegenIds = parseJsonArray(imagegenIdsRaw);
      const imagegenFiles = parseJsonRecord(imagegenFilesRaw);
      if (imagegenIds.length > 0 || imagegenFiles['sd-1.5-q4-imagegen']) {
        const file = imagegenFiles['sd-1.5-q4-imagegen'];
        const sizeBytes = file?.sizeBytes ?? 1494 * 1024 * 1024;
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
    } else if (entry.suite === 'voice') {
      await AsyncStorage.setItem(VOICE_ACTIVE_KEY, entry.id).catch(() => {});
    }
    setEntries((prev) =>
      prev.map((item) =>
        item.suite === entry.suite
          ? { ...item, active: item.id === entry.id }
          : item,
      ),
    );
  };

  const totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0);
  const textPrimary = isDark ? '#FFFFFF' : '#000000';
  const mutedColor = isDark ? '#8E9299' : '#6E6E73';
  const cardBg = isDark ? '#1B2528' : '#F4F5F7';
  const tileBg = isDark ? '#131C1F' : '#FFFFFF';

  const grouped: { suite: ModelSuiteType; items: InstalledEntry[] }[] = (
    ['chat', 'vision', 'voice', 'imagegen'] as ModelSuiteType[]
  )
    .map((suite) => ({
      suite,
      items: entries.filter((item) => item.suite === suite),
    }))
    .filter((group) => group.items.length > 0);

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
        {entries.length > 0 && !loading ? (
          <View style={styles.summaryRow}>
            <View
              style={[
                styles.summaryPill,
                { backgroundColor: isDark ? '#1B2528' : '#F2F2F7' },
              ]}
            >
              <Text style={[styles.summaryText, { color: mutedColor }]}>
                {entries.length} installed · {formatBytes(totalBytes)} on device
              </Text>
            </View>
          </View>
        ) : null}
        {loading && entries.length === 0 ? (
          <ModelSkeletonList isDark={isDark} cardBg={cardBg} />
        ) : entries.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: cardBg }]}>
            <Text style={[styles.emptyTitle, { color: textPrimary }]}>
              No models downloaded yet
            </Text>
            <Text style={[styles.emptySubtitle, { color: mutedColor }]}>
              Download an on-device model below to run private AI offline.
            </Text>
          </View>
        ) : (
          <View style={styles.groupsWrap}>
            {grouped.map((group) => {
              const meta = SUITE_META[group.suite];
              return (
                <View key={group.suite} style={styles.groupBlock}>
                  <View style={styles.groupHeader}>
                    <View style={[styles.groupDot, { backgroundColor: meta.accent }]} />
                    <Text style={[styles.groupLabel, { color: mutedColor }]}>
                      {meta.label}
                    </Text>
                  </View>

                  <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
                    {group.items.map((item, idx) => (
                      <View key={`${item.suite}-${item.id}`}>
                        <Pressable
                          onPress={() => handleSelectModel(item)}
                          disabled={!item.selectable}
                          android_ripple={
                            item.selectable
                              ? {
                                  color: isDark
                                    ? 'rgba(255,255,255,0.08)'
                                    : 'rgba(15,23,42,0.06)',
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
                              {[item.company, item.params, item.sizeLabel]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.statusPill,
                              item.active
                                ? {
                                    backgroundColor: isDark
                                      ? 'rgba(16, 185, 129, 0.18)'
                                      : 'rgba(5, 150, 105, 0.12)',
                                  }
                                : {
                                    backgroundColor: isDark
                                      ? 'rgba(255, 255, 255, 0.08)'
                                      : 'rgba(15, 23, 42, 0.06)',
                                  },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusText,
                                {
                                  color: item.active
                                    ? isDark
                                      ? '#34D399'
                                      : '#059669'
                                    : mutedColor,
                                },
                              ]}
                            >
                              {item.selectable
                                ? item.active
                                  ? 'Active'
                                  : 'Use'
                                : 'Ready'}
                            </Text>
                          </View>
                        </Pressable>

                        {idx < group.items.length - 1 ? (
                          <View
                            style={[
                              styles.divider,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(255,255,255,0.07)'
                                  : 'rgba(15,23,42,0.06)',
                              },
                            ]}
                          />
                        ) : null}
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.downloadSection}>
          <Text style={[styles.downloadTitle, { color: textPrimary }]}>
            Download New Model
          </Text>
          <View style={styles.downloadGrid}>
            {DOWNLOAD_OPTIONS.map((opt) => (
              <Pressable
                key={opt.suite}
                onPress={() => {
                  onClose();
                  onOpenDownloader(opt.suite);
                }}
                android_ripple={{
                  color: isDark
                    ? 'rgba(255,255,255,0.08)'
                    : 'rgba(15,23,42,0.06)',
                }}
                style={[styles.downloadCard, { backgroundColor: cardBg }]}
              >
                <Image
                  source={opt.icon}
                  accessibilityElementsHidden
                  style={styles.downloadIconImage}
                  resizeMode="contain"
                />
                <View style={styles.downloadTextWrap}>
                  <Text style={[styles.downloadCardTitle, { color: textPrimary }]}>
                    {opt.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.downloadCardSub, { color: mutedColor }]}
                  >
                    {opt.subtitle}
                  </Text>
                </View>
              </Pressable>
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
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '500',
  },
  scroll: {
    maxHeight: 460,
  },
  scrollContent: {
    paddingBottom: 12,
    gap: 18,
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
    width: 52,
    height: 24,
    borderRadius: 999,
  },
  emptyCard: {
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  groupsWrap: {
    gap: 14,
  },
  groupBlock: {
    gap: 6,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  groupDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  groupLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  groupCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 13,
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
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 63,
  },
  downloadSection: {
    gap: 10,
  },
  downloadTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  downloadGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  downloadCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  downloadIconImage: {
    width: 34,
    height: 34,
    borderRadius: 9,
  },
  downloadTextWrap: {
    flex: 1,
  },
  downloadCardTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  downloadCardSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
});
