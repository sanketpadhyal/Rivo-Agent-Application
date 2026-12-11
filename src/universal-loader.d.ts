import type React from 'react';

export interface UniversalLoaderProps {
  size?: 'mini' | 'small' | 'large' | number;
  color?: string;
  label?: string;
}

export default function UniversalLoader(props: UniversalLoaderProps): React.JSX.Element;
