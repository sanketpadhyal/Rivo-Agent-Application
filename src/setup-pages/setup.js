import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, useColorScheme } from 'react-native';
import PageTransition, {
  deferAfterTransition,
} from '../navigation/page-transition';
import AboutYouPage from './about-you-page';
import ChatModelPage from './chat-model-page';
import ImageGeneratorPage from './image-generator-page';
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
  ImageGeneratorPage,
  AboutYouPage,
];

const TAP_COOLDOWN_MS = 320;

export default function SetupFlow({ profile: initialProfile, onComplete }) {
  const isDark = useColorScheme() === 'dark';
  const initialIndex = useMemo(() => {
    const pending = getNextPendingSetupIndex(initialProfile);
    return pending === -1 ? 0 : pending;
  }, [initialProfile]);

  const [profile, setProfile] = useState(initialProfile);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const lastNavTimeRef = useRef(0);

  const canNavigate = useCallback(() => {
    const now = Date.now();
    if (now - lastNavTimeRef.current < TAP_COOLDOWN_MS) return false;
    lastNavTimeRef.current = now;
    return true;
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeIndex > 0) {
        if (canNavigate()) {
          setActiveIndex((prev) => Math.max(0, prev - 1));
        }
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [activeIndex, canNavigate]);

  const advance = useCallback((status) => {
    if (!canNavigate()) return;
    const currentKey = SETUP_PAGE_KEYS[activeIndex];
    const optimisticProfile = { ...profile, [currentKey]: status };
    setProfile(optimisticProfile);

    deferAfterTransition(() => {
      markSetupPageDone(currentKey, status).catch(() => {});
    });

    if (activeIndex >= PAGES.length - 1) {
      onComplete(optimisticProfile);
      return;
    }

    setActiveIndex((prev) => Math.min(PAGES.length - 1, prev + 1));
  }, [activeIndex, profile, onComplete, canNavigate]);

  const handleBack = useCallback(() => {
    if (activeIndex <= 0 || !canNavigate()) return;
    setActiveIndex((prev) => Math.max(0, prev - 1));
  }, [activeIndex, canNavigate]);

  const backgroundColor = isDark ? '#131F22' : '#FFFFFF';

  return (
    <PageTransition
      items={PAGES}
      activeIndex={activeIndex}
      backgroundColor={backgroundColor}
      renderPage={(PageComponent, index) => (
        <PageComponent
          profile={profile}
          isActive={index === activeIndex}
          onNext={() => advance('done')}
          onSkip={PageComponent === ChatModelPage ? () => advance('skipped') : undefined}
          onBack={index > 0 ? handleBack : undefined}
        />
      )}
    />
  );
}
