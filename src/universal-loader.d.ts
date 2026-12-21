import type React from 'react';

export interface UniversalLoaderProps {
  size?: 'mini' | 'small' | 'large' | number;
  color?: string;
  label?: string;
}

export declare function MorphingInfinity(props: {
  size?: number;
  color?: string;
  label?: string;
}): React.JSX.Element;

export default function UniversalLoader(props: UniversalLoaderProps): React.JSX.Element;
