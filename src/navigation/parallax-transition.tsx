import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  InteractionManager,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

const TRANSITION_DURATION_MS = 280;
const FAST_OUT_SLOW_IN = Easing.bezier(0.2, 0, 0, 1);

export interface ParallaxSlideControllerProps<T> {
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

export default function ParallaxSlideView<T>({
  items,
  activeIndex,
  backgroundColor,
  renderPage,
}: ParallaxSlideControllerProps<T>) {
  const { width: screenWidth } = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  const [settledIndex, setSettledIndex] = useState(activeIndex);
  const [incomingIndex, setIncomingIndex] = useState<number | null>(null);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');

  const progress = useRef(new Animated.Value(0)).current;
  const animatingRef = useRef(false);

  const startTransition = useCallback(
    (targetIndex: number) => {
      if (targetIndex === settledIndex) return;
      if (reduceMotion) {
        setSettledIndex(targetIndex);
        setIncomingIndex(null);
        progress.setValue(0);
        return;
      }

      if (animatingRef.current) return;
      animatingRef.current = true;
      setDirection(targetIndex > settledIndex ? 'forward' : 'back');
      setIncomingIndex(targetIndex);
      progress.setValue(0);

      Animated.timing(progress, {
        toValue: 1,
        duration: TRANSITION_DURATION_MS,
        easing: FAST_OUT_SLOW_IN,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setSettledIndex(targetIndex);
          setIncomingIndex(null);
          progress.setValue(0);
        }
        animatingRef.current = false;
      });
    },
    [settledIndex, reduceMotion, progress],
  );

  useEffect(() => {
    if (activeIndex !== settledIndex && !animatingRef.current) {
      startTransition(activeIndex);
    }
  }, [activeIndex, settledIndex, startTransition]);

  const isForward = direction === 'forward';
  const currentTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [0, -screenWidth * 0.3] : [0, screenWidth],
  });
  const incomingTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: isForward ? [screenWidth, 0] : [-screenWidth * 0.3, 0],
  });

  return (
    <View style={[styles.root, { backgroundColor }]}>
      {incomingIndex !== null && !isForward ? (
        <Animated.View
          renderToHardwareTextureAndroid
          style={[
            styles.page,
            { backgroundColor, transform: [{ translateX: incomingTranslateX }] },
          ]}
        >
          {renderPage(items[incomingIndex], incomingIndex)}
        </Animated.View>
      ) : null}

      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.page,
          {
            backgroundColor,
            transform: [
              { translateX: incomingIndex !== null ? currentTranslateX : 0 },
            ],
          },
        ]}
      >
        {renderPage(items[settledIndex], settledIndex)}
      </Animated.View>

      {incomingIndex !== null && isForward ? (
        <Animated.View
          renderToHardwareTextureAndroid
          style={[
            styles.page,
            { backgroundColor, transform: [{ translateX: incomingTranslateX }] },
          ]}
        >
          {renderPage(items[incomingIndex], incomingIndex)}
        </Animated.View>
      ) : null}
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
    ...StyleSheet.absoluteFill,
  },
});
