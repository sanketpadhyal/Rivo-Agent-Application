import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  InteractionManager,
  Platform,
  StyleSheet,
  View,
} from 'react-native';

const TRANSITION_DURATION_MS = 220;
const SUPPORTS_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const FAST_OUT_SLOW_IN = Easing.bezier(0.2, 0, 0, 1);

interface PageTransitionProps<T> {
  items: readonly T[];
  activeIndex: number;
  backgroundColor: string;
  renderPage: (item: T, index: number) => React.ReactNode;
}

function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(Boolean(enabled));
      },
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}

function TransitionPage({
  animateOnMount,
  reduceMotion,
  children,
}: {
  animateOnMount: boolean;
  reduceMotion: boolean;
  children: React.ReactNode;
}) {
  const [transitioning, setTransitioning] = useState(animateOnMount);
  const progress = useRef(new Animated.Value(0)).current;

  useLayoutEffect(() => {
    if (!transitioning) return;
    if (reduceMotion) {
      setTransitioning(false);
      return;
    }

    progress.setValue(0);

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: TRANSITION_DURATION_MS,
      easing: FAST_OUT_SLOW_IN,
      useNativeDriver: !SUPPORTS_BLUR,
    });
    animation.start(({ finished }) => {
      if (finished) setTransitioning(false);
    });
    return () => animation.stop();
  }, [progress, reduceMotion, transitioning]);

  const opacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.72, 1],
  });
  const blur = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });

  return (
    <Animated.View
      style={[
        styles.page,
        transitioning &&
          !reduceMotion && { opacity, filter: SUPPORTS_BLUR ? [{ blur }] : undefined },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export default function PageTransition<T>({
  items,
  activeIndex,
  backgroundColor,
  renderPage,
}: PageTransitionProps<T>) {
  const reduceMotion = useReduceMotion();
  const initialPage = useRef(true);

  useLayoutEffect(() => {
    initialPage.current = false;
  }, []);

  return (
    <View style={[styles.root, { backgroundColor }]}>
      <TransitionPage
        key={activeIndex}
        animateOnMount={!initialPage.current}
        reduceMotion={reduceMotion}
      >
        {renderPage(items[activeIndex], activeIndex)}
      </TransitionPage>
    </View>
  );
}

export function deferAfterTransition(task: () => void): void {
  InteractionManager.runAfterInteractions(task);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  page: {
    flex: 1,
  },
});
