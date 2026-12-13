import React from 'react';
import { ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import type { LocalUserProfile } from './user-profile';

export interface SetupPageProps {
  profile: LocalUserProfile;
  onNext: () => void;
  onBack?: () => void;
}

interface SetupShellProps extends SetupPageProps {
  step: number;
  totalSteps: number;
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  ctaLabel?: string;
}

export default function SetupShell({
  step,
  totalSteps,
  title,
  subtitle,
  icon,
  children,
  ctaLabel,
  onNext,
  onBack,
}: SetupShellProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';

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
        <Text style={[styles.stepText, isDark && styles.mutedDark]}>
          {step} / {totalSteps}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroIconWrap}>
          {icon ?? (
            <Svg width={50} height={50} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke={isDark ? '#0A84FF' : '#007AFF'}
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 3l2.4 5.2L20 9.3l-4 3.9.9 5.5L12 16.1l-4.9 2.6.9-5.5-4-3.9 5.6-1.1L12 3z"
              />
            </Svg>
          )}
        </View>

        <Text style={[styles.title, isDark && styles.titleDark]}>{title}</Text>
        <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
          {subtitle}
        </Text>

        {children ? (
          <View style={styles.cardWrap}>{children}</View>
        ) : (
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
        )}
      </ScrollView>

      <UniversalButton
        onPress={onNext}
        pressedScale={0.96}
        pressedOpacity={0.88}
        style={[styles.nextButton, isDark && styles.nextButtonDark]}
      >
        <Text style={styles.nextButtonText}>
          {ctaLabel ?? (step === totalSteps ? 'Get Started' : 'Continue')}
        </Text>
      </UniversalButton>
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
  heroIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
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
    gap: 14,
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
  nextButton: {
    height: 52,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  nextButtonDark: {
    backgroundColor: '#0A84FF',
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
