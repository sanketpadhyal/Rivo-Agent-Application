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
    description: 'Chat with an on-device AI model',
    details: 'Chatting is planned for asking questions, brainstorming, and drafting text. Rivo is designed to run compatible GGUF chat models on your device.',
    color: '#007AFF',
    symbol: 'M7 3.5h10a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5h-5l-5.1 3.6a.75.75 0 0 1-1.2-.61v-3.16A5 5 0 0 1 2 12.5v-4a5 5 0 0 1 5-5Z',
  },
  {
    title: 'On-Device Memory',
    description: 'Keep conversation context on your device',
    details: 'Rivo is designed to keep conversation history and context on your device so the assistant can refer back to earlier chats.',
    color: '#34C759',
    symbol: 'M12 2.2c2.5 1.5 5.2 2.5 8 3v5.3c0 5.5-3.4 9-8 11.3-4.6-2.3-8-5.8-8-11.3V5.2c2.8-.5 5.5-1.5 8-3Zm4.1 7.2a.85.85 0 0 0-1.2 0l-4 4-1.8-1.8a.85.85 0 0 0-1.2 1.2l2.4 2.4a.85.85 0 0 0 1.2 0l4.6-4.6a.85.85 0 0 0 0-1.2Z',
  },
  {
    title: 'Image Recognition',
    description: 'Ask questions about a photo',
    details: 'Image recognition is planned so you can pick a photo and ask Rivo to describe it or help you understand what is in it.',
    color: '#5856D6',
    symbol: 'M12 5c4.9 0 8.7 3.6 10.3 6.2a1.5 1.5 0 0 1 0 1.6C20.7 15.4 16.9 19 12 19s-8.7-3.6-10.3-6.2a1.5 1.5 0 0 1 0-1.6C3.3 8.6 7.1 5 12 5Zm0 2.7a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Zm0 1.8a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
  },
  {
    title: 'Image Generation',
    description: 'Create images from text prompts',
    details: 'Image generation is planned so you can describe an image in words and use that prompt to create a new picture.',
    color: '#E06485',
    symbol: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 13h14l-4.2-5.3-3.2 3.8-2.4-2.7L5 17Zm3-10a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Z',
  },
  {
    title: 'Voice Calls',
    description: 'Talk with Rivo out loud',
    details: 'Voice calls are planned for spoken conversations with Rivo. You will be able to ask questions out loud and hear spoken replies.',
    color: '#008A97',
    symbol: 'M6.4 3.1c.8-.4 1.7-.1 2.1.7l1.8 3.3c.4.7.2 1.5-.4 2l-1.4 1.1a13 13 0 0 0 5.3 5.3l1.1-1.4c.5-.6 1.3-.8 2-.4l3.3 1.8c.8.4 1.1 1.3.7 2.1l-.7 1.5c-.6 1.2-1.9 1.9-3.2 1.7C10 19.7 4.3 14 3.2 7c-.2-1.3.5-2.6 1.7-3.2l1.5-.7Z',
  },
  {
    title: 'Permissions',
    description: 'Storage, microphone, and photos',
    details: 'Storage is used for model files. Microphone access supports voice interactions, and photo access lets you choose images to share with Rivo.',
    color: '#FF9500',
    symbol: 'M12 2a5 5 0 0 1 5 5v2h.5a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-7A2.5 2.5 0 0 1 6.5 9H7V7a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v2h6V7a3 3 0 0 0-3-3Zm0 8.5a1.5 1.5 0 0 0-.75 2.8v1.45a.75.75 0 0 0 1.5 0V15.3a1.5 1.5 0 0 0-.75-2.8Z',
  },
  {
    title: 'Models',
    description: 'Chat, vision, and voice packages',
    details: 'Model packages power chat, image recognition, and voice features. Setup includes separate steps for chat, vision, and voice models.',
    color: '#0A84FF',
    symbol: 'M8 2h2v3h4V2h2v3h1a2 2 0 0 1 2 2v1h3v2h-3v4h3v2h-3v1a2 2 0 0 1-2 2h-1v3h-2v-3h-4v3H8v-3H7a2 2 0 0 1-2-2v-1H2v-2h3v-4H2V8h3V7a2 2 0 0 1 2-2h1V2Zm1 6.5a.5.5 0 0 0-.5.5v6a.5.5 0 0 0 .5.5h6a.5.5 0 0 0 .5-.5V9a.5.5 0 0 0-.5-.5H9Z',
  },
  {
    title: 'About You',
    description: 'Personalize your assistant',
    details: 'Tell Rivo what to call you and share preferences to personalize the assistant during setup.',
    color: '#AF52DE',
    symbol: 'M12 2.5a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5Zm0 11c4.5 0 8 2.8 8 5.8 0 1.1-.9 1.7-2 1.7H6c-1.1 0-2-.6-2-1.7 0-3 3.5-5.8 8-5.8Z',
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
      subtitle="Private, on-device AI built for your phone."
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
