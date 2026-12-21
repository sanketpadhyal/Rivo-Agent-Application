import type React from 'react';
import type { LocalUserProfile } from './user-profile';

export interface SetupFlowProps {
  profile: LocalUserProfile;
  onComplete: (profile: LocalUserProfile) => void;
}

export default function SetupFlow(props: SetupFlowProps): React.JSX.Element;
