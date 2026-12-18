import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH_LENGTH = 28;
const AUTO_CONTINUE_DELAY_MS = 2000;

export default function AllSetScreen({ profile, isActive = true, onContinue }) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';

  const pageOpacity = useRef(new Animated.Value(1)).current;
  const circleScale = useRef(new Animated.Value(0.6)).current;
  const circleOpacity = useRef(new Animated.Value(0)).current;
  const ringScale = useRef(new Animated.Value(0.85)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const checkOffset = useRef(new Animated.Value(CHECK_PATH_LENGTH)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    if (!isActive) return undefined;

    let cancelled = false;
    pageOpacity.setValue(1);
    circleScale.setValue(0.6);
    circleOpacity.setValue(0);
    ringScale.setValue(0.85);
    ringOpacity.setValue(0);
    checkOffset.setValue(CHECK_PATH_LENGTH);
    textOpacity.setValue(0);
    textTranslateY.setValue(12);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(circleOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(circleScale, {
          toValue: 1,
          speed: 18,
          bounciness: 9,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(ringOpacity, {
            toValue: 0.45,
            duration: 160,
            useNativeDriver: true,
          }),
          Animated.parallel([
            Animated.timing(ringScale, {
              toValue: 1.38,
              duration: 460,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(ringOpacity, {
              toValue: 0,
              duration: 460,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
      Animated.parallel([
        Animated.timing(checkOffset, {
          toValue: 0,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateY, {
          toValue: 0,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const timer = setTimeout(() => {
      if (cancelled) return;
      Animated.timing(pageOpacity, {
        toValue: 0,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !cancelled) {
          onContinue?.();
        }
      });
    }, AUTO_CONTINUE_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isActive,
    onContinue,
    pageOpacity,
    circleScale,
    circleOpacity,
    ringScale,
    ringOpacity,
    checkOffset,
    textOpacity,
    textTranslateY,
  ]);

  const firstName = (profile?.name || '').trim().split(' ')[0];
  const greenColor = '#059669';

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: pageOpacity,
          backgroundColor: isDark ? '#131F22' : '#FFFFFF',
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 18,
          paddingLeft: insets.left + 22,
          paddingRight: insets.right + 22,
        },
      ]}
    >
      <View style={styles.topRow}>
        <Image
          source={require('./assets/rivo.png')}
          accessibilityLabel="Rivo"
          style={styles.topLogo}
          resizeMode="contain"
        />
      </View>

      <View style={styles.centerContent}>
        <View style={styles.badgeWrap}>
          <Animated.View
            style={[
              styles.haloRing,
              {
                borderColor: greenColor,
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
            <Svg width={44} height={44} viewBox="0 0 24 24">
              <AnimatedPath
                d="M5 13l4 4L19 7"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={3}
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  topLogo: {
    width: 48,
    height: 48,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 44,
  },
  badgeWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  haloRing: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2.5,
  },
  greenCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  textBlock: {
    alignItems: 'center',
    paddingHorizontal: 12,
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
});
