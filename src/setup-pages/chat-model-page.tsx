import React from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function ChatModelPage(props: SetupPageProps) {
  const { height } = useWindowDimensions();
  const illustrationHeight = Math.min(310, Math.max(190, Math.round(height * 0.35)));
  const illustrationWidth = Math.round(illustrationHeight * (642 / 966));

  return (
    <SetupShell
      {...props}
      step={3}
      totalSteps={6}
      showPlaceholder={false}
      title="Chat Model"
      subtitle="Choose a local chat model for your device."
      iconSource={require('../assets/setup-icons/chat-model.png')}
      iconLabel="Chat Model"
      iconSize={72}
    >
      <View style={styles.illustrationWrap}>
        <Image
          source={require('../assets/illustration.png')}
          accessibilityLabel="Supported local AI models"
          style={{ width: illustrationWidth, height: illustrationHeight }}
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
    marginTop: 22,
  },
});
