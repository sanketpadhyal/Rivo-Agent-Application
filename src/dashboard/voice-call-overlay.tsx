import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    DeviceEventEmitter,
    Easing,
    Image,
    Keyboard,
    Modal,
    NativeModules,
    PermissionsAndroid,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import BottomSheet from '../components/bottom-sheet';

export const VOICE_CALL_ONBOARDED_KEY = '@rivo_voice_call_onboarded_v1';
const RIVO_LOGO = require('../assets/rivo.png');

export type VoiceCallPhase = 'listening' | 'thinking' | 'speaking' | 'muted';

export interface VoiceCaptionItem {
    id: string;
    role: 'user' | 'assistant';
    text: string;
}

interface VoiceCallOverlayProps {
    introVisible: boolean;
    callVisible: boolean;
    isDark: boolean;
    accentColor: string;
    phase: VoiceCallPhase;
    muted: boolean;
    captions: VoiceCaptionItem[];
    rmsLevel: number;
    onCloseIntro: () => void;
    onContinueIntro: () => void;
    onEndCall: () => void;
    onToggleMute: () => void;
    onSendTypedMessage: (text: string) => void;
    onOpenVoiceSettings?: () => void;
}

export async function hasSeenVoiceCallIntro(): Promise<boolean> {
    try {
        const val = await AsyncStorage.getItem(VOICE_CALL_ONBOARDED_KEY);
        return val === '1';
    } catch {
        return false;
    }
}

export async function markVoiceCallIntroSeen(): Promise<void> {
    try {
        await AsyncStorage.setItem(VOICE_CALL_ONBOARDED_KEY, '1');
    } catch {
    }
}

export async function ensureVoiceCallPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    const mic = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
            title: 'Microphone access',
            message: 'Allow Rivo AI to listen during live voice calls.',
            buttonPositive: 'Allow',
            buttonNegative: 'Not now',
        },
    );
    return mic === PermissionsAndroid.RESULTS.GRANTED;
}

export const rivoVoiceCallNative =
    Platform.OS === 'android'
        ? (NativeModules.RivoVoiceCall as {
            startCall: () => Promise<boolean>;
            stopCall: () => Promise<boolean>;
        } | undefined)
        : undefined;

export default function VoiceCallOverlay({
    introVisible,
    callVisible,
    isDark: isDarkProp,
    accentColor,
    phase,
    muted,
    captions,
    rmsLevel,
    onCloseIntro,
    onContinueIntro,
    onEndCall,
    onToggleMute,
    onSendTypedMessage,
    onOpenVoiceSettings,
}: VoiceCallOverlayProps) {
    const systemIsDark = useColorScheme() === 'dark';
    const isDark = isDarkProp ?? systemIsDark;
    const insets = useSafeAreaInsets();

    const [mounted, setMounted] = useState(callVisible);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [ccEnabled, setCcEnabled] = useState(true);
    const [keyboardMode, setKeyboardMode] = useState(false);
    const [typedText, setTypedText] = useState('');
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    const openAnim = useRef(new Animated.Value(0)).current;
    const outerRingScale = useRef(new Animated.Value(1)).current;
    const innerRingScale = useRef(new Animated.Value(1)).current;
    const coreScale = useRef(new Animated.Value(1)).current;
    const captionsScrollRef = useRef<ScrollView>(null);
    const inputRef = useRef<TextInput>(null);
    const rmsRef = useRef(rmsLevel);
    rmsRef.current = rmsLevel;

    useEffect(() => {
        if (callVisible) {
            setMounted(true);
            setElapsedSeconds(0);
            setKeyboardMode(false);
            setTypedText('');
            Animated.timing(openAnim, {
                toValue: 1,
                duration: 260,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        } else if (mounted) {
            Keyboard.dismiss();
            Animated.timing(openAnim, {
                toValue: 0,
                duration: 210,
                easing: Easing.in(Easing.cubic),
                useNativeDriver: true,
            }).start(({ finished }) => {
                if (finished) {
                    setMounted(false);
                }
            });
        }
    }, [callVisible, mounted, openAnim]);

    useEffect(() => {
        if (!callVisible) {
            setKeyboardHeight(0);
            return undefined;
        }
        const showSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            (e) => {
                setKeyboardHeight(e.endCoordinates?.height ?? 0);
            },
        );
        const hideSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            () => {
                setKeyboardHeight(0);
            },
        );
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [callVisible]);

    useEffect(() => {
        if (!callVisible) return undefined;
        const timer = setInterval(() => {
            setElapsedSeconds((s) => s + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [callVisible]);

    useEffect(() => {
        if (!callVisible) {
            setKeyboardHeight(0);
            return undefined;
        }
        const showSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            (e) => {
                setKeyboardHeight(e.endCoordinates?.height ?? 0);
            },
        );
        const hideSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            () => {
                setKeyboardHeight(0);
            },
        );
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [callVisible]);

    useEffect(() => {
        if (!callVisible) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (keyboardMode) {
                setKeyboardMode(false);
                Keyboard.dismiss();
                return true;
            }
            onEndCall();
            return true;
        });
        return () => sub.remove();
    }, [callVisible, keyboardMode, onEndCall]);

    useEffect(() => {
        if (!callVisible) {
            setKeyboardHeight(0);
            return undefined;
        }
        const showSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            (e) => {
                setKeyboardHeight(e.endCoordinates?.height ?? 0);
            },
        );
        const hideSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            () => {
                setKeyboardHeight(0);
            },
        );
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [callVisible]);

    useEffect(() => {
        if (!callVisible) return undefined;
        let tick = 0;
        const interval = setInterval(() => {
            tick += 0.35;
            let outerTarget = 1;
            let innerTarget = 1;
            let coreTarget = 1;
            if (muted || phase === 'muted') {
                outerTarget = 0.96;
                innerTarget = 0.96;
                coreTarget = 0.95;
            } else if (phase === 'speaking') {
                const wave = Math.abs(Math.sin(tick * 1.5));
                outerTarget = 1.08 + 0.32 * wave;
                innerTarget = 1.04 + 0.2 * Math.abs(Math.cos(tick * 1.3));
                coreTarget = 1 + 0.08 * wave;
            } else if (phase === 'thinking') {
                const pulse = Math.abs(Math.sin(tick * 0.95));
                outerTarget = 1.02 + 0.16 * pulse;
                innerTarget = 1 + 0.1 * pulse;
                coreTarget = 0.98 + 0.04 * pulse;
            } else {
                const amp = Math.max(0.18, rmsRef.current);
                outerTarget = 1.02 + amp * (0.28 + 0.14 * Math.abs(Math.sin(tick)));
                innerTarget = 1 + amp * 0.18;
                coreTarget = 1 + amp * 0.07;
            }
            Animated.parallel([
                Animated.timing(outerRingScale, {
                    toValue: outerTarget,
                    duration: 95,
                    useNativeDriver: true,
                }),
                Animated.timing(innerRingScale, {
                    toValue: innerTarget,
                    duration: 95,
                    useNativeDriver: true,
                }),
                Animated.timing(coreScale, {
                    toValue: coreTarget,
                    duration: 95,
                    useNativeDriver: true,
                }),
            ]).start();
        }, 100);
        return () => clearInterval(interval);
    }, [callVisible, coreScale, innerRingScale, muted, outerRingScale, phase]);

    useEffect(() => {
        if (ccEnabled && captions.length > 0) {
            setTimeout(() => {
                captionsScrollRef.current?.scrollToEnd({ animated: true });
            }, 50);
        }
    }, [captions.length, ccEnabled]);

    const bg = isDark ? '#0D0E11' : '#FFFFFF';
    const textPrimary = isDark ? '#F4F4F5' : '#111827';
    const mutedColor = isDark ? '#9CA3AF' : '#6B7280';
    const pillBg = isDark ? '#1E2025' : '#F3F4F6';
    const bubbleAiBg = isDark ? '#1E2025' : '#F3F4F6';
    const bubbleUserBg = isDark ? '#272930' : '#E5E7EB';

    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    const timerLabel = `${mins}:${String(secs).padStart(2, '0')}`;

    const handleSendTyped = useCallback(() => {
        const clean = typedText.trim();
        if (!clean) return;
        setTypedText('');
        setKeyboardMode(false);
        Keyboard.dismiss();
        onSendTypedMessage(clean);
    }, [onSendTypedMessage, typedText]);

    return (
        <>
            <BottomSheet
                visible={introVisible}
                onClose={onCloseIntro}
                header={
                    <View style={styles.introHeader}>
                        <Image source={RIVO_LOGO} style={styles.introLogo} />
                        <Text style={[styles.introTitle, { color: textPrimary }]}>
                            Think out loud with Rivo AI
                        </Text>
                    </View>
                }
                footer={
                    <View style={styles.introFooter}>
                        <Pressable
                            onPress={onContinueIntro}
                            android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                            style={[styles.continueBtn, { backgroundColor: accentColor }]}
                        >
                            <Text style={styles.continueBtnText}>Continue</Text>
                        </Pressable>
                    </View>
                }
            >
                <View style={styles.introList}>
                    <View style={styles.introRow}>
                        <View style={styles.introIconBox}>
                            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            </Svg>
                        </View>
                        <View style={styles.introTextCol}>
                            <Text style={[styles.introItemTitle, { color: textPrimary }]}>
                                Less typing, more talking
                            </Text>
                            <Text style={[styles.introItemBody, { color: mutedColor }]}>
                                Talk about your ideas, get quick answers, or brainstorm offline just by speaking.
                            </Text>
                        </View>
                    </View>

                    <View style={styles.introRow}>
                        <View style={styles.introIconBox}>
                            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                <Rect x={3.5} y={3.5} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.9} />
                                <Rect x={14} y={3.5} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.9} />
                                <Rect x={3.5} y={14} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.9} />
                                <Path d="M17.25 14l3.25 3.25-3.25 3.25L14 17.25z" fill="none" stroke={textPrimary} strokeWidth={1.9} strokeLinejoin="round" />
                            </Svg>
                        </View>
                        <View style={styles.introTextCol}>
                            <Text style={[styles.introItemTitle, { color: textPrimary }]}>
                                Keeps up with you
                            </Text>
                            <Text style={[styles.introItemBody, { color: mutedColor }]}>
                                Switch apps, multitask, keep moving — Rivo AI Voice stays active in the background.
                            </Text>
                        </View>
                    </View>

                    <View style={styles.introRow}>
                        <View style={styles.introIconBox}>
                            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M9 5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0V5zM5 10a7 7 0 0 0 14 0M12 17v4M8 21h8M3 3l18 18"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={1.9}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </View>
                        <View style={styles.introTextCol}>
                            <Text style={[styles.introItemTitle, { color: textPrimary }]}>
                                You're in control
                            </Text>
                            <Text style={[styles.introItemBody, { color: mutedColor }]}>
                                If you've enabled your microphone, it stays active during the call. Mute anytime.
                            </Text>
                        </View>
                    </View>
                </View>
            </BottomSheet>

            {mounted ? (
                <Modal
                    visible={mounted}
                    transparent
                    statusBarTranslucent
                    animationType="none"
                    onRequestClose={onEndCall}
                >
                    <Animated.View
                        style={[
                            styles.callContainer,
                            {
                                backgroundColor: bg,
                                paddingTop: insets.top + 10,
                                paddingBottom:
                                    keyboardHeight > 0
                                        ? keyboardHeight + 10
                                        : Math.max(16, insets.bottom + 8),
                                opacity: openAnim,
                                transform: [
                                    {
                                        translateY: openAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [36, 0],
                                        }),
                                    },
                                ],
                            },
                        ]}
                    >
                        <View style={styles.topBar}>
                            <Text style={[styles.timerText, { color: textPrimary }]}>
                                {timerLabel}
                            </Text>
                            <Pressable
                                onPress={() => setCcEnabled((v) => !v)}
                                accessibilityLabel="Toggle captions"
                                style={[
                                    styles.topRightPill,
                                    { backgroundColor: pillBg },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.ccBadge,
                                        {
                                            backgroundColor: ccEnabled
                                                ? textPrimary
                                                : 'transparent',
                                            borderColor: textPrimary,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.ccText,
                                            { color: ccEnabled ? bg : textPrimary },
                                        ]}
                                    >
                                        CC
                                    </Text>
                                </View>
                            </Pressable>
                        </View>

                        <View style={styles.centerStage}>
                            <View style={styles.orbStage}>
                                <Animated.View
                                    style={[
                                        styles.orbOuterRing,
                                        {
                                            borderColor: muted ? mutedColor : accentColor,
                                            opacity: muted ? 0.16 : 0.24,
                                            transform: [{ scale: outerRingScale }],
                                        },
                                    ]}
                                />
                                <Animated.View
                                    style={[
                                        styles.orbInnerRing,
                                        {
                                            backgroundColor: muted
                                                ? isDark
                                                    ? 'rgba(255,255,255,0.05)'
                                                    : 'rgba(15,23,42,0.05)'
                                                : `${accentColor}22`,
                                            transform: [{ scale: innerRingScale }],
                                        },
                                    ]}
                                />
                                <Animated.View
                                    style={[
                                        styles.orbCore,
                                        {
                                            backgroundColor: isDark ? '#1A1C22' : '#F8FAFC',
                                            borderColor: muted
                                                ? isDark
                                                    ? 'rgba(255,255,255,0.1)'
                                                    : 'rgba(15,23,42,0.1)'
                                                : `${accentColor}55`,
                                            transform: [{ scale: coreScale }],
                                        },
                                    ]}
                                >
                                    <Image
                                        source={RIVO_LOGO}
                                        style={[
                                            styles.orbLogo,
                                            muted ? { opacity: 0.45 } : null,
                                        ]}
                                    />
                                </Animated.View>
                            </View>
                            <Text style={[styles.phaseHint, { color: mutedColor }]}>
                                {muted || phase === 'muted'
                                    ? 'Muted'
                                    : phase === 'thinking'
                                        ? 'Thinking...'
                                        : phase === 'speaking'
                                            ? 'Speaking'
                                            : 'Listening...'}
                            </Text>
                        </View>

                        {ccEnabled && captions.length > 0 ? (
                            <ScrollView
                                ref={captionsScrollRef}
                                style={styles.captionsWrap}
                                contentContainerStyle={styles.captionsContent}
                                showsVerticalScrollIndicator={false}
                            >
                                {captions.slice(-4).map((item) => {
                                    const isUser = item.role === 'user';
                                    return (
                                        <View
                                            key={item.id}
                                            style={[
                                                styles.captionBubble,
                                                isUser
                                                    ? [styles.captionUser, { backgroundColor: bubbleUserBg }]
                                                    : [styles.captionAi, { backgroundColor: bubbleAiBg }],
                                            ]}
                                        >
                                            <Text style={[styles.captionText, { color: textPrimary }]}>
                                                {item.text}
                                            </Text>
                                        </View>
                                    );
                                })}
                            </ScrollView>
                        ) : null}

                        <View>
                            {keyboardMode ? (
                                <View style={styles.bottomBar}>
                                    <Pressable
                                        onPress={() => {
                                            setKeyboardMode(false);
                                            Keyboard.dismiss();
                                        }}
                                        accessibilityLabel="Back to voice controls"
                                        style={[styles.roundBtn, { backgroundColor: pillBg }]}
                                    >
                                        <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M15 18l-6-6 6-6"
                                                fill="none"
                                                stroke={textPrimary}
                                                strokeWidth={2}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                    </Pressable>
                                    <View style={[styles.typedPill, { backgroundColor: pillBg }]}>
                                        <TextInput
                                            ref={inputRef}
                                            value={typedText}
                                            onChangeText={setTypedText}
                                            placeholder="Ask Rivo AI..."
                                            placeholderTextColor={mutedColor}
                                            returnKeyType="send"
                                            onSubmitEditing={handleSendTyped}
                                            style={[styles.typedInput, { color: textPrimary }]}
                                        />
                                    </View>
                                    <Pressable
                                        onPress={handleSendTyped}
                                        accessibilityLabel="Send message"
                                        style={[styles.roundBtn, { backgroundColor: accentColor }]}
                                    >
                                        <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M12 19V5M6 11l6-6 6 6"
                                                fill="none"
                                                stroke="#FFFFFF"
                                                strokeWidth={2.3}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                    </Pressable>
                                </View>
                            ) : (
                                <View style={styles.bottomBar}>
                                    <View style={[styles.centerControlPill, { backgroundColor: pillBg }]}>
                                        <Pressable
                                            onPress={() => {
                                                setKeyboardMode(true);
                                                setTimeout(() => inputRef.current?.focus(), 80);
                                            }}
                                            accessibilityLabel="Type message"
                                            style={styles.pillIconBtn}
                                        >
                                            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                                <Rect
                                                    x={3}
                                                    y={5.5}
                                                    width={18}
                                                    height={13}
                                                    rx={2.5}
                                                    fill="none"
                                                    stroke={textPrimary}
                                                    strokeWidth={1.8}
                                                />
                                                <Path
                                                    d="M7 10h.01M10.5 10h.01M13.5 10h.01M17 10h.01M8.5 14h7"
                                                    fill="none"
                                                    stroke={textPrimary}
                                                    strokeWidth={2}
                                                    strokeLinecap="round"
                                                />
                                            </Svg>
                                        </Pressable>

                                        <Pressable
                                            onPress={onToggleMute}
                                            accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
                                            style={[
                                                styles.micCircleBtn,
                                                muted ? { backgroundColor: '#B91C1C' } : null,
                                            ]}
                                        >
                                            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                                <Rect
                                                    x={9}
                                                    y={3}
                                                    width={6}
                                                    height={10.5}
                                                    rx={3}
                                                    fill={muted ? '#FFFFFF' : 'none'}
                                                    stroke={muted ? '#FFFFFF' : textPrimary}
                                                    strokeWidth={1.85}
                                                />
                                                <Path
                                                    d="M5 10.5a7 7 0 0 0 14 0M12 17.5V21M8.5 21h7"
                                                    fill="none"
                                                    stroke={muted ? '#FFFFFF' : textPrimary}
                                                    strokeWidth={1.85}
                                                    strokeLinecap="round"
                                                />
                                                {muted ? (
                                                    <Path
                                                        d="M4 4l16 16"
                                                        fill="none"
                                                        stroke="#FFFFFF"
                                                        strokeWidth={2.2}
                                                        strokeLinecap="round"
                                                    />
                                                ) : null}
                                            </Svg>
                                        </Pressable>
                                    </View>

                                    <Pressable
                                        onPress={onEndCall}
                                        accessibilityLabel="End voice call"
                                        style={[styles.endCallBtn, { backgroundColor: accentColor }]}
                                    >
                                        <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M18 6L6 18M6 6l12 12"
                                                fill="none"
                                                stroke="#FFFFFF"
                                                strokeWidth={2.3}
                                                strokeLinecap="round"
                                            />
                                        </Svg>
                                    </Pressable>
                                </View>
                            )}
                        </View>
                    </Animated.View>
                </Modal>
            ) : null}
        </>
    );
}

const styles = StyleSheet.create({
    introHeader: {
        alignItems: 'center',
        paddingTop: 6,
        paddingBottom: 6,
        gap: 14,
    },
    introLogo: {
        width: 48,
        height: 48,
        borderRadius: 14,
    },
    introTitle: {
        fontSize: 22,
        fontWeight: '600',
        textAlign: 'center',
    },
    introList: {
        gap: 20,
        paddingVertical: 10,
    },
    introRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 16,
    },
    introIconBox: {
        width: 28,
        paddingTop: 2,
        alignItems: 'center',
    },
    introTextCol: {
        flex: 1,
        gap: 3,
    },
    introItemTitle: {
        fontSize: 16.5,
        fontWeight: '600',
    },
    introItemBody: {
        fontSize: 14.5,
        lineHeight: 20,
    },
    introFooter: {
        paddingHorizontal: 18,
        paddingTop: 4,
        paddingBottom: 6,
    },
    continueBtn: {
        height: 52,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    continueBtnText: {
        color: '#FFFFFF',
        fontSize: 16.5,
        fontWeight: '600',
    },
    callContainer: {
        flex: 1,
        paddingHorizontal: 20,
    },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 6,
    },
    timerText: {
        fontSize: 16,
        fontWeight: '500',
        fontVariant: ['tabular-nums'],
    },
    topRightPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        gap: 12,
    },
    ccBadge: {
        borderWidth: 1.5,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    ccText: {
        fontSize: 12,
        fontWeight: '700',
    },
    tuneBtn: {
        padding: 2,
    },
    centerStage: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
    },
    orbStage: {
        width: 190,
        height: 190,
        alignItems: 'center',
        justifyContent: 'center',
    },
    orbOuterRing: {
        position: 'absolute',
        width: 156,
        height: 156,
        borderRadius: 78,
        borderWidth: 2,
    },
    orbInnerRing: {
        position: 'absolute',
        width: 122,
        height: 122,
        borderRadius: 61,
    },
    orbCore: {
        width: 84,
        height: 84,
        borderRadius: 42,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    orbLogo: {
        width: 44,
        height: 44,
        borderRadius: 12,
    },
    phaseHint: {
        fontSize: 14,
        fontWeight: '500',
    },
    captionsWrap: {
        maxHeight: 170,
        marginBottom: 14,
    },
    captionsContent: {
        gap: 8,
    },
    captionBubble: {
        borderRadius: 18,
        paddingHorizontal: 14,
        paddingVertical: 10,
        maxWidth: '86%',
    },
    captionUser: {
        alignSelf: 'flex-end',
    },
    captionAi: {
        alignSelf: 'flex-start',
    },
    captionText: {
        fontSize: 15,
        lineHeight: 21,
    },
    bottomBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        paddingVertical: 6,
    },
    centerControlPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        gap: 12,
    },
    pillIconBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    micCircleBtn: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
    },
    endCallBtn: {
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    roundBtn: {
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
    },
    typedPill: {
        flex: 1,
        height: 52,
        borderRadius: 26,
        paddingHorizontal: 18,
        justifyContent: 'center',
    },
    typedInput: {
        fontSize: 16,
    },
});
