import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';

const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;

export interface ModelDetailData {
  id: string;
  name: string;
  ownedBy: string;
  params: string;
  quant: string;
  size: string;
  downloads: string;
  likes?: number;
  summary: string;
  repo?: string;
  reasoning?: boolean;
  compatTier: 'perfect' | 'tight' | 'incompatible';
  compatLabel: string;
  compatDetail: string;
  responseTime: string;
  firstToken: string;
  speedRating: string;
  phoneName: string;
  logo: ReturnType<typeof require>;
}

interface ModelInfoViewProps {
  model: ModelDetailData;
  isDownloaded: boolean;
  isDownloading: boolean;
  onBack: () => void;
  onDownload: () => void;
}

export default function ModelInfoView({
  model,
  isDownloaded,
  isDownloading,
  onBack,
  onDownload,
}: ModelInfoViewProps) {
  const isDark = useColorScheme() === 'dark';
  const [isEntering, setIsEntering] = useState(SUPPORTS_BLUR);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const blurAnim = useRef(new Animated.Value(0)).current;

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
        duration: 320,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) setIsEntering(false);
      });
    }
  }, [model.id, enterAnim, blurAnim]);

  const translateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const blurRadius = blurAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [14, 0],
  });

  const isBlocked = model.compatTier === 'incompatible' && !isDownloaded;

  const infoRows: { label: string; value: string; accent?: string }[] = [
    { label: 'Owned By', value: model.ownedBy },
    { label: 'Response Time', value: model.responseTime, accent: '#007AFF' },
    { label: 'First Token', value: model.firstToken },
    { label: 'Speed on Device', value: model.speedRating },
    { label: 'Parameters', value: model.params },
    { label: 'Format & Quant', value: `GGUF · ${model.quant}` },
    { label: 'Download Size', value: model.size },
    {
      label: 'Popularity',
      value: model.likes ? `↓ ${model.downloads} · ♥ ${model.likes}` : `↓ ${model.downloads}`,
    },
    ...(model.repo ? [{ label: 'Source Repo', value: model.repo }] : []),
    { label: 'Runtime', value: 'llama.cpp · 100% Offline' },
  ];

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
        <View style={styles.navBar}>
          <UniversalButton
            onPress={onBack}
            accessibilityRole="button"
            pressedScale={0.94}
            style={[styles.backBtn, isDark && styles.backBtnDark]}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="M15 6l-6 6 6 6"
                fill="none"
                stroke={isDark ? '#60A5FA' : '#007AFF'}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            <Text style={[styles.backText, isDark && styles.backTextDark]}>
              All Models
            </Text>
          </UniversalButton>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <View style={[styles.logoCard, isDark && styles.logoCardDark]}>
              <Image
                source={model.logo}
                accessibilityLabel={model.ownedBy}
                style={styles.logo}
                resizeMode="contain"
              />
            </View>
            <Text style={[styles.name, isDark && styles.titleDark]}>
              {model.name}
            </Text>
            <Text style={[styles.owner, isDark && styles.mutedDark]}>
              Owned by {model.ownedBy}
            </Text>

            <View style={styles.badgeRow}>
              {model.reasoning ? (
                <View style={[styles.reasonPill, isDark && styles.reasonPillDark]}>
                  <Text style={[styles.reasonPillText, isDark && styles.reasonPillTextDark]}>
                    Reasoning
                  </Text>
                </View>
              ) : null}
              <View
                style={[
                  styles.compatPill,
                  model.compatTier === 'perfect'
                    ? (isDark ? styles.compatGoodDark : styles.compatGood)
                    : model.compatTier === 'tight'
                      ? (isDark ? styles.compatTightDark : styles.compatTight)
                      : (isDark ? styles.compatBadDark : styles.compatBad),
                ]}
              >
                <Text
                  style={[
                    styles.compatPillText,
                    model.compatTier === 'perfect'
                      ? (isDark ? styles.compatGoodTextDark : styles.compatGoodText)
                      : model.compatTier === 'tight'
                        ? (isDark ? styles.compatTightTextDark : styles.compatTightText)
                        : (isDark ? styles.compatBadTextDark : styles.compatBadText),
                  ]}
                >
                  {model.compatLabel}
                </Text>
              </View>
            </View>

            <Text style={[styles.summary, isDark && styles.mutedDark]}>
              {model.summary}
            </Text>
          </View>

          <View style={[styles.deviceNote, isDark && styles.deviceNoteDark]}>
            <Text style={[styles.deviceNoteTitle, isDark && styles.titleDark]}>
              {model.phoneName}
            </Text>
            <Text style={[styles.deviceNoteText, isDark && styles.mutedDark]}>
              {model.compatDetail}
            </Text>
          </View>

          <AppleCard>
            {infoRows.map((row, index) => (
              <View key={row.label}>
                <View style={styles.row}>
                  <Text style={[styles.rowLabel, isDark && styles.mutedDark]}>
                    {row.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.rowValue,
                      isDark && styles.titleDark,
                      row.accent ? { color: isDark ? '#60A5FA' : row.accent } : undefined,
                    ]}
                  >
                    {row.value}
                  </Text>
                </View>
                {index < infoRows.length - 1 ? (
                  <View style={[styles.divider, isDark && styles.dividerDark]} />
                ) : null}
              </View>
            ))}
          </AppleCard>
        </ScrollView>

        <View style={styles.footer}>
          <UniversalButton
            onPress={onDownload}
            disabled={isBlocked || isDownloading}
            accessibilityRole="button"
            pressedScale={0.96}
            style={[
              styles.downloadBtn,
              isDark && styles.downloadBtnDark,
              isDownloaded && (isDark ? styles.installedBtnDark : styles.installedBtn),
              isBlocked && (isDark ? styles.blockedBtnDark : styles.blockedBtn),
            ]}
          >
            {isDownloading ? (
              <UniversalLoader size="mini" color="#FFFFFF" label={`Downloading ${model.name}`} />
            ) : (
              <Text
                style={[
                  styles.downloadText,
                  isBlocked && styles.blockedText,
                ]}
              >
                {isBlocked
                  ? 'Too Heavy for Device'
                  : isDownloaded
                    ? 'Installed · Ready to Use'
                    : `Download (${model.size})`}
              </Text>
            )}
          </UniversalButton>
        </View>
      </Animated.View>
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
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#F2F2F7',
  },
  backBtnDark: {
    backgroundColor: '#1B2B30',
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
  backTextDark: {
    color: '#60A5FA',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 18,
  },
  logoCard: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: '#F4F5F7',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoCardDark: {
    backgroundColor: '#19282D',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  logo: {
    width: 44,
    height: 44,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#000000',
    textAlign: 'center',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  owner: {
    fontSize: 14.5,
    fontWeight: '500',
    color: '#6E6E73',
    marginTop: 4,
    textAlign: 'center',
  },
  mutedDark: {
    color: '#94A3B8',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  reasonPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  reasonPillDark: {
    backgroundColor: '#2E1A47',
  },
  reasonPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C3AED',
  },
  reasonPillTextDark: {
    color: '#C084FC',
  },
  compatPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  compatGood: {
    backgroundColor: '#DCFCE7',
  },
  compatGoodDark: {
    backgroundColor: '#143524',
  },
  compatGoodText: {
    color: '#15803D',
  },
  compatGoodTextDark: {
    color: '#4ADE80',
  },
  compatTight: {
    backgroundColor: '#FEF3C7',
  },
  compatTightDark: {
    backgroundColor: '#3B2F12',
  },
  compatTightText: {
    color: '#D97706',
  },
  compatTightTextDark: {
    color: '#FBBF24',
  },
  compatBad: {
    backgroundColor: '#FEE2E2',
  },
  compatBadDark: {
    backgroundColor: '#3F181B',
  },
  compatBadText: {
    color: '#DC2626',
  },
  compatBadTextDark: {
    color: '#F87171',
  },
  compatPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  summary: {
    fontSize: 14,
    lineHeight: 20,
    color: '#8E8E93',
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
  },
  deviceNote: {
    borderRadius: 16,
    backgroundColor: '#F4F5F7',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  deviceNoteDark: {
    backgroundColor: '#19282D',
  },
  deviceNoteTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#000000',
    marginBottom: 2,
  },
  deviceNoteText: {
    fontSize: 13,
    color: '#6E6E73',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  rowLabel: {
    fontSize: 14.5,
    color: '#6E6E73',
  },
  rowValue: {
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
  footer: {
    paddingTop: 10,
  },
  downloadBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadBtnDark: {
    backgroundColor: '#0A84FF',
  },
  installedBtn: {
    backgroundColor: '#16A34A',
  },
  installedBtnDark: {
    backgroundColor: '#15803D',
  },
  blockedBtn: {
    backgroundColor: '#E5E7EB',
  },
  blockedBtnDark: {
    backgroundColor: '#1F2D33',
  },
  downloadText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  blockedText: {
    color: '#6B7280',
  },
});
