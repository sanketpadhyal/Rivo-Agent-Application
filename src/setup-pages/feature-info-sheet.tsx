import React from 'react';
import { StyleSheet, Text, useColorScheme } from 'react-native';
import BottomSheet from '../components/bottom-sheet';

interface FeatureInfoSheetProps {
  visible: boolean;
  title: string;
  details: string;
  onClose: () => void;
}

export default function FeatureInfoSheet({
  visible,
  title,
  details,
  onClose,
}: FeatureInfoSheetProps) {
  const isDark = useColorScheme() === 'dark';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      header={
        <Text accessibilityRole="header" style={[styles.title, isDark && styles.titleDark]}>
          {title}
        </Text>
      }
    >
      <Text style={[styles.details, isDark && styles.detailsDark]}>{details}</Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: {
    alignSelf: 'stretch',
    minHeight: 34,
    paddingRight: 46,
    fontSize: 21,
    fontWeight: '700',
    color: '#0F172A',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  details: {
    color: '#475569',
    fontSize: 15,
    lineHeight: 23,
  },
  detailsDark: {
    color: '#CBD5E1',
  },
});
