import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type ImageSourcePropType,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import type { LocalUserProfile } from './user-profile';

export interface SetupPageProps {
  profile: LocalUserProfile;
  isActive?: boolean;
  onNext: () => void;
  onBack?: () => void;
  onSkip?: () => void;
}

interface SetupShellProps extends SetupPageProps {
  step: number;
  totalSteps: number;
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  iconSource?: ImageSourcePropType;
  iconLabel?: string;
  iconSize?: number;
  children?: React.ReactNode;
  ctaLabel?: string;
  nextDisabled?: boolean;
  showPlaceholder?: boolean;
  headerLogo?: boolean;
}

interface AppleCardProps {
  children: React.ReactNode;
}

export function AppleCard({ children }: AppleCardProps) {
  const isDark = useColorScheme() === 'dark';
  return (
    <View style={[styles.appleCard, isDark && styles.appleCardDark]}>
      {children}
    </View>
  );
}

interface AppleInfoRowProps {
  icon: React.ReactNode;
  iconBg?: string;
  title: string;
  description?: string;
  trailingText?: string;
  onInfoPress?: () => void;
  showDivider?: boolean;
  children?: React.ReactNode;
}

export function AppleInfoRow({
  icon,
  iconBg = '#007AFF',
  title,
  description,
  trailingText,
  onInfoPress,
  showDivider = false,
  children,
}: AppleInfoRowProps) {
  const isDark = useColorScheme() === 'dark';
  return (
    <View>
      <View style={styles.infoRow}>
        <View style={[styles.iconTile, { backgroundColor: iconBg }]}>
          {icon}
        </View>
        <View style={styles.infoTextWrap}>
          <Text style={[styles.infoTitle, isDark && styles.titleDark]}>
            {title}
          </Text>
          {description ? (
            <Text
              numberOfLines={1}
              style={[styles.infoDesc, isDark && styles.mutedDark]}
            >
              {description}
            </Text>
          ) : null}
        </View>
        {trailingText ? (
          <Text style={[styles.trailingText, isDark && styles.mutedDark]}>
            {trailingText}
          </Text>
        ) : null}
        {onInfoPress ? (
          <UniversalButton
            onPress={onInfoPress}
            accessibilityRole="button"
            accessibilityLabel={`About ${title}`}
            style={styles.infoButton}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-11v6m0-10h.01"
                fill="none"
                stroke={isDark ? '#64AAFF' : '#007AFF'}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            </Svg>
          </UniversalButton>
        ) : null}
      </View>
      {children}
      {showDivider ? (
        <View style={[styles.divider, isDark && styles.dividerDark]} />
      ) : null}
    </View>
  );
}

export default function SetupShell({
  step,
  totalSteps,
  title,
  subtitle,
  icon,
  iconSource,
  iconLabel,
  iconSize = 116,
  children,
  ctaLabel,
  nextDisabled = false,
  showPlaceholder = true,
  headerLogo = false,
  isActive = true,
  onNext,
  onBack,
  onSkip,
}: SetupShellProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const focusAnim = useRef(new Animated.Value(0)).current;
  const [showBlurredLayer, setShowBlurredLayer] = useState(true);

  useEffect(() => {
    if (!isActive) return;
    focusAnim.setValue(0);
    setShowBlurredLayer(true);
    Animated.timing(focusAnim, {
      toValue: 1,
      duration: 520,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShowBlurredLayer(false);
    });
  }, [isActive, focusAnim]);

  const logoScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.22, 1],
  });
  const contentTranslateY = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });
  const contentOpacity = focusAnim.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 0.4, 1],
  });
  const blurredOpacity = focusAnim.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [0.9, 0.35, 0],
  });
  const sharpOpacity = focusAnim.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0.65, 1],
  });

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#131F22' : '#FFFFFF',
          paddingTop: insets.top + 10,
          paddingBottom: insets.bottom + 18,
          paddingLeft: insets.left + 22,
          paddingRight: insets.right + 22,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.topLeftRow}>
          {onBack ? (
            <UniversalButton
              onPress={onBack}
              pressedScale={0.92}
              pressedOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={[styles.backCircle, isDark && styles.backCircleDark]}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path
                  fill="none"
                  stroke={isDark ? '#F8FAFC' : '#0F172A'}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 6l-6 6 6 6"
                />
              </Svg>
            </UniversalButton>
          ) : (
            <View style={styles.backPlaceholder} />
          )}
          {headerLogo ? (
            <View style={styles.headerLogoBox}>
              {showBlurredLayer ? (
                <Animated.Image
                  source={iconSource ?? require('../assets/rivo.png')}
                  blurRadius={16}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                  style={[
                    styles.heroLogo,
                    styles.heroLogoOverlay,
                    styles.headerLogoSize,
                    {
                      opacity: blurredOpacity,
                      transform: [{ scale: logoScale }],
                    },
                  ]}
                  resizeMode="contain"
                />
              ) : null}
              <Animated.Image
                source={iconSource ?? require('../assets/rivo.png')}
                accessibilityLabel={iconLabel ?? 'Rivo'}
                style={[
                  styles.heroLogo,
                  styles.headerLogoSize,
                  {
                    opacity: sharpOpacity,
                    transform: [{ scale: logoScale }],
                  },
                ]}
                resizeMode="contain"
              />
            </View>
          ) : null}
        </View>
        <Text style={[styles.stepText, isDark && styles.mutedDark]}>
          {step} / {totalSteps}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          headerLogo && styles.scrollContentWithHeaderLogo,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {!headerLogo ? (
          <View style={styles.heroIconWrap}>
          {icon ?? (
            <View style={styles.heroLogoBox}>
              {showBlurredLayer ? (
                <Animated.Image
                  source={iconSource ?? require('../assets/rivo.png')}
                  blurRadius={20}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                  style={[
                    styles.heroLogo,
                    styles.heroLogoOverlay,
                    {
                      width: iconSize,
                      height: iconSize,
                      opacity: blurredOpacity,
                      transform: [{ scale: logoScale }],
                    },
                  ]}
                  resizeMode="contain"
                />
              ) : null}
              <Animated.Image
                source={iconSource ?? require('../assets/rivo.png')}
                accessibilityLabel={iconLabel ?? 'Rivo'}
                style={[
                  styles.heroLogo,
                  {
                    width: iconSize,
                    height: iconSize,
                    opacity: sharpOpacity,
                    transform: [{ scale: logoScale }],
                  },
                ]}
                resizeMode="contain"
              />
            </View>
          )}
          </View>
        ) : null}

        <Animated.View
          style={{
            opacity: contentOpacity,
            transform: [{ translateY: contentTranslateY }],
          }}
        >
          <Text style={[styles.title, isDark && styles.titleDark]}>{title}</Text>
          <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
            {subtitle}
          </Text>

          {children ? (
            <View style={styles.cardWrap}>{children}</View>
          ) : showPlaceholder ? (
            <View style={[styles.placeholderCard, isDark && styles.placeholderCardDark]}>
              <View style={styles.placeholderRow}>
                <View style={[styles.dot, { backgroundColor: isDark ? '#0A84FF' : '#007AFF' }]} />
                <Text style={[styles.placeholderText, isDark && styles.titleDark]}>
                  Ready to configure
                </Text>
                <Svg width={15} height={15} viewBox="0 0 24 24">
                  <Path
                    fill="none"
                    stroke={isDark ? '#64748B' : '#94A3B8'}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 6l6 6-6 6"
                  />
                </Svg>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </ScrollView>

      <UniversalButton
        onPress={onNext}
        pressedScale={0.96}
        pressedOpacity={0.88}
        accessibilityRole="button"
        disabled={nextDisabled}
        style={[
          styles.nextButton,
          isDark && styles.nextButtonDark,
          nextDisabled && styles.nextButtonDisabled,
        ]}
      >
        <Text style={styles.nextButtonText}>
          {ctaLabel ?? (step === totalSteps ? 'Get Started' : 'Continue')}
        </Text>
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
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  topLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerLogoBox: {
    width: 48,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  headerLogoSize: {
    width: 78,
    height: 78,
  },
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCircleDark: {
    backgroundColor: '#1B2B30',
  },
  backPlaceholder: {
    width: 38,
    height: 38,
  },
  stepText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8E8E93',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 22,
    paddingBottom: 20,
  },
  scrollContentWithHeaderLogo: {
    paddingTop: 14,
  },
  heroIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  heroLogoBox: {
    width: 116,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLogo: {
    width: 116,
    height: 116,
  },
  heroLogoOverlay: {
    position: 'absolute',
  },
  title: {
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.45,
    color: '#000000',
    textAlign: 'left',
    marginBottom: 8,
  },
  titleDark: {
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    color: '#8E8E93',
    textAlign: 'left',
    marginBottom: 26,
  },
  mutedDark: {
    color: '#94A3B8',
  },
  cardWrap: {
    gap: 16,
  },
  appleCard: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E5EA',
  },
  appleCardDark: {
    borderColor: '#1F3136',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  infoButton: {
    width: 44,
    height: 44,
    marginVertical: -7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTile: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTextWrap: {
    flex: 1,
  },
  infoTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#000000',
  },
  infoDesc: {
    fontSize: 12.5,
    color: '#8E8E93',
    marginTop: 1,
  },
  trailingText: {
    fontSize: 13.5,
    color: '#8E8E93',
    fontWeight: '500',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
    marginLeft: 42,
  },
  dividerDark: {
    backgroundColor: '#1F3136',
  },
  placeholderCard: {
    backgroundColor: '#F2F2F7',
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  placeholderCardDark: {
    backgroundColor: '#1B2B30',
  },
  placeholderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  placeholderText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    color: '#000000',
  },
  skipButton: {
    minHeight: 46,
    marginTop: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#F2F2F7',
  },
  skipButtonDark: {
    backgroundColor: '#1B2B30',
  },
  skipButtonText: {
    color: '#005CBD',
    fontSize: 15,
    fontWeight: '600',
  },
  skipButtonTextDark: {
    color: '#92C5FF',
  },
  nextButton: {
    height: 52,
    flexDirection: 'row',
    gap: 8,
    boxShadow: '0px 3px 8px rgba(0, 55, 120, 0.18)',
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  nextButtonDark: {
    backgroundColor: '#0A84FF',
  },
  nextButtonDisabled: {
    opacity: 0.42,
    boxShadow: 'none',
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
