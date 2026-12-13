import React from 'react';
import { StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
}

export default function SetupShell({
  step,
  totalSteps,
  title,
  subtitle,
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
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 20,
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
        },
      ]}
    >
      <View style={styles.topRow}>
        {onBack ? (
          <UniversalButton
            onPress={onBack}
            pressedScale={0.94}
            pressedOpacity={0.7}
            style={styles.backButton}
          >
            <Text style={[styles.backText, isDark && styles.accentDark]}>Back</Text>
          </UniversalButton>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <Text style={[styles.stepText, isDark && styles.mutedDark]}>
          {step} of {totalSteps}
        </Text>
        <View style={styles.backPlaceholder} />
      </View>

      <View style={styles.body}>
        <Text style={[styles.title, isDark && styles.titleDark]}>{title}</Text>
        <Text style={[styles.subtitle, isDark && styles.mutedDark]}>{subtitle}</Text>
      </View>

      <UniversalButton
        onPress={onNext}
        pressedScale={0.96}
        pressedOpacity={0.88}
        style={[styles.nextButton, isDark && styles.nextButtonDark]}
      >
        <Text style={styles.nextButtonText}>
          {step === totalSteps ? 'Finish' : 'Continue'}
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
  },
  backButton: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    minWidth: 52,
  },
  backPlaceholder: {
    minWidth: 52,
  },
  backText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  accentDark: {
    color: '#0A84FF',
  },
  stepText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 10,
  },
  titleDark: {
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 22,
    color: '#64748B',
    textAlign: 'center',
  },
  mutedDark: {
    color: '#94A3B8',
  },
  nextButton: {
    height: 54,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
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
