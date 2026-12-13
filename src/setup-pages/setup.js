import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Platform,
  StyleSheet,
  View,
  useColorScheme,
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

const SHARED_AXIS_EASING = Easing.bezier(0.2, 0, 0, 1);
const SHIFT = 36;

export default function SetupFlow({ profile: initialProfile, onComplete }) {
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
  const enterScale = useRef(new Animated.Value(1.04)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: 280,
        easing: SHARED_AXIS_EASING,
        useNativeDriver: true,
      }),
      Animated.timing(enterScale, {
        toValue: 1,
        duration: 300,
        easing: SHARED_AXIS_EASING,
        useNativeDriver: true,
      }),
    ]).start();
  }, [enterOpacity, enterScale]);

  const runSharedAxis = useCallback(
    (targetIndex, dir) => {
      if (animatingRef.current) return;
      animatingRef.current = true;
      setDirection(dir);
      setNextIndex(targetIndex);
      transition.setValue(0);

      Animated.timing(transition, {
        toValue: 1,
        duration: 280,
        easing: SHARED_AXIS_EASING,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setCurrentIndex(targetIndex);
          setNextIndex(null);
          transition.setValue(0);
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
        runSharedAxis(currentIndex - 1, 'back');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [currentIndex, runSharedAxis]);

  const handleNext = useCallback(() => {
    if (animatingRef.current) return;
    const currentKey = SETUP_PAGE_KEYS[currentIndex];
    const optimisticProfile = { ...profile, [currentKey]: 'done' };
    setProfile(optimisticProfile);
    markSetupPageDone(currentKey, 'done').catch(() => {});

    if (currentIndex >= PAGES.length - 1) {
      onComplete(optimisticProfile);
      return;
    }

    runSharedAxis(currentIndex + 1, 'forward');
  }, [currentIndex, profile, onComplete, runSharedAxis]);

  const handleBack = useCallback(() => {
    if (animatingRef.current || currentIndex <= 0) return;
    runSharedAxis(currentIndex - 1, 'back');
  }, [currentIndex, runSharedAxis]);

  const CurrentPage = PAGES[currentIndex];
  const IncomingPage = nextIndex !== null ? PAGES[nextIndex] : null;
  const isForward = direction === 'forward';

  const outgoingOpacity = transition.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [1, 0, 0],
  });
  const outgoingTranslateX = transition.interpolate({
    inputRange: [0, 1],
    outputRange: [0, isForward ? -SHIFT : SHIFT],
  });

  const incomingOpacity = transition.interpolate({
    inputRange: [0, 0.3, 1],
    outputRange: [0, 0, 1],
  });
  const incomingTranslateX = transition.interpolate({
    inputRange: [0, 1],
    outputRange: [isForward ? SHIFT : -SHIFT, 0],
  });

  return (
    <View style={[styles.root, { backgroundColor: isDark ? '#131F22' : '#FFFFFF' }]}>
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.enterWrap,
          {
            opacity: enterOpacity,
            transform: [{ scale: enterScale }],
          },
        ]}
      >
        <Animated.View
          renderToHardwareTextureAndroid
          style={[
            styles.page,
            {
              opacity: IncomingPage ? outgoingOpacity : 1,
              transform: [{ translateX: IncomingPage ? outgoingTranslateX : 0 }],
            },
          ]}
        >
          <CurrentPage
            profile={profile}
            onNext={handleNext}
            onBack={currentIndex > 0 ? handleBack : undefined}
          />
        </Animated.View>

        {IncomingPage ? (
          <Animated.View
            renderToHardwareTextureAndroid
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
      </Animated.View>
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
});
