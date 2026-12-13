import React from 'react';
import Svg, { Path } from 'react-native-svg';
import SetupShell, {
  AppleCard,
  AppleInfoRow,
  type SetupPageProps,
} from './setup-shell';

const FEATURES = [
  {
    title: 'Local AI Chat',
    description: 'GGUF models run directly on-device',
    color: '#007AFF',
    symbol: 'M7 3.5h10a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5h-5l-5.1 3.6a.75.75 0 0 1-1.2-.61v-3.16A5 5 0 0 1 2 12.5v-4a5 5 0 0 1 5-5Z',
  },
  {
    title: 'On-Device Memory',
    description: 'No chats sent to remote servers',
    color: '#34C759',
    symbol: 'M12 2.2c2.5 1.5 5.2 2.5 8 3v5.3c0 5.5-3.4 9-8 11.3-4.6-2.3-8-5.8-8-11.3V5.2c2.8-.5 5.5-1.5 8-3Zm4.1 7.2a.85.85 0 0 0-1.2 0l-4 4-1.8-1.8a.85.85 0 0 0-1.2 1.2l2.4 2.4a.85.85 0 0 0 1.2 0l4.6-4.6a.85.85 0 0 0 0-1.2Z',
  },
  {
    title: 'Vision & Voice',
    description: 'Image understanding and offline speech',
    color: '#5856D6',
    symbol: 'M12 5c4.9 0 8.7 3.6 10.3 6.2a1.5 1.5 0 0 1 0 1.6C20.7 15.4 16.9 19 12 19s-8.7-3.6-10.3-6.2a1.5 1.5 0 0 1 0-1.6C3.3 8.6 7.1 5 12 5Zm0 2.7a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Zm0 1.8a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
  },
  {
    title: 'Permissions',
    description: 'Storage, microphone, and photos',
    color: '#FF9500',
    symbol: 'M12 2a5 5 0 0 1 5 5v2h.5a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-7A2.5 2.5 0 0 1 6.5 9H7V7a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v2h6V7a3 3 0 0 0-3-3Zm0 8.5a1.5 1.5 0 0 0-.75 2.8v1.45a.75.75 0 0 0 1.5 0V15.3a1.5 1.5 0 0 0-.75-2.8Z',
  },
  {
    title: 'Models',
    description: 'Chat, vision, and voice packages',
    color: '#0A84FF',
    symbol: 'M8 2h2v3h4V2h2v3h1a2 2 0 0 1 2 2v1h3v2h-3v4h3v2h-3v1a2 2 0 0 1-2 2h-1v3h-2v-3h-4v3H8v-3H7a2 2 0 0 1-2-2v-1H2v-2h3v-4H2V8h3V7a2 2 0 0 1 2-2h1V2Zm1 6.5a.5.5 0 0 0-.5.5v6a.5.5 0 0 0 .5.5h6a.5.5 0 0 0 .5-.5V9a.5.5 0 0 0-.5-.5H9Z',
  },
  {
    title: 'About You',
    description: 'Personalize your assistant',
    color: '#AF52DE',
    symbol: 'M12 2.5a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5Zm0 11c4.5 0 8 2.8 8 5.8 0 1.1-.9 1.7-2 1.7H6c-1.1 0-2-.6-2-1.7 0-3 3.5-5.8 8-5.8Z',
  },
];

export default function WhatIsPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Private, on-device AI built for your phone."
    >
      <AppleCard>
        {FEATURES.map(({ title, description, color, symbol }, index) => (
          <AppleInfoRow
            key={title}
            showDivider={index < FEATURES.length - 1}
            iconBg={color}
            icon={
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path d={symbol} fill="#FFFFFF" fillRule="evenodd" />
              </Svg>
            }
            title={title}
            description={description}
          />
        ))}
      </AppleCard>
    </SetupShell>
  );
}
