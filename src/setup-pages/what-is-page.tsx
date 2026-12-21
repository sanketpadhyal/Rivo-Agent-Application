import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import FeatureInfoSheet from './feature-info-sheet';
import SetupShell, {
  AppleCard,
  AppleInfoRow,
  type SetupPageProps,
} from './setup-shell';

const FEATURES = [
  {
    title: 'Local AI Chat',
    runtime: 'llama.cpp',
    runtimeIcon: require('../assets/gg.png'),
    description: 'Ask questions, brainstorm, and draft text',
    details: 'Use text chat to ask follow-up questions, explore ideas, or draft a message. Rivo is designed to run compatible chat models directly on your device.',
    color: '#007AFF',
    symbol: 'M5 4.5h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-6.5l-5 3.5v-3.5H5a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3ZM7.5 10.5h.01m4.49 0h.01m4.49 0h.01',
  },
  {
    title: 'Image Recognition',
    runtime: 'llama.cpp',
    runtimeIcon: require('../assets/gg.png'),
    description: 'Ask questions about a photo',
    details: 'Choose a photo and ask Rivo to describe the scene or explain something you can see in it.',
    color: '#5856D6',
    symbol: 'M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3m12-4v3a1 1 0 0 1-1 1h-3M7 12s1.9-3 5-3 5 3 5 3-1.9 3-5 3-5-3-5-3Zm5 0h.01',
  },
  {
    title: 'Image Generation',
    runtime: 'stable-diffusion.cpp',
    runtimeIcon: require('../assets/leejet-avatar.png'),
    description: 'Create images from text prompts',
    details: 'Describe what you want to see, including the subject and style. Rivo will use your description to generate an image.',
    color: '#E06485',
    symbol: 'M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M3 17l4-4 4 4 3-3 5 5m0-17 1.1 2.9L23 6l-2.9 1.1L19 10l-1.1-2.9L15 6l2.9-1.1L19 2Z',
  },
  {
    title: 'Voice Calls',
    runtime: 'whisper.cpp',
    runtimeIcon: require('../assets/gg.png'),
    description: 'Talk with Rivo out loud',
    details: 'Start a voice call with Rivo, ask questions out loud, and hear spoken replies.',
    color: '#008A97',
    symbol: 'M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4',
  },
  {
    title: 'Multiple Model Support',
    description: 'Free, open-source models that run locally',
    details: 'You’ll be able to import compatible, free, open-source models from Hugging Face and switch between them. Once imported, the models run on your device.',
    creditHuggingFace: true,
    color: '#B25924',
    symbol: 'M5 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm2-3v3m4-3v3M7 18v3m4-3v3m-4-9h4m7-3 2-2 2 2m-4 6 2 2 2-2',
  },
];

export default function WhatIsPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const [selectedFeature, setSelectedFeature] = useState<(typeof FEATURES)[number] | null>(null);

  const [infoVisible, setInfoVisible] = useState(false);

  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Features Rivo provides."
    >
      <AppleCard>
        {FEATURES.map((feature, index) => (
          <AppleInfoRow
            key={feature.title}
            showDivider={index < FEATURES.length - 1}
            iconBg={feature.color}
            icon={
              <Svg width={19} height={19} viewBox="0 0 24 24">
                <Path
                  d={feature.symbol}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            }
            title={feature.title}
            description={feature.description}
            onInfoPress={() => {
              setSelectedFeature(feature);
              setInfoVisible(true);
            }}
          >
            {feature.runtime || feature.creditHuggingFace ? (
              <View style={styles.creditRow}>
                <Svg width={24} height={26} viewBox="0 0 24 26" accessible={false}>
                  <Path
                    d="M1 0v7a6 6 0 0 0 6 6h17"
                    fill="none"
                    stroke={isDark ? '#334850' : '#C7C7CC'}
                    strokeWidth={1.5}
                  />
                </Svg>
                <View style={styles.creditIconTile}>
                  <Image
                    source={
                      feature.runtimeIcon ?? require('../assets/hugging-face.png')
                    }
                    style={styles.creditIcon}
                    resizeMode="contain"
                    accessible={false}
                  />
                </View>
                <Text style={[styles.creditText, isDark && styles.creditTextDark]}>
                  {feature.runtime ?? 'Hugging Face'}
                </Text>
              </View>
            ) : null}
          </AppleInfoRow>
        ))}
      </AppleCard>
      {selectedFeature ? (
        <FeatureInfoSheet
          visible={infoVisible}
          title={selectedFeature.title}
          details={selectedFeature.details}
          creditHuggingFace={selectedFeature.creditHuggingFace}
          onClose={() => setInfoVisible(false)}
        />
      ) : null}
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  creditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 14,
    marginTop: -6,
    paddingBottom: 10,
  },
  creditIconTile: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creditIcon: {
    width: 18,
    height: 18,
  },
  creditText: {
    flexShrink: 1,
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '600',
  },
  creditTextDark: {
    color: '#CBD5E1',
  },
});
