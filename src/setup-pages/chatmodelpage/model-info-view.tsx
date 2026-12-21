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
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import BottomSheet from '../../components/bottom-sheet';
import UniversalButton from '../../universalbutton';
import UniversalLoader from '../../universal-loader';
import { AppleCard } from '../setup-shell';

const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
export const BRIDGE_WIDTH = 190;
export const BRIDGE_HEIGHT = 190;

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
  resumePercent?: number;
  onDownload: () => void;
  onContinue?: () => void;
  onUninstall?: () => void;
}

export default function ModelInfoView({
  model,
  isDownloaded,
  isDownloading,
  resumePercent,
  onDownload,
  onContinue,
  onUninstall,
}: ModelInfoViewProps) {
  const isDark = useColorScheme() === 'dark';
  const [isEntering, setIsEntering] = useState(SUPPORTS_BLUR);
  const [uninstallConfirmOpen, setUninstallConfirmOpen] = useState(false);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const blurAnim = useRef(new Animated.Value(0)).current;
  const stampAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    enterAnim.setValue(0);
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 300,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();

    stampAnim.setValue(0);
    Animated.sequence([
      Animated.delay(190),
      Animated.spring(stampAnim, {
        toValue: 1,
        tension: 190,
        friction: 11,
        useNativeDriver: true,
      }),
    ]).start();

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
  }, [model.id, enterAnim, blurAnim, stampAnim]);

  const stampScale = stampAnim.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [2.7, 0.92, 1],
  });
  const stampRotate = stampAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-28deg', '-12deg'],
  });
  const stampOpacity = stampAnim.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0, 0.95, 0.92],
  });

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
        <View style={styles.hero}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.stampWrap,
              {
                opacity: stampOpacity,
                transform: [{ scale: stampScale }, { rotate: stampRotate }],
              },
            ]}
          >
            {(() => {
              const stampColor =
                model.compatTier === 'perfect'
                  ? (isDark ? '#22C55E' : '#16A34A')
                  : model.compatTier === 'tight'
                    ? (isDark ? '#F59E0B' : '#D97706')
                    : (isDark ? '#EF4444' : '#DC2626');
              const bannerText =
                model.compatTier === 'perfect'
                  ? 'WORKS GREAT'
                  : model.compatTier === 'tight'
                    ? 'TIGHT FIT'
                    : 'TOO HEAVY';
              const topArcText =
                model.compatTier === 'perfect' ? 'VERIFIED' : 'CHECKED';
              return (
                <Svg width={78} height={78} viewBox="0 0 100 100" accessible={false}>
                  <Circle
                    cx={50}
                    cy={50}
                    r={45}
                    fill="none"
                    stroke={stampColor}
                    strokeWidth={3.2}
                  />
                  <Circle
                    cx={50}
                    cy={50}
                    r={40}
                    fill="none"
                    stroke={stampColor}
                    strokeWidth={1.2}
                    strokeDasharray="3 2"
                  />
                  <Circle
                    cx={50}
                    cy={50}
                    r={25}
                    fill="none"
                    stroke={stampColor}
                    strokeWidth={1.3}
                  />
                  <SvgText
                    x={50}
                    y={23}
                    fill={stampColor}
                    fontSize={9}
                    fontWeight="800"
                    letterSpacing={1}
                    textAnchor="middle"
                  >
                    {topArcText}
                  </SvgText>
                  <SvgText
                    x={50}
                    y={84}
                    fill={stampColor}
                    fontSize={8.5}
                    fontWeight="800"
                    letterSpacing={1.2}
                    textAnchor="middle"
                  >
                    RIVO AI
                  </SvgText>
                  <Path
                    d="M23 35l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4Z"
                    fill={stampColor}
                  />
                  <Path
                    d="M77 35l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4Z"
                    fill={stampColor}
                  />
                  <G>
                    <Rect
                      x={4}
                      y={39}
                      width={92}
                      height={22}
                      rx={3.5}
                      fill={stampColor}
                    />
                    <Rect
                      x={6.5}
                      y={41.5}
                      width={87}
                      height={17}
                      rx={2}
                      fill="none"
                      stroke={isDark ? '#131F22' : '#FFFFFF'}
                      strokeWidth={1}
                      opacity={0.45}
                    />
                    <SvgText
                      x={50}
                      y={53.8}
                      fill={isDark ? '#0B1416' : '#FFFFFF'}
                      fontSize={bannerText.length > 9 ? 10.2 : 11.5}
                      fontWeight="900"
                      letterSpacing={0.6}
                      textAnchor="middle"
                    >
                      {bannerText}
                    </SvgText>
                  </G>
                </Svg>
              );
            })()}
          </Animated.View>

          <View style={styles.bridgeWrap}>
            <Image
              source={require('../../assets/setup-icons/model-bridge.png')}
              accessibilityElementsHidden
              style={styles.bridgeImage}
              resizeMode="contain"
            />
            <View style={[styles.topHoleLogoWrap, isDark && styles.holeLogoWrapDark]}>
              <Image
                source={require('../../assets/rivo.png')}
                accessibilityLabel="Rivo"
                style={styles.rivoHoleLogo}
                resizeMode="contain"
              />
            </View>
            <View style={[styles.leftHoleLogoWrap, isDark && styles.holeLogoWrapDark]}>
              <Image
                source={require('../../assets/setup-icons/chat-model.png')}
                accessibilityLabel="Chat Model"
                style={styles.holeLogo}
                resizeMode="contain"
              />
            </View>
            <View style={[styles.rightHoleLogoWrap, isDark && styles.holeLogoWrapDark]}>
              <Image
                source={model.logo}
                accessibilityLabel={model.ownedBy}
                style={styles.holeLogo}
                resizeMode="contain"
              />
            </View>
          </View>

          <Text style={[styles.name, isDark && styles.titleDark]}>
            {model.name}
          </Text>

          {model.reasoning ? (
            <View style={styles.badgeRow}>
              <View style={[styles.reasonPill, isDark && styles.reasonPillDark]}>
                <Image
                  source={require('../../assets/model-logos/reasoning.png')}
                  accessibilityElementsHidden
                  style={styles.reasonIcon}
                  resizeMode="contain"
                />
                <Text style={[styles.reasonPillText, isDark && styles.reasonPillTextDark]}>
                  Reasoning
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          stickyHeaderIndices={[0]}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.stickyDeviceWrap,
              { backgroundColor: isDark ? '#131F22' : '#FFFFFF' },
            ]}
          >
            <View style={[styles.deviceNote, isDark && styles.deviceNoteDark]}>
              <View style={styles.deviceNoteHeader}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        model.compatTier === 'perfect'
                          ? '#16A34A'
                          : model.compatTier === 'tight'
                            ? '#D97706'
                            : '#DC2626',
                    },
                  ]}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.deviceNoteTitle, isDark && styles.titleDark]}
                >
                  {model.phoneName}
                </Text>
              </View>
              <Text style={[styles.deviceNoteText, isDark && styles.mutedDark]}>
                {model.compatTier === 'perfect'
                  ? `Runs smoothly on this device · ${model.responseTime} (${model.firstToken} first token)`
                  : model.compatDetail}
              </Text>
            </View>
          </View>

          <AppleCard>
            {infoRows.map((row, index) => (
              <View key={row.label}>
                <View style={styles.row}>
                  <Text style={[styles.rowLabel, isDark && styles.mutedDark]}>
                    {row.label}
                  </Text>
                  <View style={styles.rowValueWrap}>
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
                    {row.label === 'Owned By' ? (
                      <Image
                        source={model.logo}
                        accessibilityElementsHidden
                        style={styles.ownerRowLogo}
                        resizeMode="contain"
                      />
                    ) : null}
                  </View>
                </View>
                {index < infoRows.length - 1 ? (
                  <View style={[styles.divider, isDark && styles.dividerDark]} />
                ) : null}
              </View>
            ))}
          </AppleCard>
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.footerActions}>
            <UniversalButton
              onPress={isDownloaded ? (onContinue ?? onDownload) : onDownload}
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
                      ? 'Continue'
                      : typeof resumePercent === 'number'
                        ? resumePercent > 0
                          ? `Continue Downloading (${resumePercent}%)`
                          : 'Continue Downloading'
                        : `Download (${model.size})`}
                </Text>
              )}
            </UniversalButton>
            {isDownloaded && onUninstall ? (
              <UniversalButton
                onPress={() => setUninstallConfirmOpen(true)}
                accessibilityRole="button"
                pressedScale={0.96}
                style={[styles.uninstallBtn, isDark && styles.uninstallBtnDark]}
              >
                <Text style={[styles.uninstallText, isDark && styles.uninstallTextDark]}>
                  Uninstall Model
                </Text>
              </UniversalButton>
            ) : null}
          </View>
        </View>
      </Animated.View>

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
                {model.name} · {model.size}
              </Text>
            </View>
          </View>
        }
      >
        <View style={styles.confirmBody}>
          <Text style={[styles.confirmDesc, isDark && styles.mutedDark]}>
            This will remove the downloaded GGUF file from your device and free up {model.size}. You can download it again anytime.
          </Text>
          <View style={styles.confirmActions}>
            <UniversalButton
              onPress={() => {
                setUninstallConfirmOpen(false);
                onUninstall?.();
              }}
              accessibilityRole="button"
              pressedScale={0.96}
              style={[styles.uninstallBtn, isDark && styles.uninstallBtnDark]}
            >
              <Text style={[styles.uninstallText, isDark && styles.uninstallTextDark]}>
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
    paddingTop: 0,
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
  hero: {
    alignItems: 'center',
    paddingTop: 0,
    paddingBottom: 10,
  },
  bridgeWrap: {
    width: BRIDGE_WIDTH,
    height: BRIDGE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
    marginBottom: 8,
  },
  bridgeImage: {
    width: BRIDGE_WIDTH,
    height: BRIDGE_HEIGHT,
  },
  topHoleLogoWrap: {
    position: 'absolute',
    left: BRIDGE_WIDTH / 2 - 22,
    top: 24.2,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftHoleLogoWrap: {
    position: 'absolute',
    left: BRIDGE_WIDTH / 2 - 53.7 - 19,
    top: 122.0,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rightHoleLogoWrap: {
    position: 'absolute',
    left: BRIDGE_WIDTH / 2 + 53.7 - 19,
    top: 122.0,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  holeLogoWrapDark: {
    backgroundColor: '#19282D',
  },
  holeLogo: {
    width: 32,
    height: 32,
  },
  rivoHoleLogo: {
    width: 56,
    height: 56,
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
  mutedDark: {
    color: '#94A3B8',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  reasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  reasonIcon: {
    width: 13,
    height: 13,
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
  stampWrap: {
    position: 'absolute',
    right: 6,
    top: 4,
    zIndex: 4,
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
  stickyDeviceWrap: {
    paddingBottom: 14,
  },
  deviceNote: {
    borderRadius: 16,
    backgroundColor: '#F4F5F7',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  deviceNoteDark: {
    backgroundColor: '#19282D',
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  deviceNoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  deviceNoteTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000000',
    flexShrink: 1,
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
  rowValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 7,
    flexShrink: 1,
    marginLeft: 12,
  },
  rowValue: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#000000',
    flexShrink: 1,
    textAlign: 'right',
  },
  ownerRowLogo: {
    width: 18,
    height: 18,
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
  footerActions: {
    gap: 10,
  },
  uninstallBtn: {
    height: 48,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 59, 48, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 59, 48, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uninstallBtnDark: {
    backgroundColor: 'rgba(255, 69, 58, 0.14)',
    borderColor: 'rgba(255, 69, 58, 0.28)',
  },
  uninstallText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: '#FF3B30',
  },
  uninstallTextDark: {
    color: '#FF453A',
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
