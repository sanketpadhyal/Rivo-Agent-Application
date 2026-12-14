import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';

const STORAGE_KEY = 'rivo_downloaded_chat_models';
const ACTIVE_MODEL_KEY = 'rivo_selected_chat_model';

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

const PROVIDER_FILTERS: { key: ProviderFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'google', label: 'Google' },
  { key: 'meta', label: 'Meta' },
  { key: 'mistral', label: 'Mistral' },
  { key: 'qwen', label: 'Qwen' },
  { key: 'huggingface', label: 'Hugging Face' },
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
    logo: require('../../assets/model-logos/google-deepmind.png'),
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
    logo: require('../../assets/model-logos/google-deepmind.png'),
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

interface ChatModelDownloadProps {
  visible: boolean;
  onContinue: () => void;
  onSkip?: () => void;
}

export default function ChatModelDownload({
  visible,
  onContinue,
  onSkip,
}: ChatModelDownloadProps) {
  const isDark = useColorScheme() === 'dark';
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState<ProviderFilter>('all');
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: visible ? 1 : 0,
      duration: 280,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [visible, enterAnim]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(ACTIVE_MODEL_KEY),
    ])
      .then(([rawList, rawActive]) => {
        if (!mounted) return;
        if (rawList) {
          const parsed = JSON.parse(rawList);
          if (Array.isArray(parsed)) setDownloadedIds(parsed);
        }
        if (rawActive) setActiveId(rawActive);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
    };
  }, []);

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CHAT_MODELS.filter((item) => {
      if (provider !== 'all' && item.providerKey !== provider) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.company.toLowerCase().includes(q) ||
        item.params.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [query, provider]);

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
      <Text style={[styles.title, isDark && styles.titleDark]}>
        Download Chat Model
      </Text>
      <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
        Pick a local GGUF model to run offline on your phone.
      </Text>

      <View style={[styles.searchBox, isDark && styles.searchBoxDark]}>
        <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
          <Path
            d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35"
            fill="none"
            stroke={isDark ? '#94A3B8' : '#8E8E93'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search models or providers"
          placeholderTextColor={isDark ? '#64748B' : '#8E8E93'}
          returnKeyType="search"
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
      </View>

      <ScrollView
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
              onPress={() => setProvider(item.key)}
              accessibilityRole="button"
              pressedScale={0.95}
              style={[
                styles.filterPill,
                isDark && styles.filterPillDark,
                selected && (isDark ? styles.filterPillActiveDark : styles.filterPillActive),
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  isDark && styles.filterTextDark,
                  selected && styles.filterTextActive,
                ]}
              >
                {item.label}
              </Text>
            </UniversalButton>
          );
        })}
      </ScrollView>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
      </ScrollView>

      <View style={styles.footer}>
        <UniversalButton
          onPress={onContinue}
          pressedScale={0.96}
          pressedOpacity={0.88}
          accessibilityRole="button"
          style={[styles.nextButton, isDark && styles.nextButtonDark]}
        >
          <Text style={styles.nextButtonText}>Continue</Text>
          <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
            <Path
              d="M9 5l7 7-7 7"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </UniversalButton>
        {onSkip ? (
          <UniversalButton
            onPress={onSkip}
            accessibilityRole="button"
            pressedScale={0.98}
            style={[styles.skipButton, isDark && styles.skipButtonDark]}
          >
            <Text style={[styles.skipButtonText, isDark && styles.skipButtonTextDark]}>
              Skip for now
            </Text>
          </UniversalButton>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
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
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F2F2F7',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  searchBoxDark: {
    backgroundColor: '#1B2B30',
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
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
    marginBottom: 12,
  },
  filterContent: {
    gap: 8,
    paddingRight: 8,
  },
  filterPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillDark: {
    backgroundColor: '#1B2B30',
  },
  filterPillActive: {
    backgroundColor: '#007AFF',
  },
  filterPillActiveDark: {
    backgroundColor: '#0A84FF',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3A3A3C',
  },
  filterTextDark: {
    color: '#CBD5E1',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 12,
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
  footer: {
    paddingTop: 10,
  },
  nextButton: {
    height: 52,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  nextButtonDark: {
    backgroundColor: '#0A84FF',
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  skipButton: {
    height: 46,
    borderRadius: 999,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  skipButtonDark: {
    backgroundColor: '#1B2B30',
  },
  skipButtonText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  skipButtonTextDark: {
    color: '#60A5FA',
  },
});
