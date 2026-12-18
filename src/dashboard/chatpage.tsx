import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    AppState,
    BackHandler,
    Dimensions,
    Easing,
    FlatList,
    Image,
    type ImageSourcePropType,
    Keyboard,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    type StyleProp,
    type ViewStyle,
    useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import type { User } from '@react-native-firebase/auth';
import BottomSheet from '../components/bottom-sheet';
import ChatModelDownload, { CHAT_MODELS } from '../setup-pages/chatmodelpage/chatmodel-download';
import ImageGenDownloadingView from '../setup-pages/imagegeneratorpage/image-gen-downloading-view';
import VisionModelDownloadingView from '../setup-pages/imagerecognisationpage/vision-model-downloading-view';
import type { LocalUserProfile } from '../setup-pages/user-profile';
import VoiceModelDownload from '../setup-pages/voicemodelpage/voicemodel-download';
import UniversalLoader from '../universal-loader';
import ModelsSheet, { type ModelSuiteType } from './models-sheet';

export interface ChatPageProps {
    user?: User | null;
    profile?: LocalUserProfile | null;
    isActive?: boolean;
    onSignOut?: () => void | Promise<void>;
}

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    text: string;
}

type ChatMode = 'Instant' | 'Thinking';

interface SelectableChatModel {
    id: string;
    name: string;
    params?: string;
    logo: ImageSourcePropType;
}

const CHAT_STORAGE_KEY = 'rivo_downloaded_chat_models_v2';
const CHAT_ACTIVE_KEY = 'rivo_selected_chat_model';
const CHAT_CUSTOM_KEY = '@rivo_imported_chat_models_v1';
const HF_LOGO = require('../assets/hugging-face.png');
const DROPDOWN_ROW_HEIGHT = 48;

function TactilePillButton({
  onPress,
  disabled,
  accessibilityLabel,
  isDark,
  radius,
  rippleColor,
  fullWidth,
  horizontalPadding = 0,
  style,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  isDark: boolean;
  radius: number;
  rippleColor?: string;
  fullWidth?: boolean;
  horizontalPadding?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
    const pressScale = useRef(new Animated.Value(1)).current;
    const pressOverlay = useRef(new Animated.Value(0)).current;

    const animatePress = (down: boolean) => {
        Animated.parallel([
            Animated.spring(pressScale, {
                toValue: down ? 0.96 : 1,
                speed: 40,
                bounciness: 0,
                useNativeDriver: true,
            }),
            Animated.timing(pressOverlay, {
                toValue: down ? 1 : 0,
                duration: down ? 90 : 160,
                useNativeDriver: true,
            }),
        ]).start();
    };

    const defaultRipple = isDark
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)';

  return (
    <Animated.View
      style={{
        transform: [{ scale: pressScale }],
        alignSelf: fullWidth ? 'stretch' : 'flex-start',
      }}
    >
            <View style={[style, { borderRadius: radius, overflow: 'hidden' }]}>
                <Pressable
                    onPress={onPress}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={accessibilityLabel}
                    onPressIn={() => animatePress(true)}
                    onPressOut={() => animatePress(false)}
                    android_ripple={{ color: rippleColor ?? defaultRipple }}
                    style={[styles.pillPressableFill, horizontalPadding > 0 && { paddingHorizontal: horizontalPadding }]}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            StyleSheet.absoluteFill,
                            {
                                backgroundColor: isDark
                                    ? 'rgba(255, 255, 255, 0.07)'
                                    : 'rgba(15, 23, 42, 0.05)',
                                opacity: pressOverlay,
                            },
                        ]}
                    />
                    {children}
                </Pressable>
            </View>
        </Animated.View>
    );
}

export default function ChatPage({
    user,
    profile,
    isActive = true,
    onSignOut,
}: ChatPageProps) {
    const insets = useSafeAreaInsets();
    const isDark = useColorScheme() === 'dark';

    const [input, setInput] = useState('');
    const [mode, setMode] = useState<ChatMode>('Instant');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [keyboardOverlap, setKeyboardOverlap] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [modelsOpen, setModelsOpen] = useState(false);
    const [activeDownloader, setActiveDownloader] = useState<ModelSuiteType | null>(null);
    const [signingOut, setSigningOut] = useState(false);
    const [chatModels, setChatModels] = useState<SelectableChatModel[]>([]);
    const [activeChatModelId, setActiveChatModelId] = useState<string | null>(null);
    const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
    const [modelSearch, setModelSearch] = useState('');

    const containerRef = useRef<View>(null);
    const scrollRef = useRef<ScrollView>(null);
    const inputRef = useRef<TextInput>(null);
    const modalOpenRef = useRef(false);
    const closeModelRef = useRef<(() => void) | null>(null);
    const closeDownloadingRef = useRef<(() => void) | null>(null);
    const logoFloat = useRef(new Animated.Value(0)).current;
    const sendMorph = useRef(new Animated.Value(0)).current;
    const dropdownAnim = useRef(new Animated.Value(0)).current;

    const loadChatModels = useCallback(async () => {
        try {
            const [idsRaw, activeRaw, customRaw] = await Promise.all([
                AsyncStorage.getItem(CHAT_STORAGE_KEY),
                AsyncStorage.getItem(CHAT_ACTIVE_KEY),
                AsyncStorage.getItem(CHAT_CUSTOM_KEY),
            ]);
            let ids: string[] = [];
            if (idsRaw) {
                try {
                    const parsed = JSON.parse(idsRaw);
                    if (Array.isArray(parsed)) {
                        ids = parsed.filter((x): x is string => typeof x === 'string');
                    }
                } catch {
                    ids = [];
                }
            }
            let customs: Array<{ id: string; name?: string; params?: string }> = [];
            if (customRaw) {
                try {
                    const parsed = JSON.parse(customRaw);
                    if (Array.isArray(parsed)) {
                        customs = parsed;
                    }
                } catch {
                    customs = [];
                }
            }
            const list: SelectableChatModel[] = ids.map((id) => {
                const known = CHAT_MODELS.find((m) => m.id === id);
                const custom = customs.find((c) => c.id === id);
                return {
                    id,
                    name: known?.name || custom?.name || id,
                    params: known?.params || custom?.params,
                    logo: known?.logo || HF_LOGO,
                };
            });
            setChatModels(list);
            setActiveChatModelId(activeRaw && ids.includes(activeRaw) ? activeRaw : list[0]?.id ?? null);
        } catch {
        }
    }, []);

    useEffect(() => {
        loadChatModels();
    }, [loadChatModels, isActive, modelsOpen, activeDownloader]);

    useEffect(() => {
        modalOpenRef.current = menuOpen || modelsOpen || modelDropdownOpen || activeDownloader !== null;
    }, [menuOpen, modelsOpen, modelDropdownOpen, activeDownloader]);

    useEffect(() => {
        if (!isActive || menuOpen || modelsOpen || modelDropdownOpen || activeDownloader !== null) return undefined;
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 280);
        return () => clearTimeout(timer);
    }, [isActive, menuOpen, modelsOpen, modelDropdownOpen, activeDownloader]);

    useEffect(() => {
        if (!modelDropdownOpen) return undefined;
        setModelSearch('');
        dropdownAnim.setValue(0);
        Animated.timing(dropdownAnim, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
        if (Platform.OS !== 'android') return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            setModelDropdownOpen(false);
            return true;
        });
        return () => sub.remove();
    }, [modelDropdownOpen, dropdownAnim]);

    useEffect(() => {
        const sub = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active' && isActive && !modalOpenRef.current) {
                setTimeout(() => {
                    inputRef.current?.focus();
                }, 180);
            }
        });
        return () => sub.remove();
    }, [isActive]);

    useEffect(() => {
        if (Platform.OS !== 'android' || !activeDownloader) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (closeDownloadingRef.current) {
                closeDownloadingRef.current();
                return true;
            }
            if (closeModelRef.current) {
                closeModelRef.current();
                return true;
            }
            setActiveDownloader(null);
            return true;
        });
        return () => sub.remove();
    }, [activeDownloader]);

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(logoFloat, {
                    toValue: 1,
                    duration: 2400,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(logoFloat, {
                    toValue: 0,
                    duration: 2400,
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
        outputRange: [1, 1.045],
    });

    const hasText = input.trim().length > 0;
    const displayName = profile?.name || user?.displayName || 'Rivo User';
    const photoUrl = profile?.['profile-photo'] || user?.photoURL || '';

    useEffect(() => {
        Animated.timing(sendMorph, {
            toValue: hasText ? 1 : 0,
            duration: 210,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [hasText, sendMorph]);

    const waveformOpacity = sendMorph.interpolate({
        inputRange: [0, 0.6, 1],
        outputRange: [1, 0.2, 0],
    });
    const waveformScale = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.65],
    });
    const waveformRotate = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '-18deg'],
    });
    const sendOpacity = sendMorph.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.35, 1],
    });
    const sendScale = sendMorph.interpolate({
        inputRange: [0, 0.75, 1],
        outputRange: [1.28, 0.97, 1],
    });
    const sendRotate = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: ['18deg', '0deg'],
    });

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

    const activeChatModel = chatModels.find((m) => m.id === activeChatModelId) ?? chatModels[0] ?? null;
    const trimmedModelSearch = modelSearch.trim().toLowerCase();
    const filteredChatModels = trimmedModelSearch
        ? chatModels.filter(
            (m) =>
                m.name.toLowerCase().includes(trimmedModelSearch) ||
                m.id.toLowerCase().includes(trimmedModelSearch),
        )
        : chatModels;

    const handleSelectChatModel = async (id: string) => {
        setActiveChatModelId(id);
        setModelDropdownOpen(false);
        try {
            await AsyncStorage.setItem(CHAT_ACTIVE_KEY, id);
        } catch {
        }
    };

    const dropdownScale = dropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.94, 1],
    });
    const dropdownTranslateY = dropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-8, 0],
    });

    const bg = isDark ? '#0F1012' : '#FFFFFF';
    const headerSurface = isDark ? '#222326' : '#FFFFFF';
    const composerBg = isDark ? '#242528' : '#FFFFFF';
    const navBarBackdrop = isDark ? '#1B1C1F' : '#F3F4F6';
    const actionBorder = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.12)';
    const textPrimary = isDark ? '#FFFFFF' : '#000000';
    const mutedColor = isDark ? '#8E9299' : '#71767B';
    const accentBlue = '#0088FF';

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
                        <View style={!isDark ? styles.headerShadowWrap : undefined}>
                            <TactilePillButton
                                onPress={() => setMenuOpen(true)}
                                accessibilityLabel="Menu"
                                isDark={isDark}
                                radius={22}
                                style={[
                                    styles.menuBtn,
                                    { backgroundColor: headerSurface },
                                ]}
                            >
                                <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M4.5 9h15M4.5 15h15"
                                        stroke={textPrimary}
                                        strokeWidth={1.85}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </View>

                        <Text style={[styles.headerTitle, { color: textPrimary }]}>
                            Rivo AI
                        </Text>
                    </View>

                    <View style={styles.headerRight}>
                        <View style={!isDark ? styles.headerShadowWrap : undefined}>
                            <TactilePillButton
                                onPress={() => {
                                    Keyboard.dismiss();
                                    setModelDropdownOpen((prev) => !prev);
                                }}
                                accessibilityLabel="Select model"
                                isDark={isDark}
                                radius={22}
                                horizontalPadding={12}
                                style={[
                                    styles.modelSelectPill,
                                    { backgroundColor: headerSurface },
                                ]}
                            >
                                {activeChatModel ? (
                                    <Image
                                        source={activeChatModel.logo}
                                        style={styles.modelSelectPillLogo}
                                        resizeMode="contain"
                                    />
                                ) : null}
                                <Text
                                    numberOfLines={1}
                                    style={[styles.modelSelectPillText, { color: textPrimary }]}
                                >
                                    {activeChatModel ? activeChatModel.name : 'Select model'}
                                </Text>
                                <Svg
                                    width={15}
                                    height={15}
                                    viewBox="0 0 24 24"
                                    accessible={false}
                                    style={{
                                        transform: [{ rotate: modelDropdownOpen ? '180deg' : '0deg' }],
                                    }}
                                >
                                    <Path
                                        d="M6 9l6 6 6-6"
                                        fill="none"
                                        stroke={mutedColor}
                                        strokeWidth={2}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </View>

                        <View style={!isDark ? styles.headerShadowWrap : undefined}>
                            <TactilePillButton
                                onPress={() => {
                                    Keyboard.dismiss();
                                    setModelDropdownOpen(false);
                                    setModelsOpen(true);
                                }}
                                accessibilityLabel="Models"
                                isDark={isDark}
                                radius={22}
                                style={[
                                    styles.menuBtn,
                                    { backgroundColor: headerSurface },
                                ]}
                            >
                                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </View>
                    </View>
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
                                                { backgroundColor: isDark ? '#1E1F22' : '#F2F2F7' },
                                            ],
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.bubbleText,
                                            { color: isUser ? '#FFFFFF' : textPrimary },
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
                        { backgroundColor: composerBg },
                        !isDark && styles.composerShadow,
                    ]}
                >
                    <Pressable
                        onPress={() => inputRef.current?.focus()}
                        style={styles.inputTapArea}
                    >
                        <TextInput
                            ref={inputRef}
                            value={input}
                            onChangeText={setInput}
                            placeholder="Ask Rivo AI..."
                            placeholderTextColor={mutedColor}
                            selectionColor={accentBlue}
                            multiline
                            maxLength={2000}
                            style={[styles.composerInput, { color: textPrimary }]}
                        />
                    </Pressable>

                    <View style={styles.composerActions}>
                        <TactilePillButton
                            onPress={() => { }}
                            accessibilityLabel="Attach"
                            isDark={isDark}
                            radius={19}
                            style={[styles.circleAction, { borderColor: actionBorder }]}
                        >
                            <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M12 5v14M5 12h14"
                                    stroke={textPrimary}
                                    strokeWidth={1.75}
                                    strokeLinecap="round"
                                />
                            </Svg>
                        </TactilePillButton>

                        <View style={styles.composerRight}>
                            <TactilePillButton
                                onPress={() =>
                                    setMode((prev) => (prev === 'Instant' ? 'Thinking' : 'Instant'))
                                }
                                accessibilityLabel={`Mode ${mode}`}
                                isDark={isDark}
                                radius={19}
                                horizontalPadding={15}
                                style={[styles.modePill, { borderColor: actionBorder }]}
                            >
                                <Text style={[styles.modePillText, { color: textPrimary }]}>
                                    {mode}
                                </Text>
                            </TactilePillButton>

                            <TactilePillButton
                                onPress={() => {}}
                                accessibilityLabel="Voice input"
                                isDark={isDark}
                                radius={19}
                                style={[styles.circleAction, { borderColor: actionBorder }]}
                            >
                                <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                    <Rect
                                        x={9}
                                        y={2.5}
                                        width={6}
                                        height={11.5}
                                        rx={3}
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                    />
                                    <Path
                                        d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </TactilePillButton>

                            <TactilePillButton
                                onPress={hasText ? handleSend : () => { }}
                                accessibilityLabel={hasText ? 'Send message' : 'Start voice call'}
                                isDark={isDark}
                                radius={19}
                                rippleColor="rgba(255, 255, 255, 0.24)"
                                style={[styles.primaryAction, { backgroundColor: accentBlue }]}
                            >
                                <View style={styles.primaryIconStack} pointerEvents="none">
                                    <Animated.View
                                        style={[
                                            styles.primaryIconLayer,
                                            {
                                                opacity: waveformOpacity,
                                                transform: [
                                                    { scale: waveformScale },
                                                    { rotate: waveformRotate },
                                                ],
                                            },
                                        ]}
                                    >
                                        <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M5 10v4M9.5 6v12M14.5 4v16M19 8.5v7"
                                                stroke="#FFFFFF"
                                                strokeWidth={2.1}
                                                strokeLinecap="round"
                                            />
                                        </Svg>
                                    </Animated.View>
                                    <Animated.View
                                        style={[
                                            styles.primaryIconLayer,
                                            {
                                                opacity: sendOpacity,
                                                transform: [
                                                    { scale: sendScale },
                                                    { rotate: sendRotate },
                                                ],
                                            },
                                        ]}
                                    >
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
                                    </Animated.View>
                                </View>
                            </TactilePillButton>
                        </View>
                    </View>
                </View>

            {modelDropdownOpen ? (
                <View style={styles.modelDropdownOverlay} pointerEvents="box-none">
                    <Pressable
                        style={styles.modelDropdownBackdrop}
                        onPress={() => setModelDropdownOpen(false)}
                    />
                    <Animated.View
                        style={[
                            styles.modelDropdownCard,
                            {
                                top: insets.top + 60,
                                right: insets.right + 16,
                                backgroundColor: isDark ? '#242528' : '#FFFFFF',
                                borderColor: isDark
                                    ? 'rgba(255, 255, 255, 0.1)'
                                    : 'rgba(15, 23, 42, 0.1)',
                                opacity: dropdownAnim,
                                transform: [
                                    { translateY: dropdownTranslateY },
                                    { scale: dropdownScale },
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
                                selectionColor={accentBlue}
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
                            data={filteredChatModels}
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
                            nestedScrollEnabled
                            showsVerticalScrollIndicator={filteredChatModels.length > 5}
                            initialNumToRender={10}
                            maxToRenderPerBatch={10}
                            windowSize={5}
                            removeClippedSubviews
                            getItemLayout={(_data, index) => ({
                                length: DROPDOWN_ROW_HEIGHT,
                                offset: DROPDOWN_ROW_HEIGHT * index,
                                index,
                            })}
                            ListEmptyComponent={
                                <View style={styles.modelEmptyRow}>
                                    <Text style={[styles.modelEmptyText, { color: mutedColor }]}>
                                        {chatModels.length === 0
                                            ? 'No chat models downloaded'
                                            : 'No matching models'}
                                    </Text>
                                </View>
                            }
                            renderItem={({ item: m }) => {
                                const selected = m.id === activeChatModel?.id;
                                return (
                                    <Pressable
                                        onPress={() => handleSelectChatModel(m.id)}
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
                                        <Text
                                            numberOfLines={1}
                                            style={[
                                                styles.modelOptionText,
                                                { color: textPrimary },
                                            ]}
                                        >
                                            {m.name}
                                        </Text>
                                        {selected ? (
                                            <Svg
                                                width={16}
                                                height={16}
                                                viewBox="0 0 24 24"
                                                accessible={false}
                                            >
                                                <Path
                                                    d="M5 13l4 4L19 7"
                                                    fill="none"
                                                    stroke={accentBlue}
                                                    strokeWidth={2.2}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            </Svg>
                                        ) : m.params ? (
                                            <Text
                                                style={[
                                                    styles.modelOptionParams,
                                                    { color: mutedColor },
                                                ]}
                                            >
                                                {m.params}
                                            </Text>
                                        ) : null}
                                    </Pressable>
                                );
                            }}
                        />

                        <Pressable
                            onPress={() => {
                                setModelDropdownOpen(false);
                                setModelsOpen(true);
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
                                    stroke={accentBlue}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            </Svg>
                            <Text style={[styles.modelManageText, { color: accentBlue }]}>
                                Download & Manage Models
                            </Text>
                        </Pressable>
                    </Animated.View>
                </View>
            ) : null}

            <BottomSheet
                visible={menuOpen}
                onClose={() => setMenuOpen(false)}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>Account</Text>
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
                            <Text style={[styles.profileName, { color: textPrimary }]}>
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
                        <View style={styles.signOutWrap}>
                            <TactilePillButton
                                onPress={handleSignOutPress}
                                disabled={signingOut}
                                accessibilityLabel="Sign out"
                                isDark={isDark}
                                radius={24}
                                fullWidth
                                style={[
                                    styles.signOutBtn,
                                    { backgroundColor: isDark ? '#202124' : '#F2F2F7' },
                                ]}
                            >
                                {signingOut ? (
                                    <UniversalLoader size="mini" color={textPrimary} />
                                ) : (
                                    <Text style={[styles.signOutText, { color: '#EF4444' }]}>
                                        Sign out
                                    </Text>
                                )}
                            </TactilePillButton>
                        </View>
                    ) : null}
                </View>
            </BottomSheet>

            <ModelsSheet
                visible={modelsOpen}
                onClose={() => setModelsOpen(false)}
                onOpenDownloader={(suite) => setActiveDownloader(suite)}
            />

            {activeDownloader ? (
                <View
                    style={[
                        styles.downloaderOverlay,
                        { backgroundColor: isDark ? '#131F22' : '#FFFFFF' },
                    ]}
                >
                    <ChatModelDownload
                        visible={activeDownloader === 'chat'}
                        closeModelRef={closeModelRef}
                        closeDownloadingRef={closeDownloadingRef}
                        onContinue={() => setActiveDownloader(null)}
                    />
                    <VoiceModelDownload
                        visible={activeDownloader === 'voice'}
                        closeModelRef={closeModelRef}
                        closeDownloadingRef={closeDownloadingRef}
                        onContinue={() => setActiveDownloader(null)}
                    />
                    <VisionModelDownloadingView
                        visible={activeDownloader === 'vision'}
                        onContinue={() => setActiveDownloader(null)}
                    />
                    <ImageGenDownloadingView
                        visible={activeDownloader === 'imagegen'}
                        onContinue={() => setActiveDownloader(null)}
                    />

                    <View
                        style={[
                            styles.downloaderTopBar,
                            {
                                paddingTop: insets.top + 10,
                                paddingHorizontal: 18,
                            },
                        ]}
                    >
                        <TactilePillButton
                            onPress={() => {
                                if (closeDownloadingRef.current) {
                                    closeDownloadingRef.current();
                                    return;
                                }
                                if (closeModelRef.current) {
                                    closeModelRef.current();
                                    return;
                                }
                                setActiveDownloader(null);
                            }}
                            accessibilityLabel="Back"
                            isDark={isDark}
                            radius={20}
                            style={[
                                styles.downloaderBackBtn,
                                { backgroundColor: isDark ? '#1B2B30' : '#F2F2F7' },
                            ]}
                        >
                            <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M15 6l-6 6 6 6"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={2.3}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </TactilePillButton>

                        <TactilePillButton
                            onPress={() => setActiveDownloader(null)}
                            accessibilityLabel="Done"
                            isDark={isDark}
                            radius={18}
                            horizontalPadding={14}
                            style={[
                                styles.downloaderDoneBtn,
                                { backgroundColor: isDark ? '#1B2B30' : '#F2F2F7' },
                            ]}
                        >
                            <Text style={[styles.downloaderDoneText, { color: accentBlue }]}>
                                Done
                            </Text>
                        </TactilePillButton>
                    </View>
                </View>
            ) : null}

            {insets.bottom > 0 && keyboardOverlap === 0 ? (
                <View
                    pointerEvents="none"
                    style={[
                        styles.navBarBackdrop,
                        {
                            height: insets.bottom,
                            backgroundColor: navBarBackdrop,
                        },
                    ]}
                />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  enterWrap: {
    flex: 1,
  },
  pillPressableFill: {
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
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
    gap: 14,
  },
  headerShadowWrap: {
    borderRadius: 22,
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1.5,
  },
  menuBtn: {
    width: 44,
    height: 44,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '400',
    letterSpacing: -0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modelSelectPill: {
    height: 44,
    maxWidth: 184,
  },
  modelSelectPillLogo: {
    width: 18,
    height: 18,
    borderRadius: 5,
  },
  modelSelectPillText: {
    fontSize: 14.5,
    fontWeight: '400',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  modelDropdownOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 35,
  },
  modelDropdownBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  modelDropdownCard: {
    position: 'absolute',
    width: 276,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  modelSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modelSearchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  modelDropdownList: {
    maxHeight: 312,
  },
  modelOptionRow: {
    height: DROPDOWN_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 10,
  },
  modelOptionLogoWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelOptionLogo: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  modelOptionText: {
    fontSize: 15,
    fontWeight: '400',
    flex: 1,
  },
  modelOptionParams: {
    fontSize: 12.5,
  },
  modelEmptyRow: {
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  modelEmptyText: {
    fontSize: 14,
  },
  modelManageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modelManageText: {
    fontSize: 14,
    fontWeight: '500',
  },
  modelsPill: {
    height: 44,
  },
  modelsPillText: {
    fontSize: 15.5,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  emptyStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLogo: {
    width: 144,
    height: 144,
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 11,
  },
  composerShadow: {
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1.5,
  },
  composerInput: {
    fontSize: 16.5,
    lineHeight: 22,
    minHeight: 28,
    maxHeight: 112,
    paddingVertical: 0,
    paddingHorizontal: 2,
  },
  inputTapArea: {
    width: '100%',
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  composerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  circleAction: {
    width: 38,
    height: 38,
    borderWidth: 1,
  },
  modePill: {
    height: 38,
    borderWidth: 1,
  },
  modePillText: {
    fontSize: 14.5,
    fontWeight: '400',
    letterSpacing: -0.1,
  },
  primaryAction: {
    width: 38,
    height: 38,
  },
  primaryIconStack: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIconLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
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
  signOutWrap: {
    width: '100%',
  },
  signOutBtn: {
    height: 48,
    width: '100%',
  },
  signOutText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  navBarBackdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  downloaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
  },
  downloaderTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 50,
  },
  downloaderBackBtn: {
    width: 40,
    height: 40,
  },
  downloaderDoneBtn: {
    height: 36,
  },
  downloaderDoneText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
