import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function ImageRecognisationPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={4}
      totalSteps={6}
      iconSource={require('../assets/setup-icons/image-recognition.png')}
      iconLabel="Image Recognition"
      iconSize={72}
      title="Image Recognition"
      subtitle="Set up local vision and image understanding."
    />
  );
}
