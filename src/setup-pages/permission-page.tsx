import React from 'react';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function PermissionPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={2}
      totalSteps={6}
      title="Permissions"
      subtitle="Configure device permissions for Rivo."
    />
  );
}
