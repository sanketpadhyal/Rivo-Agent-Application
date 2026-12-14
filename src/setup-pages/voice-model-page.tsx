import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function VoiceModelPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={5}
      totalSteps={6}
      iconSource={require('../assets/setup-icons/voice-model.png')}
      iconLabel="Voice Model"
      iconSize={72}
      title="Voice Model"
      subtitle="Configure offline voice recognition."
    />
  );
}
