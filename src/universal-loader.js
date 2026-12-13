import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const CIRCLE_A = [
  12, 8, 14.21, 8, 16, 9.79, 16, 12, 16, 14.21, 14.21, 16, 12, 16, 9.79, 16, 8,
  14.21, 8, 12, 8, 9.79, 9.79, 8, 12, 8,
];

const INFINITY = [
  12, 12, 14, 8.5, 19, 8.5, 19, 12, 19, 15.5, 14, 15.5, 12, 12, 10, 8.5, 5, 8.5,
  5, 12, 5, 15.5, 10, 15.5, 12, 12,
];

const CIRCLE_B = [
  12, 16, 14.21, 16, 16, 14.21, 16, 12, 16, 9.79, 14.21, 8, 12, 8, 9.79, 8, 8,
  9.79, 8, 12, 8, 14.21, 9.79, 16, 12, 16,
];

const KEYFRAMES = [CIRCLE_A, INFINITY, CIRCLE_B, INFINITY, CIRCLE_A];

function buildPath(pts) {
  return (
    `M ${pts[0]} ${pts[1]} ` +
    `C ${pts[2]} ${pts[3]} ${pts[4]} ${pts[5]} ${pts[6]} ${pts[7]} ` +
    `C ${pts[8]} ${pts[9]} ${pts[10]} ${pts[11]} ${pts[12]} ${pts[13]} ` +
    `C ${pts[14]} ${pts[15]} ${pts[16]} ${pts[17]} ${pts[18]} ${pts[19]} ` +
    `C ${pts[20]} ${pts[21]} ${pts[22]} ${pts[23]} ${pts[24]} ${pts[25]} Z`
  );
}

function interpolatePath(t) {
  const scaled = Math.max(0, Math.min(1, t)) * 4;
  const idx = Math.min(3, Math.floor(scaled));
  const localT = Easing.inOut(Easing.ease)(scaled - idx);
  const from = KEYFRAMES[idx];
  const to = KEYFRAMES[idx + 1];
  const pts = new Array(26);
  for (let i = 0; i < 26; i++) {
    pts[i] = (from[i] + (to[i] - from[i]) * localT).toFixed(2);
  }
  return buildPath(pts);
}

const INITIAL_PATH = buildPath(CIRCLE_A);

export function MorphingInfinity({
  size = 24,
  color = '#1D9BF0',
  label = 'Loading',
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const pathRef = useRef(null);

  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      pathRef.current?.setNativeProps({ d: interpolatePath(value) });
    });

    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 5000,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    );
    loop.start();

    return () => {
      progress.removeListener(id);
      loop.stop();
    };
  }, [progress]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          ref={pathRef}
          d={INITIAL_PATH}
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export default function UniversalLoader({
  size = 'small',
  color = '#1D9BF0',
  label = 'Loading',
}) {
  const diameter =
    typeof size === 'number'
      ? size
      : size === 'mini'
        ? 22
        : size === 'large'
          ? 52
          : 32;

  return <MorphingInfinity size={diameter} color={color} label={label} />;
}
