import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function ChatModelPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={3}
      totalSteps={6}
      title="Chat Model"
      subtitle="Choose a local chat model for your device."
    />
  );
}
