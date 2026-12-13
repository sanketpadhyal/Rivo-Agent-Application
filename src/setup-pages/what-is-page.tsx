import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function WhatIsPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={1}
      totalSteps={6}
      title="Welcome to Rivo"
      subtitle="Your private, local-first AI assistant."
    />
  );
}
