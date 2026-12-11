import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

export default function UniversalLoader({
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
