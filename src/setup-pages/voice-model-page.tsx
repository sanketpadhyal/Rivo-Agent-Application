import React from 'react';
import GgmlLogo from './ggml-logo';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function VoiceModelPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={5}
      totalSteps={6}
      icon={<GgmlLogo />}
      title="Voice Model"
      subtitle="Configure offline voice recognition."
    />
  );
}
