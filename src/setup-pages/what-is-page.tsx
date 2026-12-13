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
  const accent = isDark ? '#0A84FF' : '#007AFF';

  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Your private, local-first AI assistant built to run directly on your phone."
    >
      <Text style={[styles.sectionLabel, isDark && styles.sectionLabelDark]}>
        WHAT RIVO DOES
      </Text>
      <AppleCard>
        <AppleInfoRow
          showDivider
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
              />
            </Svg>
          }
          title="Offline AI Chat"
          description="Run compact GGUF models on-device with zero internet required."
        />
        <AppleInfoRow
          showDivider
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
              />
            </Svg>
          }
          title="100% Private & Local"
          description="Chats, local memory, and files stay strictly on your phone."
        />
        <AppleInfoRow
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
              />
              <Circle
                cx={12}
                cy={12}
                r={3}
                fill="none"
                stroke={accent}
                strokeWidth={2}
              />
            </Svg>
          }
          title="Vision & Voice Ready"
          description="Understand images and talk naturally offline."
        />
      </AppleCard>

      <Text style={[styles.sectionLabel, isDark && styles.sectionLabelDark]}>
        QUICK SETUP STEPS
      </Text>
      <AppleCard>
        <AppleInfoRow
          showDivider
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Rect
                x={3}
                y={11}
                width={18}
                height={11}
                rx={2}
                fill="none"
                stroke={accent}
                strokeWidth={2}
              />
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                d="M7 11V7a5 5 0 0 1 10 0v4"
              />
            </Svg>
          }
          title="Permissions & Storage"
          description="Grant access for local models, mic, and photos."
        />
        <AppleInfoRow
          showDivider
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Rect
                x={4}
                y={4}
                width={16}
                height={16}
                rx={2}
                fill="none"
                stroke={accent}
                strokeWidth={2}
              />
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                d="M9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"
              />
            </Svg>
          }
          title="Chat, Vision & Voice Models"
          description="Pick models optimized for your phone’s RAM."
        />
        <AppleInfoRow
          icon={
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                fill="none"
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
              />
              <Circle
                cx={12}
                cy={7}
                r={4}
                fill="none"
                stroke={accent}
                strokeWidth={2}
              />
            </Svg>
          }
          title="About You"
          description="Personalize how Rivo responds to you."
        />
      </AppleCard>
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#8E8E93',
    paddingHorizontal: 6,
    marginBottom: -8,
  },
  sectionLabelDark: {
    color: '#94A3B8',
  },
});
