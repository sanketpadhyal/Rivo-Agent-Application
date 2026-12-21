import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  InteractionManager,
  StyleSheet,
  View,
} from 'react-native';

export const PAGE_SLIDE_DURATION = 260;
export const PAGE_SLIDE_EASING = Easing.bezier(0.22, 1, 0.36, 1);

interface PageTransitionProps<T> {
  items: readonly T[];
  activeIndex: number;
  backgroundColor: string;
  renderPage: (item: T, index: number) => React.ReactNode;
}

export function useReduceMotion(): boolean {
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
  direction,
  reduceMotion,
  children,
}: {
  animateOnMount: boolean;
  direction: number;
  reduceMotion: boolean;
  children: React.ReactNode;
}) {
  const [transitioning, setTransitioning] = useState(animateOnMount);
  const progress = useRef(new Animated.Value(0)).current;
  const entryDirection = useRef(direction).current;

  useLayoutEffect(() => {
    if (!transitioning) return;
    if (reduceMotion) {
      setTransitioning(false);
      return;
    }

    progress.setValue(0);

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: PAGE_SLIDE_DURATION,
      easing: PAGE_SLIDE_EASING,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) setTransitioning(false);
    });
    return () => animation.stop();
  }, [progress, reduceMotion, transitioning]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [entryDirection * 28, 0],
  });

  return (
    <Animated.View
      style={[
        styles.page,
        transitioning &&
          !reduceMotion && { transform: [{ translateX }] },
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
  const previousIndex = useRef(activeIndex);
  const direction = activeIndex < previousIndex.current ? -1 : 1;
  const animateOnMount = activeIndex !== previousIndex.current;

  useLayoutEffect(() => {
    previousIndex.current = activeIndex;
  }, [activeIndex]);

  return (
    <View style={[styles.root, { backgroundColor }]}>
      <TransitionPage
        key={activeIndex}
        animateOnMount={animateOnMount}
        direction={direction}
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
