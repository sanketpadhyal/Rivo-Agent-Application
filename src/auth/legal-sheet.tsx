import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';

export type LegalDocType = 'terms' | 'privacy';

export interface LegalSheetProps {
  visible: boolean;
  initialTab: LegalDocType;
  onClose: () => void;
  onAccept: () => void;
}

interface LegalSection {
  heading: string;
  body: string;
}

const LEGAL_CONTENT: Record<LegalDocType, { title: string; updated: string; sections: LegalSection[] }> = {
  terms: {
    title: 'Terms of Service',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Acceptance of Terms',
        body: 'By signing in and using Rivo, you agree to be bound by these Terms of Service and all applicable laws. If you do not agree, please do not proceed with sign-in.',
      },
      {
        heading: '2. Google Account Sign-In',
        body: 'Rivo uses Google Sign-In to authenticate your identity. When you grant permission, Rivo receives only your basic Google profile (name, email address, and profile photo) to create and secure your account.',
      },
      {
        heading: '3. Acceptable Use',
        body: 'You agree to use Rivo responsibly and not misuse, reverse-engineer, disrupt, or attempt unauthorized access to Rivo services or connected systems.',
      },
      {
        heading: '4. Service Updates',
        body: 'We may improve, modify, or update features over time. Continued use of Rivo after updates constitutes acceptance of the revised terms.',
      },
      {
        heading: '5. Contact',
        body: 'Questions regarding these terms can be directed through rivoagent.sanketpadhyal.in.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'When you continue with Google, we request permission to access your basic profile information: your display name, email address, and profile avatar.',
      },
      {
        heading: '2. How We Use Information',
        body: 'Your basic Google profile is used strictly to authenticate your session, personalize your Rivo workspace, and protect your account against unauthorized access.',
      },
      {
        heading: '3. Data Protection & Sharing',
        body: 'We do not sell your personal information. Data is transmitted over encrypted HTTPS connections and handled with industry-standard security practices.',
      },
      {
        heading: '4. Your Control & Permissions',
        body: 'You can revoke Rivo’s access at any time from your Google Account permissions settings or request deletion of your account data.',
      },
      {
        heading: '5. Contact',
        body: 'For privacy inquiries, reach out via rivoagent.sanketpadhyal.in.',
      },
    ],
  },
};

const SCREEN_HEIGHT = Dimensions.get('window').height;
const SEGMENT_WIDTH = 96;
const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 0.75;

export default function LegalSheet({
  visible,
  initialTab,
  onClose,
  onAccept,
}: LegalSheetProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const [mounted, setMounted] = useState(visible);
  const [activeTab, setActiveTab] = useState<LegalDocType>(initialTab);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sheetScale = useRef(new Animated.Value(0.96)).current;
  const tabAnim = useRef(new Animated.Value(initialTab === 'privacy' ? 1 : 0)).current;
  const contentFade = useRef(new Animated.Value(1)).current;
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          scrollOffsetRef.current <= 2 &&
          gesture.dy > 5 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          const offset = gesture.dy < 0 ? gesture.dy * 0.14 : gesture.dy;
          translateY.setValue(offset);
          const progress = Math.max(0, Math.min(1, 1 - Math.max(0, gesture.dy) / 420));
          backdropOpacity.setValue(progress);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > DISMISS_DISTANCE || gesture.vy > DISMISS_VELOCITY) {
            Animated.parallel([
              Animated.timing(backdropOpacity, {
                toValue: 0,
                duration: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
              Animated.timing(translateY, {
                toValue: SCREEN_HEIGHT * 0.85,
                duration: 200,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
            ]).start(({ finished }) => {
              if (finished) {
                setMounted(false);
                onCloseRef.current();
              }
            });
          } else {
            Animated.parallel([
              Animated.spring(translateY, {
                toValue: 0,
                damping: 26,
                stiffness: 300,
                mass: 0.85,
                useNativeDriver: true,
              }),
              Animated.timing(backdropOpacity, {
                toValue: 1,
                duration: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
            ]).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(translateY, {
              toValue: 0,
              damping: 26,
              stiffness: 300,
              mass: 0.85,
              useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
              toValue: 1,
              duration: 180,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [backdropOpacity, translateY],
  );

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
      tabAnim.setValue(initialTab === 'privacy' ? 1 : 0);
      contentFade.setValue(1);
      scrollOffsetRef.current = 0;
      setMounted(true);
      translateY.setValue(SCREEN_HEIGHT * 0.45);
      sheetScale.setValue(0.96);
      backdropOpacity.setValue(0);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 26,
          stiffness: 280,
          mass: 0.85,
          useNativeDriver: true,
        }),
        Animated.spring(sheetScale, {
          toValue: 1,
          damping: 26,
          stiffness: 280,
          mass: 0.85,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: SCREEN_HEIGHT * 0.5,
          duration: 210,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sheetScale, {
          toValue: 0.96,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, initialTab, backdropOpacity, translateY, sheetScale, tabAnim, contentFade, mounted]);

  const switchTab = (tab: LegalDocType) => {
    if (tab === activeTab) return;
    Animated.spring(tabAnim, {
      toValue: tab === 'privacy' ? 1 : 0,
      damping: 24,
      stiffness: 320,
      mass: 0.8,
      useNativeDriver: true,
    }).start();

    contentFade.setValue(0.35);
    setActiveTab(tab);
    scrollOffsetRef.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    Animated.timing(contentFade, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  if (!mounted) return null;

  const doc = LEGAL_CONTENT[activeTab];
  const pillTranslateX = tabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, SEGMENT_WIDTH],
  });

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Animated.View
          style={[
            styles.backdrop,
            isDark && styles.backdropDark,
            { opacity: backdropOpacity },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.sheet,
            isDark && styles.sheetDark,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 8,
              transform: [{ translateY }, { scale: sheetScale }],
            },
          ]}
        >
          <View style={styles.dragZone}>
            <View style={[styles.handle, isDark && styles.handleDark]} />

            <View style={[styles.header, isDark && styles.headerDark]}>
              <View style={[styles.segmented, isDark && styles.segmentedDark]}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.segmentIndicator,
                    isDark && styles.segmentIndicatorDark,
                    { transform: [{ translateX: pillTranslateX }] },
                  ]}
                />
                <Pressable onPress={() => switchTab('terms')} style={styles.segment}>
                  <Text
                    style={[
                      styles.segmentText,
                      isDark && styles.segmentTextDark,
                      activeTab === 'terms' &&
                        (isDark ? styles.segmentTextActiveDark : styles.segmentTextActive),
                    ]}
                  >
                    Terms
                  </Text>
                </Pressable>
                <Pressable onPress={() => switchTab('privacy')} style={styles.segment}>
                  <Text
                    style={[
                      styles.segmentText,
                      isDark && styles.segmentTextDark,
                      activeTab === 'privacy' &&
                        (isDark ? styles.segmentTextActiveDark : styles.segmentTextActive),
                    ]}
                  >
                    Privacy
                  </Text>
                </Pressable>
              </View>

              <UniversalButton
                onPress={onClose}
                pressedScale={0.9}
                pressedOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Close"
                containerStyle={styles.closeButtonContainer}
                style={[styles.closeButton, isDark && styles.closeButtonDark]}
              >
                <Svg width={16} height={16} viewBox="0 0 24 24">
                  <Path
                    fill="none"
                    stroke={isDark ? '#E2E8F0' : '#334155'}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    d="M6 6l12 12M18 6L6 18"
                  />
                </Svg>
              </UniversalButton>
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
            }}
          >
            <Animated.View style={{ opacity: contentFade }}>
              <Text style={[styles.docTitle, isDark && styles.textPrimaryDark]}>
                {doc.title}
              </Text>
              <Text style={[styles.docUpdated, isDark && styles.textMutedDark]}>
                {doc.updated}
              </Text>

              {doc.sections.map((section) => (
                <View key={section.heading} style={styles.section}>
                  <Text style={[styles.sectionHeading, isDark && styles.textPrimaryDark]}>
                    {section.heading}
                  </Text>
                  <Text style={[styles.sectionBody, isDark && styles.textBodyDark]}>
                    {section.body}
                  </Text>
                </View>
              ))}
            </Animated.View>
          </ScrollView>

          <View style={[styles.footer, isDark && styles.footerDark]}>
            <UniversalButton
              onPress={onAccept}
              pressedScale={0.96}
              pressedOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel="Accept and continue"
              style={styles.acceptButton}
            >
              <Text style={styles.acceptButtonText}>Accept & Continue</Text>
            </UniversalButton>
          </View>
        </Animated.View>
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
    ...StyleSheet.absoluteFillObject,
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
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 18,
  },
  sheetDark: {
    backgroundColor: '#131F22',
  },
  dragZone: {
    paddingTop: 10,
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    position: 'relative',
  },
  headerDark: {
    borderBottomColor: '#1F3136',
  },
  closeButtonContainer: {
    position: 'absolute',
    right: 20,
    top: 2,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonDark: {
    backgroundColor: '#1B2B30',
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    position: 'relative',
  },
  segmentedDark: {
    backgroundColor: '#1B2B30',
  },
  segmentIndicator: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: SEGMENT_WIDTH,
    bottom: 3,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentIndicatorDark: {
    backgroundColor: '#24383E',
  },
  segment: {
    width: SEGMENT_WIDTH,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentTextDark: {
    color: '#94A3B8',
  },
  segmentTextActive: {
    color: '#0F172A',
    fontWeight: '700',
  },
  segmentTextActiveDark: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  scroll: {
    paddingHorizontal: 22,
  },
  scrollContent: {
    paddingTop: 18,
    paddingBottom: 16,
  },
  docTitle: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
    marginBottom: 4,
  },
  docUpdated: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    marginBottom: 18,
  },
  section: {
    marginBottom: 16,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 5,
  },
  sectionBody: {
    fontSize: 14,
    lineHeight: 20.5,
    color: '#475569',
    fontWeight: '400',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  footerDark: {
    borderTopColor: '#1F3136',
  },
  textPrimaryDark: {
    color: '#F8FAFC',
  },
  textMutedDark: {
    color: '#94A3B8',
  },
  textBodyDark: {
    color: '#CBD5E1',
  },
  acceptButton: {
    height: 50,
    borderRadius: 25,
    backgroundColor: '#1877F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
