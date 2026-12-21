import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';

const SCREEN_HEIGHT = Dimensions.get('window').height;
const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 0.75;

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  header: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scrollRef?: React.Ref<ScrollView>;
}

export default function BottomSheet({
  visible,
  onClose,
  header,
  children,
  footer,
  scrollRef,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sheetScale = useRef(new Animated.Value(0.96)).current;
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
    if (!visible) {
      setKeyboardHeight(0);
      return undefined;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  useEffect(() => {
    if (visible) {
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
  }, [visible, backdropOpacity, translateY, sheetScale, mounted]);

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingBottom: keyboardHeight }]}>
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
          accessibilityViewIsModal
          {...panResponder.panHandlers}
          style={[
            styles.sheet,
            isDark && styles.sheetDark,
            {
              maxHeight:
                keyboardHeight > 0
                  ? Math.max(260, windowHeight - keyboardHeight - insets.top - 16)
                  : windowHeight * 0.86,
              paddingBottom:
                (keyboardHeight > 0 ? 18 : Math.max(insets.bottom, 16)) + 8,
              transform: [{ translateY }, { scale: sheetScale }],
            },
          ]}
        >
          <View style={styles.dragZone}>
            <View style={[styles.handle, isDark && styles.handleDark]} />

            <View style={[styles.header, isDark && styles.headerDark]}>
              {header}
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
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
            }}
          >
            {children}
          </ScrollView>
          {footer}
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
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 56,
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
    right: 18,
    top: 0,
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
  scroll: {
    paddingHorizontal: 22,
  },
  scrollContent: {
    paddingTop: 18,
    paddingBottom: 16,
  },
});
