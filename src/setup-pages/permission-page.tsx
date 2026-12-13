import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import SetupShell, { type SetupPageProps } from './setup-shell';

export default function PermissionPage(props: SetupPageProps) {
  return (
    <SetupShell
      {...props}
      step={2}
      totalSteps={6}
      title="Permissions"
      subtitle="Configure device permissions for Rivo."
      icon={
        <Svg width={116} height={116} viewBox="0 0 116 116" accessible={false}>
          <Rect x={22} y={22} width={72} height={72} rx={17} fill="#007AFF" />
          <Path
            d="M58 39c5 3.5 10.5 5.5 16 6.5v11.3c0 10-6.8 17-16 21-9.2-4-16-11-16-21V45.5c5.5-1 11-3 16-6.5Z"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Path
            d="M54 57v-3a4 4 0 0 1 8 0v3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.5}
          />
          <Rect x={51.5} y={56.5} width={13} height={10} rx={2} fill="#FFFFFF" />
        </Svg>
      }
    />
  );
}
