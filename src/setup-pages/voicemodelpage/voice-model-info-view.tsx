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
import type { ModelDetailData } from '../chatmodelpage/model-info-view';

const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
export const BRIDGE_WIDTH = 190;
export const BRIDGE_HEIGHT = 190;

interface VoiceModelInfoViewProps {
  model: ModelDetailData;
  isDownloaded: boolean;
  isDownloading: boolean;
  resumePercent?: number;
  onDownload: () => void;
  onContinue?: () => void;
  onUninstall?: () => void;
}

export default function VoiceModelInfoView({
  model,
  isDownloaded,
  isDownloading,
  resumePercent,
  onDownload,
  onContinue,
  onUninstall,
}: VoiceModelInfoViewProps) {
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
      duration: 320,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();

    if (SUPPORTS_BLUR) {
      blurAnim.setValue(0);
      setIsEntering(true);
      Animated.timing(blurAnim, {
        toValue: 1,
        duration: 340,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) setIsEntering(false);
      });
    }

    stampAnim.setValue(0);
    Animated.sequence([
      Animated.delay(220),
      Animated.spring(stampAnim, {
        toValue: 1,
        tension: 120,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();
  }, [model.id, enterAnim, blurAnim, stampAnim]);

  const translateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const blurRadius = blurAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  });
  const stampScale = stampAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [2.35, 0.92, 1],
  });
  const stampRotate = stampAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-22deg', '-10deg'],
  });

  const isBlocked = model.compatTier === 'incompatible' && !isDownloaded;
  const tierColor =
    model.compatTier === 'perfect'
      ? '#16A34A'
      : model.compatTier === 'tight'
        ? '#D97706'
        : '#DC2626';
  const stampColor =
    model.compatTier === 'perfect'
      ? isDark
        ? '#22C55E'
        : '#15803D'
      : model.compatTier === 'tight'
        ? isDark
          ? '#FBBF24'
          : '#D97706'
        : isDark
          ? '#F87171'
          : '#DC2626';
  const stampTopText =
    model.compatTier === 'perfect'
      ? 'VERIFIED'
      : model.compatTier === 'tight'
        ? 'LIMITED'
        : 'NOT FIT';
  const stampMainText =
    model.compatTier === 'perfect'
      ? 'WORKS GREAT'
      : model.compatTier === 'tight'
        ? 'TIGHT FIT'
        : 'TOO HEAVY';

  const infoRows: {
    label: string;
    value: string;
    accent?: boolean;
    logo?: ReturnType<typeof require>;
  }[] = [
    { label: 'Owned By', value: model.ownedBy, logo: model.logo },
    { label: 'Processing Speed', value: model.responseTime, accent: true },
    { label: 'First Word', value: model.firstToken },
    { label: 'Speed on Device', value: model.speedRating },
    { label: 'Parameters', value: model.params },
    { label: 'Format & Quant', value: `GGUF · ${model.quant}` },
    { label: 'Download Size', value: model.size },
    {
      label: 'Popularity',
      value: model.likes ? `↓ ${model.downloads} · ♥ ${model.likes}` : `↓ ${model.downloads}`,
    },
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
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          stickyHeaderIndices={[1]}
        >
          <View style={styles.hero}>
            <View style={styles.bridgeWrap}>
              <Image
                source={require('../../assets/setup-icons/model-bridge.png')}
                accessibilityElementsHidden
                style={styles.bridgeImage}
                resizeMode="contain"
              />
              <View style={styles.topHoleLogoWrap}>
                <Image
                  source={require('../../assets/rivo.png')}
                  accessibilityLabel="Rivo"
                  style={styles.rivoHoleLogo}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.leftHoleLogoWrap}>
                <Image
                  source={require('../../assets/setup-icons/voice-model.png')}
                  accessibilityLabel="Voice Model"
                  style={styles.holeVoiceLogo}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.rightHoleLogoWrap}>
                <Image
                  source={model.logo}
                  accessibilityLabel={model.ownedBy}
                  style={styles.holeLogo}
                  resizeMode="contain"
                />
              </View>
            </View>

            <Animated.View
              pointerEvents="none"
              style={[
                styles.stampWrap,
                {
                  opacity: stampAnim,
                  transform: [{ scale: stampScale }, { rotate: stampRotate }],
                },
              ]}
            >
              <Svg width={78} height={78} viewBox="0 0 92 92" accessible={false}>
                <Circle
                  cx={46}
                  cy={46}
                  r={41}
                  fill="none"
                  stroke={stampColor}
                  strokeWidth={3}
                />
                <Circle
                  cx={46}
                  cy={46}
                  r={35}
                  fill="none"
                  stroke={stampColor}
                  strokeWidth={1.2}
                  strokeDasharray="3 2.5"
                />
                <G transform="rotate(-12 46 46)">
                  <Rect
                    x={5}
                    y={35}
                    width={82}
                    height={22}
                    rx={4}
                    fill={stampColor}
                  />
                  <SvgText
                    x={46}
                    y={49.5}
                    fill="#FFFFFF"
                    fontSize={10.5}
                    fontWeight="800"
                    textAnchor="middle"
                    letterSpacing={0.7}
                  >
                    {stampMainText}
                  </SvgText>
                </G>
                <SvgText
                  x={46}
                  y={24}
                  fill={stampColor}
                  fontSize={7.5}
                  fontWeight="800"
                  textAnchor="middle"
                  letterSpacing={1.1}
                >
                  {stampTopText}
                </SvgText>
                <SvgText
                  x={46}
                  y={74}
                  fill={stampColor}
                  fontSize={7}
                  fontWeight="800"
                  textAnchor="middle"
                  letterSpacing={1.2}
                >
                  RIVO AI
                </SvgText>
              </Svg>
            </Animated.View>

            <Text style={[styles.title, isDark && styles.titleDark]}>
              {model.name}
            </Text>
          </View>

          <View style={[styles.stickyWrap, isDark && styles.stickyWrapDark]}>
            <View style={[styles.deviceCard, isDark && styles.deviceCardDark]}>
              <View style={styles.deviceTop}>
                <View style={[styles.tierDot, { backgroundColor: tierColor }]} />
                <Text style={[styles.deviceName, isDark && styles.titleDark]}>
                  {model.phoneName}
                </Text>
              </View>
              <Text style={[styles.deviceDetail, isDark && styles.mutedDark]}>
                {model.compatDetail}
              </Text>
            </View>
          </View>

          <AppleCard>
            {infoRows.map((row, index) => (
              <View key={row.label}>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, isDark && styles.mutedDark]}>
                    {row.label}
                  </Text>
                  <View style={styles.infoValueRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.infoValue,
                        isDark && styles.titleDark,
                        row.accent && { color: isDark ? '#60A5FA' : '#007AFF' },
                      ]}
                    >
                      {row.value}
                    </Text>
                    {row.logo ? (
                      <Image
                        source={row.logo}
                        accessibilityElementsHidden
                        style={styles.infoRowLogo}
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
    overflow: 'hidden',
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
  rivoHoleLogo: {
    width: 56,
    height: 56,
  },
  holeVoiceLogo: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  holeLogo: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  stampWrap: {
    position: 'absolute',
    top: 6,
    right: 8,
    zIndex: 5,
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
  mutedDark: {
    color: '#94A3B8',
  },
  stickyWrap: {
    backgroundColor: '#FFFFFF',
    paddingTop: 4,
    paddingBottom: 10,
  },
  stickyWrapDark: {
    backgroundColor: '#121E22',
  },
  deviceCard: {
    backgroundColor: '#F2F2F7',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  deviceCardDark: {
    backgroundColor: '#19282D',
  },
  deviceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  tierDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  deviceName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#000000',
  },
  deviceDetail: {
    fontSize: 13,
    lineHeight: 18,
    color: '#6E6E73',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    gap: 12,
  },
  infoLabel: {
    fontSize: 14.5,
    color: '#6E6E73',
  },
  infoValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 7,
    flexShrink: 1,
  },
  infoValue: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#000000',
    textAlign: 'right',
    flexShrink: 1,
  },
  infoRowLogo: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
  },
  dividerDark: {
    backgroundColor: '#223338',
  },
  footer: {
    paddingTop: 10,
  },
  footerActions: {
    gap: 10,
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
