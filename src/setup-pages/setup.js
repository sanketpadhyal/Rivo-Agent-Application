import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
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

const TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);

export default function SetupFlow({ profile: initialProfile, onComplete }) {
  const { width } = useWindowDimensions();
  const initialIndex = useMemo(() => {
    const pending = getNextPendingSetupIndex(initialProfile);
    return pending === -1 ? 0 : pending;
  }, [initialProfile]);

  const [profile, setProfile] = useState(initialProfile);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [nextIndex, setNextIndex] = useState(null);
  const [direction, setDirection] = useState('forward');
  const animatingRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  const animateTransition = useCallback(
    (targetIndex, dir, updatedProfile) => {
      if (animatingRef.current) return;
      animatingRef.current = true;
      setDirection(dir);
      setNextIndex(targetIndex);
      progress.setValue(0);

      Animated.timing(progress, {
        toValue: 1,
        duration: 380,
        easing: TRANSITION_EASING,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setCurrentIndex(targetIndex);
          setNextIndex(null);
          progress.setValue(0);
          if (updatedProfile) {
            setProfile(updatedProfile);
          }
        }
        animatingRef.current = false;
      });
    },
    [progress],
  );

  const handleNext = useCallback(async () => {
    if (animatingRef.current) return;
    const currentKey = SETUP_PAGE_KEYS[currentIndex];
    const updatedProfile = await markSetupPageDone(currentKey, 'done');
    setProfile(updatedProfile);

    if (currentIndex >= PAGES.length - 1) {
      onComplete(updatedProfile);
      return;
    }

    animateTransition(currentIndex + 1, 'forward', updatedProfile);
  }, [currentIndex, onComplete, animateTransition]);

  const handleBack = useCallback(() => {
    if (animatingRef.current || currentIndex <= 0) return;
    animateTransition(currentIndex - 1, 'back');
  }, [currentIndex, animateTransition]);

  const CurrentPage = PAGES[currentIndex];
  const IncomingPage = nextIndex !== null ? PAGES[nextIndex] : null;

  const isForward = direction === 'forward';
  const currentTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [0, -width * 0.28] : [0, width],
  });
  const currentOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [1, 0.88] : [1, 1],
  });

  const incomingTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [width, 0] : [-width * 0.28, 0],
  });
  const incomingOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [1, 1] : [0.88, 1],
  });

  return (
    <View style={styles.root}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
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
});
