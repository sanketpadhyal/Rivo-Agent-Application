import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from './universalbutton';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH_LENGTH = 72;

export default function AllSetScreen({ profile, isActive = true, onContinue }) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';

  const circleScale = useRef(new Animated.Value(0.5)).current;
  const circleOpacity = useRef(new Animated.Value(0)).current;
  const ringScale = useRef(new Animated.Value(0.7)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const checkOffset = useRef(new Animated.Value(CHECK_PATH_LENGTH)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    if (!isActive) return;

    circleScale.setValue(0.5);
    circleOpacity.setValue(0);
    ringScale.setValue(0.7);
    ringOpacity.setValue(0);
    checkOffset.setValue(CHECK_PATH_LENGTH);
    textOpacity.setValue(0);
    textTranslateY.setValue(14);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(circleOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(circleScale, {
          toValue: 1,
          speed: 16,
          bounciness: 10,
          useNativeDriver: true,
        }),
        Animated.timing(ringOpacity, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }),
        Animated.spring(ringScale, {
          toValue: 1,
          speed: 12,
          bounciness: 6,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(checkOffset, {
          toValue: 0,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateY, {
          toValue: 0,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [
    isActive,
    circleScale,
    circleOpacity,
    ringScale,
    ringOpacity,
    checkOffset,
    textOpacity,
    textTranslateY,
  ]);

  const firstName = (profile?.name || '').trim().split(' ')[0];
  const greenColor = isDark ? '#30D158' : '#34C759';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#131F22' : '#FFFFFF',
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 18,
          paddingLeft: insets.left + 22,
          paddingRight: insets.right + 22,
        },
      ]}
    >
      <View style={styles.centerContent}>
        <View style={styles.badgeWrap}>
          <Animated.View
            style={[
              styles.haloRing,
              {
                backgroundColor: isDark
                  ? 'rgba(48, 209, 88, 0.14)'
                  : 'rgba(52, 199, 89, 0.14)',
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.greenCircle,
              {
                backgroundColor: greenColor,
                opacity: circleOpacity,
                transform: [{ scale: circleScale }],
              },
            ]}
          >
            <Svg width={56} height={56} viewBox="0 0 96 96">
              <AnimatedPath
                d="M25 50 L41 66 L71 33"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={8.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={CHECK_PATH_LENGTH}
                strokeDashoffset={checkOffset}
              />
            </Svg>
          </Animated.View>
        </View>

        <Animated.View
          style={[
            styles.textBlock,
            {
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            },
          ]}
        >
          <View
            style={[
              styles.statusPill,
              isDark ? styles.statusPillDark : styles.statusPillLight,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                { color: isDark ? '#30D158' : '#248A3D' },
              ]}
            >
              Setup Done
            </Text>
          </View>

          <Text style={[styles.title, isDark && styles.titleDark]}>
            You're All Set
          </Text>

          <Text style={[styles.subtitle, isDark && styles.subtitleDark]}>
            {firstName
              ? `Welcome, ${firstName}. Rivo is configured and ready for fast, private AI on your device.`
              : 'Rivo is configured and ready for fast, private AI on your device.'}
          </Text>
        </Animated.View>
      </View>

      <UniversalButton
        onPress={onContinue}
        pressedScale={0.96}
        pressedOpacity={0.88}
        accessibilityRole="button"
        accessibilityLabel="Continue"
        style={[styles.continueButton, isDark && styles.continueButtonDark]}
      >
        <Text style={styles.continueButtonText}>Continue</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 24,
  },
  badgeWrap: {
    width: 132,
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  haloRing: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
  },
  greenCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#34C759',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  textBlock: {
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 14,
  },
  statusPillLight: {
    backgroundColor: 'rgba(52, 199, 89, 0.14)',
  },
  statusPillDark: {
    backgroundColor: 'rgba(48, 209, 88, 0.16)',
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    color: '#000000',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 10,
  },
  titleDark: {
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 23,
    color: '#6E6E73',
    textAlign: 'center',
    maxWidth: 310,
  },
  subtitleDark: {
    color: '#94A3B8',
  },
  continueButton: {
    height: 54,
    borderRadius: 999,
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#007AFF',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  continueButtonDark: {
    backgroundColor: '#0A84FF',
    shadowOpacity: 0.28,
  },
  continueButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
