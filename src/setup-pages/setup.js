import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Platform,
  StyleSheet,
  View,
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

const SPRING_CONFIG = {
  damping: 26,
  stiffness: 190,
  mass: 0.9,
  useNativeDriver: true,
};

export default function SetupFlow({ profile: initialProfile, onComplete }) {
  const { width: screenWidth } = useWindowDimensions();
  const initialIndex = useMemo(() => {
    const pending = getNextPendingSetupIndex(initialProfile);
    return pending === -1 ? 0 : pending;
  }, [initialProfile]);

  const [profile, setProfile] = useState(initialProfile);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const screenX = useRef(new Animated.Value(-initialIndex * screenWidth)).current;

  const slideToIndex = useCallback(
    (targetIndex) => {
      setCurrentIndex(targetIndex);
      screenX.stopAnimation();
      Animated.spring(screenX, {
        toValue: -targetIndex * screenWidth,
        ...SPRING_CONFIG,
      }).start();
    },
    [screenX, screenWidth],
  );

  useEffect(() => {
    screenX.setValue(-currentIndex * screenWidth);
  }, [screenWidth]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (currentIndex > 0) {
        slideToIndex(currentIndex - 1);
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [currentIndex, slideToIndex]);

  const handleNext = useCallback(async () => {
    const currentKey = SETUP_PAGE_KEYS[currentIndex];
    const updatedProfile = await markSetupPageDone(currentKey, 'done');
    setProfile(updatedProfile);

    if (currentIndex >= PAGES.length - 1) {
      onComplete(updatedProfile);
      return;
    }

    slideToIndex(currentIndex + 1);
  }, [currentIndex, onComplete, slideToIndex]);

  const handleBack = useCallback(() => {
    if (currentIndex <= 0) return;
    slideToIndex(currentIndex - 1);
  }, [currentIndex, slideToIndex]);

  return (
    <View style={styles.root}>
      <Animated.View
        style={[
          styles.sliderContainer,
          {
            width: screenWidth * PAGES.length,
            transform: [{ translateX: screenX }],
          },
        ]}
      >
        {PAGES.map((PageComponent, index) => (
          <View
            key={SETUP_PAGE_KEYS[index]}
            style={[styles.screenWrapper, { width: screenWidth }]}
          >
            <PageComponent
              profile={profile}
              onNext={handleNext}
              onBack={index > 0 ? handleBack : undefined}
            />
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  sliderContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  screenWrapper: {
    height: '100%',
  },
});
