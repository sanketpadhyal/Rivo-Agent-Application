import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import type { User } from '@react-native-firebase/auth';
import BottomSheet from '../components/bottom-sheet';
import type { LocalUserProfile } from '../setup-pages/user-profile';
import UniversalButton from '../universalbutton';
import UniversalLoader from '../universal-loader';

export interface ChatPageProps {
  user?: User | null;
  profile?: LocalUserProfile | null;
  onSignOut?: () => void | Promise<void>;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

type ChatMode = 'Instant' | 'Thinking';

export default function ChatPage({ user, profile, onSignOut }: ChatPageProps) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ChatMode>('Instant');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const containerRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const logoFloat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(logoFloat, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(logoFloat, {
          toValue: 0,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [logoFloat]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      const keyboardTop = event.endCoordinates?.screenY;
      const keyboardHeight = event.endCoordinates?.height ?? 0;
      if (!containerRef.current || typeof keyboardTop !== 'number') {
        setKeyboardOverlap(Math.max(0, keyboardHeight - insets.bottom));
        return;
      }
      containerRef.current.measureInWindow((_x, y, _w, h) => {
        const containerBottom = y + h;
        const overlap = Math.max(0, containerBottom - keyboardTop);
        setKeyboardOverlap(overlap > 0 ? Math.max(0, overlap - insets.bottom) : 0);
      });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOverlap(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [insets.bottom]);

  const logoScale = logoFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.05],
  });

  const hasText = input.trim().length > 0;
  const displayName = profile?.name || user?.displayName || 'Rivo User';
  const photoUrl = profile?.['profile-photo'] || user?.photoURL || '';

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
  };

  const handleSignOutPress = async () => {
    if (signingOut || !onSignOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
      setMenuOpen(false);
    } finally {
      setSigningOut(false);
    }
  };

  const bg = isDark ? '#131F22' : '#FFFFFF';
  const surface = isDark ? '#1B2A2F' : '#FFFFFF';
  const borderSubtle = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.08)';
  const iconColor = isDark ? '#F8FAFC' : '#0F172A';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const accentBlue = isDark ? '#0A84FF' : '#007AFF';

  return (
    <View
      ref={containerRef}
      style={[
        styles.root,
        {
          backgroundColor: bg,
          paddingTop: insets.top + 10,
          paddingBottom: insets.bottom + 14 + keyboardOverlap,
          paddingLeft: insets.left + 16,
          paddingRight: insets.right + 16,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <UniversalButton
            onPress={() => setMenuOpen(true)}
            pressedScale={0.92}
            pressedOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Menu"
            style={[
              styles.menuBtn,
              {
                backgroundColor: surface,
                borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
              },
              !isDark && styles.lightElevation,
            ]}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="M5 9.5h14M5 14.5h14"
                stroke={iconColor}
                strokeWidth={2.1}
                strokeLinecap="round"
              />
            </Svg>
          </UniversalButton>

          <Text style={[styles.headerTitle, { color: iconColor }]}>
            Rivo AI
          </Text>
        </View>

        <UniversalButton
          onPress={() => {}}
          pressedScale={0.94}
          pressedOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Models"
          style={[
            styles.modelsPill,
            {
              backgroundColor: surface,
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
            },
            !isDark && styles.lightElevation,
          ]}
        >
          <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
            <Path
              d="M12 3l2.1 5.2L19.5 10l-5.4 1.8L12 17l-2.1-5.2L4.5 10l5.4-1.8z"
              fill="none"
              stroke={iconColor}
              strokeWidth={1.9}
              strokeLinejoin="round"
            />
          </Svg>
          <Text style={[styles.modelsPillText, { color: iconColor }]}>
            Models
          </Text>
        </UniversalButton>
      </View>

      {messages.length === 0 ? (
        <View style={styles.emptyStage}>
          <Animated.Image
            source={require('../assets/rivo.png')}
            accessibilityLabel="Rivo AI"
            style={[styles.centerLogo, { transform: [{ scale: logoScale }] }]}
            resizeMode="contain"
          />
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.messageList}
          contentContainerStyle={styles.messageListContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubble,
                  isUser
                    ? [styles.userBubble, { backgroundColor: accentBlue }]
                    : [
                        styles.assistantBubble,
                        { backgroundColor: isDark ? '#1B2A2F' : '#F2F2F7' },
                      ],
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    { color: isUser ? '#FFFFFF' : iconColor },
                  ]}
                >
                  {msg.text}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      <View
        style={[
          styles.composerCard,
          {
            backgroundColor: surface,
            borderColor: borderSubtle,
          },
          !isDark && styles.composerShadow,
        ]}
      >
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask Rivo AI..."
          placeholderTextColor={mutedColor}
          selectionColor={accentBlue}
          multiline
          maxLength={2000}
          style={[styles.composerInput, { color: iconColor }]}
        />

        <View style={styles.composerActions}>
          <UniversalButton
            onPress={() => {}}
            pressedScale={0.92}
            pressedOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Attach"
            style={[styles.circleAction, { borderColor: borderSubtle }]}
          >
            <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="M12 5v14M5 12h14"
                stroke={iconColor}
                strokeWidth={2.1}
                strokeLinecap="round"
              />
            </Svg>
          </UniversalButton>

          <View style={styles.composerRight}>
            <UniversalButton
              onPress={() =>
                setMode((prev) => (prev === 'Instant' ? 'Thinking' : 'Instant'))
              }
              pressedScale={0.94}
              pressedOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={`Mode ${mode}`}
              style={[styles.modePill, { borderColor: borderSubtle }]}
            >
              <Text style={[styles.modePillText, { color: iconColor }]}>
                {mode}
              </Text>
            </UniversalButton>

            <UniversalButton
              onPress={() => {}}
              pressedScale={0.92}
              pressedOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Voice input"
              style={[styles.circleAction, { borderColor: borderSubtle }]}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                <Rect
                  x={9}
                  y={3}
                  width={6}
                  height={11}
                  rx={3}
                  fill="none"
                  stroke={iconColor}
                  strokeWidth={1.9}
                />
                <Path
                  d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7"
                  fill="none"
                  stroke={iconColor}
                  strokeWidth={1.9}
                  strokeLinecap="round"
                />
              </Svg>
            </UniversalButton>

            <UniversalButton
              onPress={hasText ? handleSend : () => {}}
              pressedScale={0.92}
              pressedOpacity={0.86}
              accessibilityRole="button"
              accessibilityLabel={hasText ? 'Send message' : 'Start voice call'}
              style={[styles.primaryAction, { backgroundColor: accentBlue }]}
            >
              {hasText ? (
                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                  <Path
                    d="M12 19V5M6 11l6-6 6 6"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              ) : (
                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                  <Path
                    d="M5 10v4M9.5 6.5v11M14.5 4.5v15M19 9v6"
                    stroke="#FFFFFF"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                </Svg>
              )}
            </UniversalButton>
          </View>
        </View>
      </View>

      <BottomSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        header={
          <Text style={[styles.sheetTitle, { color: iconColor }]}>Account</Text>
        }
      >
        <View style={styles.sheetContent}>
          <View style={styles.profileRow}>
            {photoUrl ? (
              <Image source={{ uri: photoUrl }} style={styles.profileAvatar} />
            ) : (
              <View style={[styles.profileFallback, { backgroundColor: accentBlue }]}>
                <Text style={styles.profileInitial}>
                  {displayName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.profileMeta}>
              <Text style={[styles.profileName, { color: iconColor }]}>
                {displayName}
              </Text>
              {user?.email ? (
                <Text style={[styles.profileEmail, { color: mutedColor }]}>
                  {user.email}
                </Text>
              ) : null}
            </View>
          </View>

          {onSignOut ? (
            <UniversalButton
              onPress={handleSignOutPress}
              disabled={signingOut}
              pressedScale={0.96}
              pressedOpacity={0.85}
              style={[
                styles.signOutBtn,
                { backgroundColor: isDark ? '#1B2A2F' : '#F2F2F7' },
              ]}
            >
              {signingOut ? (
                <UniversalLoader size="mini" color={iconColor} />
              ) : (
                <Text style={[styles.signOutText, { color: '#EF4444' }]}>
                  Sign out
                </Text>
              )}
            </UniversalButton>
          ) : null}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18.5,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  modelsPill: {
    height: 42,
    paddingHorizontal: 15,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  modelsPillText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  lightElevation: {
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  emptyStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLogo: {
    width: 72,
    height: 72,
  },
  messageList: {
    flex: 1,
  },
  messageListContent: {
    paddingVertical: 16,
    gap: 10,
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  userBubble: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 6,
  },
  bubbleText: {
    fontSize: 15.5,
    lineHeight: 21,
  },
  composerCard: {
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  composerShadow: {
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  composerInput: {
    fontSize: 16,
    lineHeight: 22,
    minHeight: 34,
    maxHeight: 112,
    paddingVertical: 0,
    paddingHorizontal: 2,
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  composerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePill: {
    height: 38,
    paddingHorizontal: 15,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePillText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  primaryAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: {
    gap: 18,
    paddingBottom: 8,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  profileAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  profileFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInitial: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  profileMeta: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '700',
  },
  profileEmail: {
    fontSize: 13.5,
    marginTop: 2,
  },
  signOutBtn: {
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
});
