import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function ChatModelPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={3}
      totalSteps={6}
      showPlaceholder={false}
      title="Chat Model"
      subtitle="Choose a local chat model for your device."
      icon={
        <Svg width={116} height={116} viewBox="0 0 58 58" accessible={false}>
          <Rect x={11} y={11} width={36} height={36} rx={8.5} fill="#4F46E5" />
          <Path
            d="M22 21h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6l-6 4v-4h-2a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3Zm2.5 7h.01m4.49 0h.01m4.49 0h.01"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      }
    >
      <View style={styles.illustrationWrap}>
        <Image
          source={require('../assets/illustration.png')}
          accessibilityLabel="Supported local AI models"
          style={styles.illustration}
          resizeMode="contain"
        />
      </View>
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  illustrationWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 8,
  },
  illustration: {
    width: '100%',
    maxWidth: 260,
    aspectRatio: 642 / 966,
  },
});
