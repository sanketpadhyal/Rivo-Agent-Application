import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton, { UniversalLoader } from '../universalbutton';
import LegalSheet, { type LegalDocType } from './legal-sheet';

export interface AuthScreenProps {
  onGooglePress?: () => void | Promise<void>;
}

function GoogleIcon({ size = 20 }: { size?: number }) {
  return (
    <View style={styles.googleBadge}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
        />
        <Path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
        />
        <Path
          fill="#FBBC05"
          d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
        />
        <Path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
        />
      </Svg>
    </View>
  );
}

export default function AuthScreen({ onGooglePress }: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [legalSheet, setLegalSheet] = useState<{ visible: boolean; tab: LegalDocType }>({
    visible: false,
    tab: 'terms',
  });

  const checkProgress = useRef(new Animated.Value(0)).current;
  const boxScale = useRef(new Animated.Value(1)).current;
  const buttonColorProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(checkProgress, {
        toValue: accepted ? 1 : 0,
        damping: 18,
        stiffness: 280,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(boxScale, {
          toValue: 0.85,
          duration: 75,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(boxScale, {
          toValue: 1,
          damping: 12,
          stiffness: 320,
          mass: 0.6,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(buttonColorProgress, {
        toValue: accepted && !submitting ? 1 : 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [accepted, submitting, checkProgress, boxScale, buttonColorProgress]);

  const checkScale = checkProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 1],
  });
  const animatedButtonBg = buttonColorProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [isDark ? '#1E3A5F' : '#96C7F6', '#1877F2'],
  });

  const openLegalSheet = (tab: LegalDocType) => {
    setLegalSheet({ visible: true, tab });
  };

  const closeLegalSheet = () => {
    setLegalSheet((prev) => ({ ...prev, visible: false }));
  };

  const handleAcceptLegal = () => {
    setAccepted(true);
    closeLegalSheet();
  };

  const canContinue = accepted && !submitting;

  const handleGooglePress = async () => {
    if (!canContinue || !onGooglePress) return;
    setSubmitting(true);
    try {
      await onGooglePress();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#131F22' : '#FFFFFF',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
        },
      ]}
    >
      <View style={styles.logoWrap}>
        <Image
          source={require('../assets/rivo.png')}
          accessibilityLabel="Rivo"
          style={styles.logo}
          resizeMode="contain"
        />
      </View>

      <View style={styles.content}>
        <Text style={[styles.title, isDark && styles.titleDark]}>
          Log in or create an account
        </Text>

        <View style={styles.permissionRow}>
          <Pressable
            onPress={() => setAccepted((prev) => !prev)}
            disabled={submitting}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: accepted }}
            hitSlop={8}
          >
            <Animated.View
              style={[
                styles.checkbox,
                isDark && styles.checkboxDark,
                accepted && styles.checkboxChecked,
                { transform: [{ scale: boxScale }] },
              ]}
            >
              <Animated.View
                style={{
                  opacity: checkProgress,
                  transform: [{ scale: checkScale }],
                }}
              >
                <Svg width={13} height={13} viewBox="0 0 24 24">
                  <Path
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                </Svg>
              </Animated.View>
            </Animated.View>
          </Pressable>
          <Text style={[styles.permissionText, isDark && styles.permissionTextDark]}>
            <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
              I agree to the{' '}
            </Text>
            <Text
              onPress={() => openLegalSheet('terms')}
              style={[styles.permissionLink, isDark && styles.permissionLinkDark]}
            >
              Terms of Service
            </Text>
            <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
              {' & '}
            </Text>
            <Text
              onPress={() => openLegalSheet('privacy')}
              style={[styles.permissionLink, isDark && styles.permissionLinkDark]}
            >
              Privacy Policy
            </Text>
            <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
              {' and grant permission to access my basic Google profile to sign in.'}
            </Text>
          </Text>
        </View>

        <UniversalButton
          onPress={handleGooglePress}
          disabled={!canContinue}
          pressedScale={0.96}
          pressedOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
        >
          <Animated.View
            style={[styles.googleButton, { backgroundColor: animatedButtonBg }]}
          >
            {submitting ? (
              <UniversalLoader size="mini" color="#FFFFFF" label="Signing in" />
            ) : (
              <View style={styles.buttonInner}>
                <GoogleIcon size={18} />
                <Text
                  style={[
                    styles.googleButtonText,
                    isDark && !canContinue && styles.googleButtonTextMutedDark,
                  ]}
                >
                  Continue with Google
                </Text>
              </View>
            )}
          </Animated.View>
        </UniversalButton>
      </View>

      <View style={styles.bottomFooter}>
        <UniversalButton
          onPress={() =>
            Linking.openURL('https://github.com/sanketpadhyal/Rivo-Agent-Application')
          }
          pressedScale={0.96}
          pressedOpacity={0.75}
          accessibilityRole="link"
          accessibilityLabel="View on GitHub"
          style={[styles.footerApplePill, isDark && styles.footerApplePillDark]}
        >
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path
              fill={isDark ? '#E2E8F0' : '#1E293B'}
              d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.38 7.86 10.9.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.58.23 2.75.11 3.04.73.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
            />
          </Svg>
          <Text style={[styles.footerAppleText, isDark && styles.footerAppleTextDark]}>
            View on GitHub
          </Text>
          <Svg width={12} height={12} viewBox="0 0 24 24">
            <Path
              fill="none"
              stroke={isDark ? '#94A3B8' : '#64748B'}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M7 17L17 7M9 7h8v8"
            />
          </Svg>
        </UniversalButton>
      </View>

      <LegalSheet
        visible={legalSheet.visible}
        initialTab={legalSheet.tab}
        onClose={closeLegalSheet}
        onAccept={handleAcceptLegal}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  logoWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 24,
  },
  logo: {
    width: 156,
    height: 156,
  },
  content: {
    flex: 1.1,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 22,
  },
  titleDark: {
    color: '#F8FAFC',
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 4,
    marginBottom: 22,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.8,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxDark: {
    borderColor: '#334850',
    backgroundColor: '#1B2B30',
  },
  checkboxChecked: {
    borderColor: '#1877F2',
    backgroundColor: '#1877F2',
  },
  permissionText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#475569',
    fontWeight: '500',
  },
  permissionTextDark: {
    color: '#94A3B8',
  },
  permissionLink: {
    color: '#1877F2',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  permissionLinkDark: {
    color: '#4DA3FF',
  },
  googleButton: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  googleButtonEnabled: {
    backgroundColor: '#1877F2',
  },
  googleButtonDisabled: {
    backgroundColor: '#96C7F6',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  googleButtonTextMutedDark: {
    color: 'rgba(255, 255, 255, 0.65)',
  },
  bottomFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 22,
  },
  footerApplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15, 23, 42, 0.10)',
  },
  footerApplePillDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  footerAppleText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
    letterSpacing: -0.1,
  },
  footerAppleTextDark: {
    color: '#E2E8F0',
  },
});
