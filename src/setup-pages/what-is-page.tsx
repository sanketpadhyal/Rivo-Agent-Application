import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import SetupShell, {
  AppleCard,
  AppleInfoRow,
  type SetupPageProps,
} from './setup-shell';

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
        <AppleInfoRow
          showDivider
          iconBg="#007AFF"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
              />
            </Svg>
          }
          title="Local AI Chat"
          description="GGUF models run directly on-device"
        />
        <AppleInfoRow
          showDivider
          iconBg="#34C759"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
              />
            </Svg>
          }
          title="On-Device Memory"
          description="No chats sent to remote servers"
        />
        <AppleInfoRow
          showDivider
          iconBg="#5856D6"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
              />
              <Circle
                cx={12}
                cy={12}
                r={3}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
              />
            </Svg>
          }
          title="Vision & Voice"
          description="Image understanding and offline speech"
        />
        <AppleInfoRow
          showDivider
          showChevron
          iconBg="#FF9500"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Rect
                x={3}
                y={11}
                width={18}
                height={11}
                rx={2}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
              />
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                d="M7 11V7a5 5 0 0 1 10 0v4"
              />
            </Svg>
          }
          title="Permissions"
          description="Storage, microphone, and photos"
        />
        <AppleInfoRow
          showDivider
          showChevron
          iconBg="#0A84FF"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Rect
                x={4}
                y={4}
                width={16}
                height={16}
                rx={2}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
              />
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                d="M9 9h6v6H9z"
              />
            </Svg>
          }
          title="Models"
          description="Chat, vision, and voice packages"
        />
        <AppleInfoRow
          showChevron
          iconBg="#AF52DE"
          icon={
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
              />
              <Circle
                cx={12}
                cy={7}
                r={4}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2.2}
              />
            </Svg>
          }
          title="About You"
          description="Personalize your assistant"
        />
      </AppleCard>
    </SetupShell>
  );
}
