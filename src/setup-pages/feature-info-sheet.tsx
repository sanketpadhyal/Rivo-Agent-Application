import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';

interface FeatureInfoSheetProps {
  title: string;
  details: string;
  onClose: () => void;
}

export default function FeatureInfoSheet({ title, details, onClose }: FeatureInfoSheetProps) {
  const isDark = useColorScheme() === 'dark';
  const { bottom } = useSafeAreaInsets();

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          accessible={false}
          style={[styles.backdrop, isDark && styles.backdropDark]}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, isDark && styles.sheetDark, { paddingBottom: Math.max(bottom, 16) }]}
        >
          <View style={[styles.handle, isDark && styles.handleDark]} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, isDark && styles.titleDark]}>
              {title}
            </Text>
            <UniversalButton
              accessibilityRole="button"
              accessibilityLabel="Close details"
              onPress={onClose}
              style={[styles.closeButton, isDark && styles.closeButtonDark]}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path
                  d="m6 6 12 12M18 6 6 18"
                  stroke={isDark ? '#E2E8F0' : '#334155'}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
              </Svg>
            </UniversalButton>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={[styles.details, isDark && styles.detailsDark]}>{details}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  backdropDark: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '82%',
    paddingTop: 10,
  },
  sheetDark: {
    backgroundColor: '#131F22',
  },
  handle: {
    width: 40,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  handleDark: {
    backgroundColor: '#334850',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 22,
  },
  title: {
    flex: 1,
    fontSize: 21,
    fontWeight: '700',
    color: '#0F172A',
  },
  titleDark: {
    color: '#F8FAFC',
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonDark: {
    backgroundColor: '#1B2B30',
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 16,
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
