import React, { useState } from 'react';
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
    description: 'Ask questions, brainstorm, and draft text',
    details: 'Use text chat to ask follow-up questions, explore ideas, or draft a message. Rivo is designed to run compatible chat models directly on your device.',
    color: '#007AFF',
    symbol: 'M7 3.5h10a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5h-5l-5.1 3.6a.75.75 0 0 1-1.2-.61v-3.16A5 5 0 0 1 2 12.5v-4a5 5 0 0 1 5-5Z',
  },
  {
    title: 'Image Recognition',
    description: 'Ask questions about a photo',
    details: 'Choose a photo and ask Rivo to describe the scene or explain something you can see in it.',
    color: '#5856D6',
    symbol: 'M12 5c4.9 0 8.7 3.6 10.3 6.2a1.5 1.5 0 0 1 0 1.6C20.7 15.4 16.9 19 12 19s-8.7-3.6-10.3-6.2a1.5 1.5 0 0 1 0-1.6C3.3 8.6 7.1 5 12 5Zm0 2.7a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Zm0 1.8a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
  },
  {
    title: 'Image Generation',
    description: 'Create images from text prompts',
    details: 'Describe what you want to see, including the subject and style. Rivo will use your description to generate an image.',
    color: '#E06485',
    symbol: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 13h14l-4.2-5.3-3.2 3.8-2.4-2.7L5 17Zm3-10a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Z',
  },
  {
    title: 'Voice Calls',
    description: 'Talk with Rivo out loud',
    details: 'Start a voice call with Rivo, ask questions out loud, and hear spoken replies.',
    color: '#008A97',
    symbol: 'M6.4 3.1c.8-.4 1.7-.1 2.1.7l1.8 3.3c.4.7.2 1.5-.4 2l-1.4 1.1a13 13 0 0 0 5.3 5.3l1.1-1.4c.5-.6 1.3-.8 2-.4l3.3 1.8c.8.4 1.1 1.3.7 2.1l-.7 1.5c-.6 1.2-1.9 1.9-3.2 1.7C10 19.7 4.3 14 3.2 7c-.2-1.3.5-2.6 1.7-3.2l1.5-.7Z',
  },
];

export default function WhatIsPage(props: SetupPageProps) {
  const [selectedFeature, setSelectedFeature] = useState<(typeof FEATURES)[number] | null>(null);

  const [infoVisible, setInfoVisible] = useState(false);

  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Planned features for Rivo."
    >
      <AppleCard>
        {FEATURES.map((feature, index) => (
          <AppleInfoRow
            key={feature.title}
            showDivider={index < FEATURES.length - 1}
            iconBg={feature.color}
            icon={
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path d={feature.symbol} fill="#FFFFFF" fillRule="evenodd" />
              </Svg>
            }
            title={feature.title}
            description={feature.description}
            onInfoPress={() => {
              setSelectedFeature(feature);
              setInfoVisible(true);
            }}
          />
        ))}
      </AppleCard>
      {selectedFeature ? (
        <FeatureInfoSheet
          visible={infoVisible}
          title={selectedFeature.title}
          details={selectedFeature.details}
          onClose={() => setInfoVisible(false)}
        />
      ) : null}
    </SetupShell>
  );
}
