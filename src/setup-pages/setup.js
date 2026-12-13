import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Platform,
  StyleSheet,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import AboutYouPage from './about-you-page';
import ChatModelPage from './chat-model-page';
import ImageRecognisationPage from './image-recognisation-page';
import PermissionPage from './permission-page';
import {
  SETUP_PAGE_KEYS,
  getNextPendingSetupIndex,
  markSetupPageDone,
} from './user-profile';
import VoiceModelPage from './voice-model-page';
import WhatIsPage from './what-is-page';

const PAGES = [
  WhatIsPage,
  PermissionPage,
  ChatModelPage,
  ImageRecognisationPage,
  VoiceModelPage,
  AboutYouPage,
];

const PUSH_EASING = Easing.bezier(0.22, 1, 0.36, 1);

export default function SetupFlow({ profile: initialProfile, onComplete }) {
  const { width: screenWidth } = useWindowDimensions();
  const isDark = useColorScheme() === 'dark';
  const initialIndex = useMemo(() => {
    const pending = getNextPendingSetupIndex(initialProfile);
    return pending === -1 ? 0 : pending;
  }, [initialProfile]);

  const [profile, setProfile] = useState(initialProfile);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [nextIndex, setNextIndex] = useState(null);
  const [direction, setDirection] = useState('forward');
  const animatingRef = useRef(false);
  const transition = useRef(new Animated.Value(0)).current;

  const enterOpacity = useRef(new Animated.Value(0)).current;
  const enterScale = useRef(new Animated.Value(1.05)).current;
  const enterY = useRef(new Animated.Value(12)).current;
  const veilOpacity = useRef(new Animated.Value(1)).current;
  const [showVeil, setShowVeil] = useState(true);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: 400,
        easing: PUSH_EASING,
        useNativeDriver: true,
      }),
      Animated.timing(enterY, {
        toValue: 0,
        duration: 420,
        easing: PUSH_EASING,
        useNativeDriver: true,
      }),
      Animated.spring(enterScale, {
        toValue: 1,
        damping: 24,
        stiffness: 210,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.timing(veilOpacity, {
        toValue: 0,
        duration: 440,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) setShowVeil(false);
    });
  }, [enterOpacity, enterScale, enterY, veilOpacity]);

  const animateTo = useCallback(
    (targetIndex, dir, updatedProfile) => {
      if (animatingRef.current) return;
      animatingRef.current = true;
      setDirection(dir);
      setNextIndex(targetIndex);
      transition.setValue(0);

      Animated.timing(transition, {
        toValue: 1,
        duration: 360,
        easing: PUSH_EASING,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setCurrentIndex(targetIndex);
          setNextIndex(null);
          transition.setValue(0);
          if (updatedProfile) {
            setProfile(updatedProfile);
          }
        }
        animatingRef.current = false;
      });
    },
    [transition],
  );

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (animatingRef.current) return true;
      if (currentIndex > 0) {
        animateTo(currentIndex - 1, 'back');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [currentIndex, animateTo]);

  const handleNext = useCallback(async () => {
    if (animatingRef.current) return;
    const currentKey = SETUP_PAGE_KEYS[currentIndex];
    const updatedProfile = await markSetupPageDone(currentKey, 'done');
    setProfile(updatedProfile);

    if (currentIndex >= PAGES.length - 1) {
      onComplete(updatedProfile);
      return;
    }

    animateTo(currentIndex + 1, 'forward', updatedProfile);
  }, [currentIndex, onComplete, animateTo]);

  const handleBack = useCallback(() => {
    if (animatingRef.current || currentIndex <= 0) return;
    animateTo(currentIndex - 1, 'back');
  }, [currentIndex, animateTo]);

  const CurrentPage = PAGES[currentIndex];
  const IncomingPage = nextIndex !== null ? PAGES[nextIndex] : null;
  const isForward = direction === 'forward';

  const currentTranslateX = transition.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [0, -screenWidth * 0.28] : [0, screenWidth],
  });
  const currentOpacity = transition.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [1, 0.86] : [1, 1],
  });

  const incomingTranslateX = transition.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [screenWidth, 0] : [-screenWidth * 0.28, 0],
  });
  const incomingOpacity = transition.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [1, 1] : [0.86, 1],
  });

  return (
    <View style={[styles.root, { backgroundColor: isDark ? '#131F22' : '#FFFFFF' }]}>
      <Animated.View
        style={[
          styles.enterWrap,
          {
            opacity: enterOpacity,
            transform: [{ scale: enterScale }, { translateY: enterY }],
          },
        ]}
      >
        {IncomingPage && !isForward ? (
          <Animated.View
            style={[
              styles.page,
              {
                opacity: incomingOpacity,
                transform: [{ translateX: incomingTranslateX }],
              },
            ]}
          >
            <IncomingPage
              profile={profile}
              onNext={handleNext}
              onBack={nextIndex > 0 ? handleBack : undefined}
            />
          </Animated.View>
        ) : null}

        <Animated.View
          style={[
            styles.page,
            !isForward && IncomingPage ? styles.topCardShadow : null,
            {
              opacity: currentOpacity,
              transform: [{ translateX: currentTranslateX }],
            },
          ]}
        >
          <CurrentPage
            profile={profile}
            onNext={handleNext}
            onBack={currentIndex > 0 ? handleBack : undefined}
          />
        </Animated.View>

        {IncomingPage && isForward ? (
          <Animated.View
            style={[
              styles.page,
              styles.topCardShadow,
              {
                opacity: incomingOpacity,
                transform: [{ translateX: incomingTranslateX }],
              },
            ]}
          >
            <IncomingPage
              profile={profile}
              onNext={handleNext}
              onBack={nextIndex > 0 ? handleBack : undefined}
            />
          </Animated.View>
        ) : null}
      </Animated.View>

      {showVeil ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.frostedVeil,
            {
              backgroundColor: isDark
                ? 'rgba(19, 31, 34, 0.86)'
                : 'rgba(255, 255, 255, 0.88)',
              opacity: veilOpacity,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  enterWrap: {
    flex: 1,
  },
  page: {
    ...StyleSheet.absoluteFill,
  },
  topCardShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 12,
  },
  frostedVeil: {
    ...StyleSheet.absoluteFill,
  },
});
