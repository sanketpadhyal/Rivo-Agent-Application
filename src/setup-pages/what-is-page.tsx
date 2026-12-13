import React from 'react';
import { StyleSheet, Text, useColorScheme } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import SetupShell, {
  AppleCard,
  AppleInfoRow,
  type SetupPageProps,
} from './setup-shell';

export default function WhatIsPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';

  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Private, on-device AI built for your phone."
    >
      <Text style={[styles.sectionLabel, isDark && styles.sectionLabelDark]}>
        FEATURES
      </Text>
      <AppleCard>
        <AppleInfoRow
          showDivider
          iconBg="#007AFF"
          trailingText="Offline"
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
          trailingText="Private"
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
          iconBg="#5856D6"
          trailingText="Local"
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
      </AppleCard>

      <Text style={[styles.sectionLabel, isDark && styles.sectionLabelDark]}>
        SETUP STEPS
      </Text>
      <AppleCard>
        <AppleInfoRow
          showDivider
          showChevron
          iconBg="#FF9500"
          trailingText="Step 2"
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
          trailingText="Steps 3–5"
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
          trailingText="Step 6"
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

const styles = StyleSheet.create({
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: '#8E8E93',
    marginBottom: -10,
  },
  sectionLabelDark: {
    color: '#64748B',
  },
});
