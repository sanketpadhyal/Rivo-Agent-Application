import React from 'react';
import { Image, StyleSheet, Text, View, useColorScheme } from 'react-native';
import BottomSheet from '../components/bottom-sheet';

interface FeatureInfoSheetProps {
  visible: boolean;
  title: string;
  details: string;
  creditHuggingFace?: boolean;
  onClose: () => void;
}

export default function FeatureInfoSheet({
  visible,
  title,
  details,
  creditHuggingFace,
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
      {creditHuggingFace ? (
        <View style={styles.creditRow}>
          <View style={styles.creditIconTile}>
            <Image
              source={require('../assets/hugging-face.png')}
              style={styles.creditIcon}
              resizeMode="contain"
              accessible={false}
            />
          </View>
          <Text style={[styles.creditText, isDark && styles.detailsDark]}>
            Model source: Hugging Face
          </Text>
        </View>
      ) : null}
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
  creditRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  creditIconTile: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  creditIcon: {
    width: 26,
    height: 26,
  },
  creditText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  detailsDark: {
    color: '#CBD5E1',
  },
});
