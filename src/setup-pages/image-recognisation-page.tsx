import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function ImageRecognisationPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={4}
      totalSteps={6}
      title="Image Recognition"
      subtitle="Set up local vision and image understanding."
    />
  );
}
