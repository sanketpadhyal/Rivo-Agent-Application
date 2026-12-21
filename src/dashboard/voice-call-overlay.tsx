import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    DeviceEventEmitter,
    Dimensions,
    Easing,
    FlatList,
    Image,
    type ImageSourcePropType,
    Keyboard,
    Modal,
    NativeModules,
    PermissionsAndroid,
    Platform,
    Pressable,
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
const VOICE_CALL_WAVE_ICON = require('../assets/setup-icons/voice-call-wave.png');
const VOICE_MODEL_ICON = require('../assets/setup-icons/voice-model.png');
const RIVO_THINKING_GIF = require('../assets/rivo_thinking_split.gif');
const WAVE_COLORS = [
    '#3B82F6',
    '#2563EB',
    '#0EA5E9',
    '#06B6D4',
    '#0EA5E9',
    '#2563EB',
    '#3B82F6',
];

export type VoiceCallPhase = 'listening' | 'holding' | 'transcribing' | 'thinking' | 'speaking' | 'muted';

export interface VoiceCaptionItem {
    id: string;
    role: 'user' | 'assistant';
    text: string;
}

export interface VoiceCallModelOption {
    id: string;
    name: string;
    summary?: string;
    params?: string;
    logo: ImageSourcePropType;
}

interface VoiceCallOverlayProps {
    introVisible: boolean;
    callVisible: boolean;
    isDark: boolean;
    accentColor: string;
    phase: VoiceCallPhase;
    muted: boolean;
    speakerOn?: boolean;
    captions: VoiceCaptionItem[];
    rmsLevel: number;
    models?: VoiceCallModelOption[];
    activeModel?: VoiceCallModelOption | null;
    onSelectModel?: (modelId: string) => void;
    onOpenModels?: () => void;
    sttSheetVisible?: boolean;
    sttStatus?: string;
    sttProgress?: number;
    sttDownloadedMb?: number;
    sttTotalMb?: number;
    sttSpeedMbps?: number;
    sttError?: string;
    onCloseSttSheet?: () => void;
    onStartSttDownload?: () => void;
    onCancelSttDownload?: () => void;
    onCloseIntro: () => void;
    onContinueIntro: () => void;
    onEndCall: () => void;
    onToggleMute: () => void;
    onToggleSpeaker?: () => void;
    holdToSpeakMode?: boolean;
    statusHint?: string;
    onHoldStart?: () => void;
    onHoldEnd?: () => void;
    onInterrupt?: () => void;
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
    if (mic !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
    }
    if (typeof Platform.Version === 'number' && Platform.Version >= 33) {
        try {
            await PermissionsAndroid.request(
                PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
            );
        } catch {
        }
    }
    return true;
}

export const rivoVoiceCallNative =
    Platform.OS === 'android'
        ? (NativeModules.RivoVoiceCall as {
            startCall: () => Promise<boolean>;
            stopCall: () => Promise<boolean>;
            setSpeakerphone?: (enabled: boolean) => Promise<boolean>;
            setMuted?: (muted: boolean) => void;
        } | undefined)
        : undefined;

function AnimatedCaptionBubble({
    item,
    userBg,
    aiBg,
    textColor,
}: {
    item: VoiceCaptionItem;
    userBg: string;
    aiBg: string;
    textColor: string;
}) {
    const enterAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.timing(enterAnim, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [enterAnim]);

    const isUser = item.role === 'user';
    return (
        <Animated.View
            style={[
                styles.captionBubble,
                isUser
                    ? [styles.captionUser, { backgroundColor: userBg }]
                    : [styles.captionAi, { backgroundColor: aiBg }],
                {
                    opacity: enterAnim,
                    transform: [
                        {
                            translateY: enterAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [12, 0],
                            }),
                        },
                    ],
                },
            ]}
        >
            <Text
                numberOfLines={isUser ? 2 : 4}
                ellipsizeMode="tail"
                style={[styles.captionText, { color: textColor }]}
            >
                {item.text}
            </Text>
        </Animated.View>
    );
}

export default function VoiceCallOverlay({
    introVisible,
    callVisible,
    isDark: isDarkProp,
    accentColor,
    phase,
    muted,
    speakerOn = true,
    captions,
    rmsLevel,
    models = [],
    activeModel = null,
    onSelectModel,
    onOpenModels,
    sttSheetVisible = false,
    sttStatus = 'idle',
    sttProgress = 0,
    sttDownloadedMb = 0,
    sttTotalMb = 57,
    sttSpeedMbps = 0,
    sttError = '',
    onCloseSttSheet,
    onStartSttDownload,
    onCancelSttDownload,
    onCloseIntro,
    onContinueIntro,
    onEndCall,
    onToggleMute,
    onToggleSpeaker,
    holdToSpeakMode = false,
    statusHint = '',
    onHoldStart,
    onHoldEnd,
    onInterrupt,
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
    const [modelPickerOpen, setModelPickerOpen] = useState(false);
    const [modelSearch, setModelSearch] = useState('');

    const openAnim = useRef(new Animated.Value(0)).current;
    const modelDropdownAnim = useRef(new Animated.Value(0)).current;
    const holdScaleAnim = useRef(new Animated.Value(1)).current;
    const waveBars = useRef(Array.from({ length: 7 }, () => new Animated.Value(0.3))).current;
    const inputRef = useRef<TextInput>(null);
    const rmsRef = useRef(rmsLevel);
    rmsRef.current = rmsLevel;

    useEffect(() => {
        if (callVisible) {
            setMounted(true);
            setElapsedSeconds(0);
            setKeyboardMode(false);
            setTypedText('');
            setModelPickerOpen(false);
            setModelSearch('');
            modelDropdownAnim.setValue(0);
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
            setModelPickerOpen(false);
            setModelSearch('');
            modelDropdownAnim.setValue(0);
            return;
        }
        if (modelPickerOpen) {
            modelDropdownAnim.setValue(0);
            Animated.timing(modelDropdownAnim, {
                toValue: 1,
                duration: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        }
    }, [callVisible, modelDropdownAnim, modelPickerOpen]);

    useEffect(() => {
        if (!callVisible) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (modelPickerOpen) {
                setModelPickerOpen(false);
                return true;
            }
            if (keyboardMode) {
                setKeyboardMode(false);
                Keyboard.dismiss();
                return true;
            }
            onEndCall();
            return true;
        });
        return () => sub.remove();
    }, [callVisible, keyboardMode, modelPickerOpen, onEndCall]);

    useEffect(() => {
        Animated.spring(holdScaleAnim, {
            toValue: phase === 'holding' ? 1.14 : 1,
            useNativeDriver: true,
            speed: 28,
            bounciness: 6,
        }).start();
    }, [holdScaleAnim, phase]);

    useEffect(() => {
        if (!callVisible) return undefined;
        let tick = 0;
        const envelope = [0.55, 0.78, 0.94, 1.0, 0.94, 0.78, 0.55];
        const interval = setInterval(() => {
            tick += 0.42;
            waveBars.forEach((anim, idx) => {
                let target = 0.24;
                if (muted || phase === 'muted') {
                    target = 0.22;
                } else if (phase === 'speaking') {
                    const wave = 0.35 + 0.65 * Math.abs(Math.sin(tick * 1.45 + idx * 0.65));
                    target = Math.min(1, wave * envelope[idx]);
                } else if (phase === 'thinking' || phase === 'transcribing') {
                    const pulse = 0.3 + 0.42 * Math.abs(Math.sin(tick * 0.95 + idx * 0.75));
                    target = Math.min(0.85, pulse * envelope[idx]);
                } else if (holdToSpeakMode && phase !== 'holding') {
                    const calm = 0.2 + 0.1 * Math.abs(Math.sin(tick * 0.5 + idx * 0.7));
                    target = Math.min(0.36, calm * envelope[idx] + 0.12);
                } else {
                    const amp = Math.max(0.2, rmsRef.current);
                    const motion = 0.28 + amp * (0.45 + 0.42 * Math.abs(Math.sin(tick + idx * 0.65)));
                    target = Math.min(1, motion * envelope[idx]);
                }
                Animated.timing(anim, {
                    toValue: target,
                    duration: 85,
                    useNativeDriver: true,
                }).start();
            });
        }, 90);
        return () => clearInterval(interval);
    }, [callVisible, holdToSpeakMode, muted, phase, waveBars]);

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

    const trimmedModelSearch = modelSearch.trim().toLowerCase();
    const filteredModels = trimmedModelSearch
        ? models.filter(
            (m) =>
                m.name.toLowerCase().includes(trimmedModelSearch) ||
                m.id.toLowerCase().includes(trimmedModelSearch),
        )
        : models;

    const modelDropdownScale = modelDropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.94, 1],
    });
    const modelDropdownTranslateY = modelDropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-8, 0],
    });

    return (
        <>
            <BottomSheet
                visible={introVisible}
                onClose={onCloseIntro}
                header={
                    <View style={styles.introHeader}>
                        <Image
                            source={VOICE_CALL_WAVE_ICON}
                            style={styles.introWaveIcon}
                            resizeMode="contain"
                        />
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

            <BottomSheet
                visible={sttSheetVisible}
                onClose={() => onCloseSttSheet?.()}
                header={
                    <View style={styles.introHeader}>
                        <Image source={VOICE_MODEL_ICON} style={styles.voiceModelLogo} resizeMode="contain" />
                        <Text style={[styles.introTitle, { color: textPrimary }]}>
                            Offline voice model
                        </Text>
                    </View>
                }
                footer={
                    <View style={styles.introFooter}>
                        {sttStatus === 'downloading' ? (
                            <Pressable
                                onPress={() => onCancelSttDownload?.()}
                                android_ripple={{ color: 'rgba(255,255,255,0.12)' }}
                                style={[styles.continueBtn, { backgroundColor: pillBg }]}
                            >
                                <Text style={[styles.continueBtnText, { color: textPrimary }]}>
                                    Cancel download
                                </Text>
                            </Pressable>
                        ) : (
                            <Pressable
                                onPress={() => onStartSttDownload?.()}
                                android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                                style={[styles.continueBtn, { backgroundColor: accentColor }]}
                            >
                                <Text style={styles.continueBtnText}>
                                    {sttStatus === 'error'
                                        ? 'Retry download (57 MB)'
                                        : 'Download (57 MB)'}
                                </Text>
                            </Pressable>
                        )}
                    </View>
                }
            >
                <View style={styles.sttBody}>
                    <Text style={[styles.introItemBody, { color: mutedColor, textAlign: 'center' }]}>
                        One-time download for private offline Voice Call with zero Google mic beep. Works smoothly on Indian English and English.
                    </Text>
                    {sttStatus === 'downloading' || sttProgress > 0 ? (
                        <View style={styles.sttProgressBlock}>
                            <View style={[styles.sttTrack, { backgroundColor: pillBg }]}>
                                <View
                                    style={[
                                        styles.sttFill,
                                        {
                                            backgroundColor: accentColor,
                                            width: `${Math.min(100, Math.max(2, Math.round(sttProgress * 100)))}%`,
                                        },
                                    ]}
                                />
                            </View>
                            <View style={styles.sttMetaRow}>
                                <Text style={[styles.sttMetaText, { color: textPrimary }]}>
                                    {`${sttDownloadedMb.toFixed(1)} / ${sttTotalMb.toFixed(1)} MB (${Math.round(sttProgress * 100)}%)`}
                                </Text>
                                {sttSpeedMbps > 0 ? (
                                    <Text style={[styles.sttMetaText, { color: mutedColor }]}>
                                        {`${sttSpeedMbps.toFixed(1)} MB/s`}
                                    </Text>
                                ) : null}
                            </View>
                        </View>
                    ) : null}
                    {sttStatus === 'error' && sttError ? (
                        <Text style={styles.sttErrorText}>{sttError}</Text>
                    ) : null}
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
                                        ? keyboardHeight + insets.bottom + 12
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
                            <View style={styles.topRightGroup}>
                                <Text style={[styles.voiceCallLabel, { color: mutedColor }]}>
                                    Voice Call
                                </Text>
                                <Pressable
                                    onPress={() => {
                                        Keyboard.dismiss();
                                        setModelPickerOpen((prev) => !prev);
                                    }}
                                    accessibilityLabel={
                                        activeModel
                                            ? `Switch model (${activeModel.name})`
                                            : 'Select model'
                                    }
                                    android_ripple={{
                                        color: isDark
                                            ? 'rgba(255,255,255,0.12)'
                                            : 'rgba(15,23,42,0.08)',
                                        borderless: false,
                                    }}
                                    style={[
                                        styles.modelIconBtn,
                                        {
                                            backgroundColor: pillBg,
                                            borderColor: isDark
                                                ? 'rgba(255,255,255,0.1)'
                                                : 'rgba(15,23,42,0.08)',
                                        },
                                    ]}
                                >
                                    {activeModel ? (
                                        <Image
                                            source={activeModel.logo}
                                            style={styles.modelBtnLogo}
                                            resizeMode="contain"
                                        />
                                    ) : (
                                        <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"
                                                fill="none"
                                                stroke={textPrimary}
                                                strokeWidth={1.8}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                    )}
                                </Pressable>
                            </View>
                        </View>

                        <View style={styles.centerStage}>
                            {(() => {
                                const showGif =
                                    !muted && (phase === 'thinking' || phase === 'transcribing' || phase === 'speaking');
                                return (
                                    <View style={styles.centerLogoBox}>
                                        <Image
                                            source={showGif ? RIVO_THINKING_GIF : RIVO_LOGO}
                                            style={[
                                                styles.centerLogoGif,
                                                !showGif ? { transform: [{ scale: 1.44 }] } : null,
                                                muted ? { opacity: 0.45 } : null,
                                            ]}
                                            resizeMode="contain"
                                        />
                                    </View>
                                );
                            })()}
                            <View style={styles.waveRow}>
                                {waveBars.map((scaleY, idx) => (
                                    <Animated.View
                                        key={idx}
                                        style={[
                                            styles.waveBar,
                                            {
                                                backgroundColor: muted
                                                    ? isDark
                                                        ? 'rgba(255,255,255,0.22)'
                                                        : 'rgba(15,23,42,0.2)'
                                                    : WAVE_COLORS[idx],
                                                transform: [{ scaleY }],
                                            },
                                        ]}
                                    />
                                ))}
                            </View>
                            <Text style={[styles.phaseHint, { color: phase === 'holding' ? accentColor : mutedColor }]}>
                                {statusHint
                                    ? statusHint
                                    : muted || phase === 'muted'
                                        ? 'Muted'
                                        : phase === 'holding'
                                            ? 'Release to send'
                                            : phase === 'transcribing'
                                                ? 'Understanding...'
                                                : phase === 'thinking'
                                                    ? 'Thinking...'
                                                    : phase === 'speaking'
                                                        ? 'Speaking'
                                                        : holdToSpeakMode
                                                            ? 'Hold mic to speak'
                                                            : 'Listening...'}
                            </Text>
                        </View>

                        {ccEnabled && captions.length > 0 ? (
                            <View style={styles.captionsOuter}>
                                {captions.slice(-2).map((item) => (
                                    <AnimatedCaptionBubble
                                        key={item.id}
                                        item={item}
                                        userBg={bubbleUserBg}
                                        aiBg={bubbleAiBg}
                                        textColor={textPrimary}
                                    />
                                ))}
                            </View>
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

                                        {phase === 'speaking' || phase === 'thinking' || phase === 'transcribing' ? (
                                            <Pressable
                                                key="interrupt-btn"
                                                onPress={() => onInterrupt?.()}
                                                accessibilityLabel="Interrupt AI"
                                                android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
                                                style={styles.interruptCircleBtn}
                                            >
                                                <View style={styles.interruptSquare} />
                                            </Pressable>
                                        ) : holdToSpeakMode ? (
                                            <Animated.View key="hold-wrap" style={{ transform: [{ scale: holdScaleAnim }] }}>
                                                <Pressable
                                                    key="hold-btn"
                                                    onPressIn={() => onHoldStart?.()}
                                                    onPressOut={() => onHoldEnd?.()}
                                                    pressRetentionOffset={{ top: 48, bottom: 48, left: 48, right: 48 }}
                                                    accessibilityLabel="Hold to speak"
                                                    style={[
                                                        styles.micCircleBtn,
                                                        phase === 'holding'
                                                            ? { backgroundColor: accentColor }
                                                            : { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)' },
                                                    ]}
                                                >
                                                    <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                                        <Rect
                                                            x={9}
                                                            y={3}
                                                            width={6}
                                                            height={10.5}
                                                            rx={3}
                                                            fill={phase === 'holding' ? '#FFFFFF' : 'none'}
                                                            stroke={phase === 'holding' ? '#FFFFFF' : textPrimary}
                                                            strokeWidth={1.85}
                                                        />
                                                        <Path
                                                            d="M5 10.5a7 7 0 0 0 14 0M12 17.5V21M8.5 21h7"
                                                            fill="none"
                                                            stroke={phase === 'holding' ? '#FFFFFF' : textPrimary}
                                                            strokeWidth={1.85}
                                                            strokeLinecap="round"
                                                        />
                                                    </Svg>
                                                </Pressable>
                                            </Animated.View>
                                        ) : (
                                            <Pressable
                                                key="mute-btn"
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
                                        )}

                                        <Pressable
                                            key="speaker-btn"
                                            onPress={() => onToggleSpeaker?.()}
                                            accessibilityLabel={
                                                speakerOn
                                                    ? 'Switch to earpiece'
                                                    : 'Switch to speaker'
                                            }
                                            android_ripple={{
                                                color: isDark
                                                    ? 'rgba(255,255,255,0.16)'
                                                    : 'rgba(15,23,42,0.10)',
                                            }}
                                            style={[
                                                styles.pillIconBtn,
                                                speakerOn
                                                    ? {
                                                          backgroundColor: isDark
                                                              ? 'rgba(255,255,255,0.14)'
                                                              : 'rgba(15,23,42,0.10)',
                                                      }
                                                    : null,
                                            ]}
                                        >
                                            <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                                {speakerOn ? (
                                                    <>
                                                        <Path
                                                            d="M11 5L6 9H3v6h3l5 4V5z"
                                                            fill={textPrimary}
                                                            stroke={textPrimary}
                                                            strokeWidth={1.85}
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        />
                                                        <Path
                                                            d="M15.54 8.46a5 5 0 0 1 0 7.07"
                                                            fill="none"
                                                            stroke={textPrimary}
                                                            strokeWidth={1.85}
                                                            strokeLinecap="round"
                                                        />
                                                        <Path
                                                            d="M18.9 5.1a9.8 9.8 0 0 1 0 13.8"
                                                            fill="none"
                                                            stroke={textPrimary}
                                                            strokeWidth={1.85}
                                                            strokeLinecap="round"
                                                        />
                                                    </>
                                                ) : (
                                                    <Path
                                                        d="M21 16.4v2.6a1.8 1.8 0 0 1-1.96 1.8 17.8 17.8 0 0 1-7.77-2.76 17.5 17.5 0 0 1-5.4-5.4A17.8 17.8 0 0 1 3.11 4.83 1.8 1.8 0 0 1 4.9 2.88h2.6a1.8 1.8 0 0 1 1.8 1.55c.11.86.32 1.7.62 2.5a1.8 1.8 0 0 1-.4 1.9L8.4 9.95a14.4 14.4 0 0 0 5.4 5.4l1.12-1.12a1.8 1.8 0 0 1 1.9-.4c.8.3 1.64.51 2.5.62A1.8 1.8 0 0 1 21 16.4z"
                                                        fill="none"
                                                        stroke={textPrimary}
                                                        strokeWidth={1.85}
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                    />
                                                )}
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

                        {modelPickerOpen ? (
                            <View style={styles.modelDropdownOverlay} pointerEvents="box-none">
                                <Pressable
                                    style={styles.modelDropdownBackdrop}
                                    onPress={() => setModelPickerOpen(false)}
                                />
                                <Animated.View
                                    style={[
                                        styles.modelDropdownCard,
                                        {
                                            top: insets.top + 56,
                                            right: 20,
                                            backgroundColor: isDark ? '#242528' : '#FFFFFF',
                                            borderColor: isDark
                                                ? 'rgba(255, 255, 255, 0.1)'
                                                : 'rgba(15, 23, 42, 0.1)',
                                            opacity: modelDropdownAnim,
                                            transform: [
                                                { translateY: modelDropdownTranslateY },
                                                { scale: modelDropdownScale },
                                            ],
                                        },
                                    ]}
                                >
                                    <View
                                        style={[
                                            styles.modelSearchWrap,
                                            {
                                                borderBottomColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.08)',
                                            },
                                        ]}
                                    >
                                        <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35"
                                                fill="none"
                                                stroke={mutedColor}
                                                strokeWidth={2}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                        <TextInput
                                            value={modelSearch}
                                            onChangeText={setModelSearch}
                                            placeholder="Find model..."
                                            placeholderTextColor={mutedColor}
                                            selectionColor={accentColor}
                                            style={[styles.modelSearchInput, { color: textPrimary }]}
                                        />
                                        {modelSearch.length > 0 ? (
                                            <Pressable
                                                onPress={() => setModelSearch('')}
                                                hitSlop={8}
                                                accessibilityLabel="Clear search"
                                            >
                                                <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                                    <Path
                                                        d="M18 6L6 18M6 6l12 12"
                                                        stroke={mutedColor}
                                                        strokeWidth={2}
                                                        strokeLinecap="round"
                                                    />
                                                </Svg>
                                            </Pressable>
                                        ) : null}
                                    </View>

                                    <FlatList
                                        data={filteredModels}
                                        keyExtractor={(item) => item.id}
                                        style={[
                                            styles.modelDropdownList,
                                            {
                                                maxHeight: Math.min(
                                                    312,
                                                    Math.round(Dimensions.get('window').height * 0.44),
                                                ),
                                            },
                                        ]}
                                        keyboardShouldPersistTaps="handled"
                                        showsVerticalScrollIndicator={filteredModels.length > 5}
                                        ListEmptyComponent={
                                            <View style={styles.modelEmptyRow}>
                                                <Text style={[styles.modelEmptyText, { color: mutedColor }]}>
                                                    {models.length === 0
                                                        ? 'No chat models downloaded'
                                                        : 'No matching models'}
                                                </Text>
                                            </View>
                                        }
                                        renderItem={({ item: m }) => {
                                            const selected = m.id === activeModel?.id;
                                            return (
                                                <Pressable
                                                    onPress={() => {
                                                        setModelPickerOpen(false);
                                                        setModelSearch('');
                                                        onSelectModel?.(m.id);
                                                    }}
                                                    android_ripple={{
                                                        color: isDark
                                                            ? 'rgba(255, 255, 255, 0.07)'
                                                            : 'rgba(15, 23, 42, 0.05)',
                                                    }}
                                                    style={[
                                                        styles.modelOptionRow,
                                                        selected && {
                                                            backgroundColor: isDark
                                                                ? 'rgba(255, 255, 255, 0.06)'
                                                                : 'rgba(15, 23, 42, 0.04)',
                                                        },
                                                    ]}
                                                >
                                                    <View
                                                        style={[
                                                            styles.modelOptionLogoWrap,
                                                            {
                                                                backgroundColor: isDark
                                                                    ? 'rgba(255, 255, 255, 0.06)'
                                                                    : 'rgba(15, 23, 42, 0.05)',
                                                            },
                                                        ]}
                                                    >
                                                        <Image
                                                            source={m.logo}
                                                            style={styles.modelOptionLogo}
                                                            resizeMode="contain"
                                                        />
                                                    </View>
                                                    <View style={styles.modelOptionCopy}>
                                                        <Text numberOfLines={1} style={[styles.modelOptionText, { color: textPrimary }]}>
                                                            {m.name}
                                                        </Text>
                                                        <Text numberOfLines={2} style={[styles.modelOptionSummary, { color: mutedColor }]}>
                                                            {m.summary || 'Custom model for local chat'}
                                                        </Text>
                                                    </View>
                                                    {selected ? (
                                                        <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                                            <Path
                                                                d="M5 13l4 4L19 7"
                                                                fill="none"
                                                                stroke={accentColor}
                                                                strokeWidth={2.2}
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                            />
                                                        </Svg>
                                                    ) : m.params ? (
                                                        <Text style={[styles.modelOptionParams, { color: mutedColor }]}>
                                                            {m.params}
                                                        </Text>
                                                    ) : null}
                                                </Pressable>
                                            );
                                        }}
                                    />

                                    <Pressable
                                        onPress={() => {
                                            setModelPickerOpen(false);
                                            setModelSearch('');
                                            onOpenModels?.();
                                        }}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={[
                                            styles.modelManageRow,
                                            {
                                                borderTopColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.08)',
                                            },
                                        ]}
                                    >
                                        <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M12 5v14M5 12h14"
                                                stroke={accentColor}
                                                strokeWidth={2}
                                                strokeLinecap="round"
                                            />
                                        </Svg>
                                        <Text style={[styles.modelManageText, { color: accentColor }]}>
                                            Download & Manage Models
                                        </Text>
                                    </Pressable>
                                </Animated.View>
                            </View>
                        ) : null}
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
    introWaveIcon: {
        width: 156,
        height: 32,
        marginTop: 6,
        marginBottom: 4,
    },
    voiceModelLogo: {
        width: 58,
        height: 58,
        borderRadius: 15,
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
    voiceCallLabel: {
        fontSize: 15,
        fontWeight: '600',
        letterSpacing: 0.2,
    },
    topRightGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    modelIconBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    modelBtnLogo: {
        width: 20,
        height: 20,
    },
    modelDropdownOverlay: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 50,
    },
    modelDropdownBackdrop: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
    },
    modelDropdownCard: {
        position: 'absolute',
        width: 288,
        borderRadius: 16,
        borderWidth: 1,
        overflow: 'hidden',
        elevation: 10,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
    },
    modelSearchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 13,
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    modelSearchInput: {
        flex: 1,
        fontSize: 14,
        padding: 0,
    },
    modelDropdownList: {
        flexGrow: 0,
    },
    modelEmptyRow: {
        paddingHorizontal: 16,
        paddingVertical: 20,
        alignItems: 'center',
    },
    modelEmptyText: {
        fontSize: 13.5,
    },
    modelOptionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingHorizontal: 13,
        paddingVertical: 11,
    },
    modelOptionLogoWrap: {
        width: 34,
        height: 34,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modelOptionLogo: {
        width: 20,
        height: 20,
    },
    modelOptionCopy: {
        flex: 1,
        gap: 2,
    },
    modelOptionText: {
        fontSize: 14.5,
        fontWeight: '600',
    },
    modelOptionSummary: {
        fontSize: 12,
        lineHeight: 16,
    },
    modelOptionParams: {
        fontSize: 12,
        fontWeight: '500',
    },
    modelManageRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 13,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    modelManageText: {
        fontSize: 14,
        fontWeight: '600',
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
        gap: 20,
    },
    centerLogoBox: {
        width: 72,
        height: 72,
        alignItems: 'center',
        justifyContent: 'center',
    },
    centerLogoGif: {
        width: 72,
        height: 72,
    },
    waveRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 11,
        height: 88,
    },
    waveBar: {
        width: 11,
        height: 78,
        borderRadius: 6,
    },
    phaseHint: {
        fontSize: 14,
        fontWeight: '500',
    },
    captionsOuter: {
        maxHeight: 164,
        overflow: 'hidden',
        justifyContent: 'flex-end',
        marginBottom: 14,
        gap: 8,
        backgroundColor: 'transparent',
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
        overflow: 'hidden',
    },
    micCircleBtn: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    interruptCircleBtn: {
        width: 46,
        height: 46,
        borderRadius: 23,
        backgroundColor: '#DC2626',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    interruptSquare: {
        width: 15,
        height: 15,
        borderRadius: 3.5,
        backgroundColor: '#FFFFFF',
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
    sttBody: {
        paddingHorizontal: 10,
        paddingVertical: 12,
        gap: 16,
    },
    sttProgressBlock: {
        gap: 8,
    },
    sttTrack: {
        height: 8,
        borderRadius: 4,
        overflow: 'hidden',
        width: '100%',
    },
    sttFill: {
        height: '100%',
        borderRadius: 4,
    },
    sttMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    sttMetaText: {
        fontSize: 13,
        fontWeight: '500',
        fontVariant: ['tabular-nums'],
    },
    sttErrorText: {
        color: '#EF4444',
        fontSize: 13,
        textAlign: 'center',
    },
});
