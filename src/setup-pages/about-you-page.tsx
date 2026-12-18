import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function AboutYouPage(props: SetupPageProps) {
  const displayName = props.profile.name ? `, ${props.profile.name}` : '';
  return (
    <SetupShell
      {...props}
      step={7}
      totalSteps={7}
      title={`About You${displayName}`}
      subtitle="Personalize Rivo for your preferences."
    />
  );
}
