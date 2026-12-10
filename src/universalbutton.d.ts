import type React from 'react';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

export interface UniversalLoaderProps {
  size?: 'mini' | 'small' | 'large' | number;
  color?: string;
  label?: string;
}

export declare function UniversalLoader(props: UniversalLoaderProps): React.JSX.Element;

declare function UniversalButton(
  props: PressableProps & {
    pressedOpacity?: number;
    pressedScale?: number;
    containerStyle?: StyleProp<ViewStyle>;
  },
): React.JSX.Element;

export default UniversalButton;
