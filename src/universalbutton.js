import React, { useCallback, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

export function UniversalLoader({
  size = 'small',
  color = '#1D9BF0',
  label = 'Loading',
}) {
  const diameter = typeof size === 'number'
    ? size
    : size === 'mini'
      ? 18
      : size === 'large'
        ? 50
        : 30;

  const thickness = typeof size === 'number'
    ? Math.max(2, size * 0.14)
    : size === 'mini'
      ? 2.6
      : size === 'large'
        ? 5.5
        : 4.25;

  const radius = (diameter - thickness) / 2;
  const circumference = Math.PI * 2 * radius;
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const spin = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spin.start();
    return () => spin.stop();
  }, [rotation]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const arcLength = circumference * 0.72;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ width: diameter, height: diameter }}
    >
      <Animated.View
        style={{
          width: diameter,
          height: diameter,
          transform: [{ rotate }],
        }}
      >
        <Svg width={diameter} height={diameter} viewBox={`0 0 ${diameter} ${diameter}`}>
          <Circle
            cx={diameter / 2}
            cy={diameter / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={thickness}
            strokeDasharray={`${arcLength} ${circumference - arcLength}`}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

export default function UniversalButton({
  pressedOpacity = 0.9,
  pressedScale = 0.9,
  onHoverIn,
  onHoverOut,
  onPressIn,
  onPressOut,
  disabled,
  style,
  containerStyle,
  ...props
}) {
  const pressedProgress = useRef(new Animated.Value(0)).current;
  const hovered = useRef(false);
  const pressed = useRef(false);

  const updateMotion = useCallback(() => {
    const pressedNow = pressed.current && !disabled;
    Animated.spring(pressedProgress, {
      toValue: pressedNow ? 1 : hovered.current && !disabled ? -0.12 : 0,
      speed: pressedNow ? 32 : 28,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  }, [disabled, pressedProgress]);

  const handlePressIn = useCallback(
    (event) => {
      pressed.current = true;
      updateMotion();
      onPressIn?.(event);
    },
    [onPressIn, updateMotion],
  );

  const handlePressOut = useCallback(
    (event) => {
      pressed.current = false;
      updateMotion();
      onPressOut?.(event);
    },
    [onPressOut, updateMotion],
  );

  const handleHoverIn = useCallback(
    (event) => {
      hovered.current = true;
      updateMotion();
      onHoverIn?.(event);
    },
    [onHoverIn, updateMotion],
  );

  const handleHoverOut = useCallback(
    (event) => {
      hovered.current = false;
      updateMotion();
      onHoverOut?.(event);
    },
    [onHoverOut, updateMotion],
  );

  const scale = pressedProgress.interpolate({
    inputRange: [-0.12, 0, 1],
    outputRange: [1.015, 1, pressedScale],
  });
  const opacity = pressedProgress.interpolate({
    inputRange: [-0.12, 0, 1],
    outputRange: [1, 1, pressedOpacity],
  });

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale }], opacity }]}>
      <Pressable
        {...props}
        disabled={disabled}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={style}
      />
    </Animated.View>
  );
}
