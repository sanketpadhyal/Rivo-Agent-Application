import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';

const STORAGE_KEY = 'rivo_downloaded_chat_models';
const ACTIVE_MODEL_KEY = 'rivo_selected_chat_model';
const CUSTOM_MODELS_KEY = 'rivo_custom_chat_models';
const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;

export interface ChatModelItem {
  id: string;
  name: string;
  company: string;
  providerKey: ProviderFilter;
  params: string;
  quant: string;
  size: string;
  summary: string;
  recommended?: boolean;
  logo: ReturnType<typeof require>;
}

type ProviderFilter = 'all' | 'google' | 'meta' | 'mistral' | 'qwen' | 'huggingface';

const ALL_STACK_LOGOS = [
  require('../../assets/model-logos/mistral.png'),
  require('../../assets/model-logos/meta.png'),
  require('../../assets/Google_Favicon_2025.svg.webp'),
] as const;

const PROVIDER_FILTERS: {
  key: ProviderFilter;
  label: string;
  logo?: ReturnType<typeof require>;
}[] = [
  {
    key: 'all',
    label: 'All',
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
    summary: 'Fast everyday reasoning & multimodal-ready chat',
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
    summary: 'Higher accuracy for complex writing & coding',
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
    summary: 'Balanced daily assistant for summaries & Q&A',
    recommended: true,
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
    summary: 'Deep reasoning for 8 GB+ RAM devices',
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
    summary: 'Compact coding, math & multilingual chat',
    recommended: true,
    logo: require('../../assets/model-logos/qwen.png'),
  },
  {
    id: 'qwen-3.5-4b',
    name: 'Qwen 3.5 4B',
    company: 'Alibaba Qwen',
    providerKey: 'qwen',
    params: '4B',
    quant: 'Q4_K_M',
    size: '2.6 GB',
    summary: 'Strong reasoning & long-context accuracy',
    logo: require('../../assets/model-logos/qwen.png'),
  },
  {
    id: 'smollm2-360m',
    name: 'SmolLM2 360M',
    company: 'Hugging Face',
    providerKey: 'huggingface',
    params: '360M',
    quant: 'Q8_0',
    size: '390 MB',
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
    summary: 'Compact open-source assistant tuned for mobile',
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

function PhoneIcon({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 36 48" accessible={false}>
      <Rect x={4} y={2} width={28} height={44} rx={5.5} fill="#232B30" />
      <Rect x={14} y={5} width={8} height={1.8} rx={0.9} fill="#8E969B" />
      <Rect x={6.5} y={9} width={23} height={29} fill="#FFFFFF" />
      <Circle
        cx={18}
        cy={42}
        r={2.4}
        fill="none"
        stroke="#8E969B"
        strokeWidth={1.6}
      />
    </Svg>
  );
}

interface ChatModelDownloadProps {
  visible: boolean;
  onInstalledChange?: (hasInstalled: boolean) => void;
}

export default function ChatModelDownload({
  visible,
  onInstalledChange,
}: ChatModelDownloadProps) {
  const isDark = useColorScheme() === 'dark';
  const { width, height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [provider, setProvider] = useState<ProviderFilter>('all');
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [customModels, setCustomModels] = useState<ChatModelItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isFiltering, setIsFiltering] = useState(false);
  const [isEntering, setIsEntering] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [deviceSpecs, setDeviceSpecs] = useState<DeviceSpecsInfo | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRepo, setImportRepo] = useState('');
  const [importName, setImportName] = useState('');
  const [importError, setImportError] = useState('');
  const inputRef = useRef<TextInput>(null);
  const listRef = useRef<ScrollView>(null);
  const filterScrollRef = useRef<ScrollView>(null);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const enterBlurAnim = useRef(new Animated.Value(1)).current;
  const resultsAnim = useRef(new Animated.Value(1)).current;
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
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
    ])
      .then(([rawList, rawActive, rawCustom]) => {
        if (!mounted) return;
        if (rawList) {
          const parsed = JSON.parse(rawList);
          if (Array.isArray(parsed)) setDownloadedIds(parsed);
        }
        if (rawActive) setActiveId(rawActive);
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
      .catch(() => {});
    return () => {
      mounted = false;
      if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    onInstalledChange?.(downloadedIds.length > 0);
  }, [downloadedIds.length, onInstalledChange]);

  useEffect(() => {
    if (!specsOpen) return;
    const nativeSpecs = NativeModules.RivoDeviceSpecs as
      | { getSpecs?: () => Promise<DeviceSpecsInfo> }
      | undefined;
    if (nativeSpecs?.getSpecs) {
      nativeSpecs
        .getSpecs()
        .then((res) => setDeviceSpecs(res))
        .catch(() => {});
    }
  }, [specsOpen]);

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    const allModels = [...customModels, ...CHAT_MODELS];
    return allModels.filter((item) => {
      if (provider !== 'all' && item.providerKey !== provider) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.company.toLowerCase().includes(q) ||
        item.params.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [query, provider, customModels]);

  const handleImportModel = () => {
    const repo = importRepo.trim();
    if (!repo) {
      setImportError('Enter a Hugging Face repo or GGUF link.');
      return;
    }
    const cleanName =
      importName.trim() ||
      repo.split('/').pop()?.replace(/\.gguf$/i, '') ||
      'Custom GGUF';
    const newId = `custom-${Date.now()}`;
    const newModel: ChatModelItem = {
      id: newId,
      name: cleanName,
      company: 'Hugging Face',
      providerKey: 'huggingface',
      params: 'Custom',
      quant: 'GGUF',
      size: 'Imported',
      summary: repo,
      logo: require('../../assets/hugging-face.png'),
    };
    const nextCustom = [newModel, ...customModels];
    setCustomModels(nextCustom);
    AsyncStorage.setItem(
      CUSTOM_MODELS_KEY,
      JSON.stringify(nextCustom.map(({ logo: _logo, ...rest }) => rest)),
    ).catch(() => {});

    setDownloadedIds((prev) => {
      const next = prev.includes(newId) ? prev : [...prev, newId];
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
    setActiveId(newId);
    AsyncStorage.setItem(ACTIVE_MODEL_KEY, newId).catch(() => {});
    setImportRepo('');
    setImportName('');
    setImportError('');
    setImportOpen(false);
  };

  const handleModelAction = (modelId: string) => {
    if (downloadingId === modelId) {
      if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
      setDownloadingId(null);
      return;
    }

    if (downloadedIds.includes(modelId)) {
      setActiveId(modelId);
      AsyncStorage.setItem(ACTIVE_MODEL_KEY, modelId).catch(() => {});
      return;
    }

    if (downloadingId) return;
    setDownloadingId(modelId);
    downloadTimerRef.current = setTimeout(() => {
      setDownloadedIds((prev) => {
        const next = prev.includes(modelId) ? prev : [...prev, modelId];
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
      setActiveId(modelId);
      AsyncStorage.setItem(ACTIVE_MODEL_KEY, modelId).catch(() => {});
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

  const handleSelectProvider = (nextProvider: ProviderFilter) => {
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
        : 'Rebuild app for RAM stats',
    },
    {
      label: 'Storage (ROM)',
      value: deviceSpecs?.totalRomBytes
        ? `${formatBytes(deviceSpecs.availRomBytes)} free / ${formatBytes(deviceSpecs.totalRomBytes)}`
        : 'Rebuild app for ROM stats',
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
        <ScrollView
          ref={listRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          stickyHeaderIndices={[1]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View>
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
        style={
          isFiltering
            ? {
                opacity: resultsOpacity,
                filter: SUPPORTS_BLUR ? [{ blur: resultsBlur }] : undefined,
              }
            : undefined
        }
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
            {filteredModels.map((item, index) => {
              const isDownloaded = downloadedIds.includes(item.id);
              const isDownloading = downloadingId === item.id;
              const isSelected = activeId === item.id;

              return (
                <View key={item.id}>
                  <View style={styles.modelRow}>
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
                        {item.recommended ? (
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
                              Best
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.modelMeta, isDark && styles.mutedDark]}
                      >
                        {item.company} · {item.params} · {item.size}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.modelSummary, isDark && styles.mutedDark]}
                      >
                        {item.summary}
                      </Text>
                    </View>

                    <UniversalButton
                      onPress={() => handleModelAction(item.id)}
                      accessibilityRole="button"
                      pressedScale={0.93}
                      style={[
                        styles.actionBtn,
                        isDark && styles.actionBtnDark,
                        isSelected && (isDark ? styles.actionBtnSelectedDark : styles.actionBtnSelected),
                      ]}
                    >
                      {isDownloading ? (
                        <UniversalLoader
                          size="mini"
                          color={isDark ? '#60A5FA' : '#007AFF'}
                          label={`Downloading ${item.name}`}
                        />
                      ) : isDownloaded ? (
                        <Text
                          style={[
                            styles.actionText,
                            isDark && styles.actionTextDark,
                            isSelected && styles.actionTextSelected,
                          ]}
                        >
                          {isSelected ? 'Selected' : 'Ready'}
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
              source={require('../../assets/setup-icons/system-specs.png')}
              accessibilityElementsHidden
              style={styles.dockSpecsIcon}
              resizeMode="contain"
            />
          </UniversalButton>
        </View>
      </Animated.View>

      <BottomSheet
        visible={specsOpen}
        onClose={() => setSpecsOpen(false)}
        header={
          <View style={styles.sheetHeader}>
            <PhoneIcon size={36} />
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
        onClose={() => setImportOpen(false)}
        header={
          <View style={styles.sheetHeader}>
            <Image
              source={require('../../assets/hugging-face.png')}
              accessibilityElementsHidden
              style={styles.sheetHeaderIcon}
              resizeMode="contain"
            />
            <View style={styles.sheetHeaderText}>
              <Text style={[styles.sheetTitle, isDark && styles.titleDark]}>
                Import Model
              </Text>
              <Text style={[styles.sheetSubtitle, isDark && styles.mutedDark]}>
                Add a Hugging Face GGUF repo or direct link
              </Text>
            </View>
          </View>
        }
        footer={
          <UniversalButton
            onPress={handleImportModel}
            accessibilityRole="button"
            pressedScale={0.96}
            style={[styles.importButton, isDark && styles.importButtonDark]}
          >
            <Text style={styles.importButtonText}>Import Model</Text>
          </UniversalButton>
        }
      >
        <View style={styles.importForm}>
          <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
            Hugging Face Repo or GGUF URL
          </Text>
          <TextInput
            value={importRepo}
            onChangeText={(value) => {
              setImportRepo(value);
              if (importError) setImportError('');
            }}
            placeholder="e.g. Qwen/Qwen2.5-1.5B-Instruct-GGUF"
            placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.sheetInput, isDark && styles.sheetInputDark]}
          />
          <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
            Display Name (Optional)
          </Text>
          <TextInput
            value={importName}
            onChangeText={setImportName}
            placeholder="e.g. Qwen 2.5 1.5B Custom"
            placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
            autoCorrect={false}
            style={[styles.sheetInput, isDark && styles.sheetInputDark]}
          />
          {importError ? (
            <Text style={styles.importError}>{importError}</Text>
          ) : null}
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
    paddingRight: 8,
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
  dockSpecsIcon: {
    width: 32,
    height: 32,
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
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6E6E73',
    marginTop: 4,
  },
  sheetInput: {
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F4F5F7',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#000000',
  },
  sheetInputDark: {
    backgroundColor: '#19282D',
    borderColor: 'rgba(255, 255, 255, 0.1)',
    color: '#F8FAFC',
  },
  importError: {
    fontSize: 13,
    color: '#FF3B30',
    marginTop: 2,
  },
  importButton: {
    height: 50,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  importButtonDark: {
    backgroundColor: '#0A84FF',
  },
  importButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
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
