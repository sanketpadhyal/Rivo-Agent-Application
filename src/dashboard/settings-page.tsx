import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    Easing,
    Image,
    Keyboard,
    LayoutAnimation,
    Linking,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    UIManager,
    View,
    useColorScheme,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import BottomSheet from '../components/bottom-sheet';
import { PAGE_SLIDE_DURATION, PAGE_SLIDE_EASING, useReduceMotion } from '../navigation/page-transition';
import { syncRivoNotifications } from '../notifications/rivo-notifications';
import type { LocalUserProfile } from '../setup-pages/user-profile';

const DEFAULT_PROFILE_AVATAR = require('../assets/default_profile_avatar.png');
const SETTINGS_ICONS = {
    apps: require('../assets/settings-icons/apps.png'),
    voice: require('../assets/settings-icons/voice.png'),
    notifications: require('../assets/settings-icons/notifications.png'),
    appearance: require('../assets/settings-icons/appearance.png'),
    accent: require('../assets/settings-icons/accent.png'),
    privacy: require('../assets/settings-icons/privacy.png'),
    info: require('../assets/settings-icons/info.png'),
    legal: require('../assets/settings-icons/legal.png'),
};

export const APP_SETTINGS_KEY = '@rivo_app_settings_v1';

export type AppearanceMode = 'system' | 'light' | 'dark';

export interface AccentOption {
    id: string;
    label: string;
    color: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
    { id: 'default', label: 'Default', color: '#0088FF' },
    { id: 'green', label: 'Green', color: '#22C55E' },
    { id: 'teal', label: 'Teal', color: '#14B8A6' },
    { id: 'indigo', label: 'Indigo', color: '#6366F1' },
    { id: 'purple', label: 'Purple', color: '#8B5CF6' },
    { id: 'pink', label: 'Pink', color: '#EC4899' },
    { id: 'red', label: 'Red', color: '#EF4444' },
    { id: 'orange', label: 'Orange', color: '#F97316' },
    { id: 'yellow', label: 'Yellow', color: '#EAB308' },
    { id: 'mono', label: 'Mono', color: '#64748B' },
];

export interface AppSettings {
    appearance: AppearanceMode;
    accentId: string;
    notificationsEnabled: boolean;
    dailySparks?: boolean;
    downloadAlerts?: boolean;
    notificationIntervalMin?: number;
    voiceName: string;
    voiceSpeed: number;
    backgroundVoice: boolean;
    incognitoChat: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
    appearance: 'system',
    accentId: 'default',
    notificationsEnabled: true,
    dailySparks: true,
    downloadAlerts: true,
    notificationIntervalMin: 240,
    voiceName: 'Lessac (US)',
    voiceSpeed: 1,
    backgroundVoice: false,
    incognitoChat: false,
};

type SettingsRoute =
    | 'main'
    | 'apps'
    | 'voice'
    | 'appearance'
    | 'accent'
    | 'privacy'
    | 'info'
    | 'legal'
    | 'notifications';

interface SettingsPageProps {
    visible: boolean;
    onClose: () => void;
    displayName: string;
    photoUrl: string | null;
    email?: string | null;
    profile?: LocalUserProfile | null;
    recentTopics?: string[];
    settings: AppSettings;
    onChangeSettings: (next: AppSettings) => void;
    onClearChats: () => void;
    onClearMediaCache: () => void;
    onSignOut?: () => void | Promise<void>;
}

const SPEED_CHOICES = [0.75, 1, 1.25, 1.5];

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

const LEGAL_ITEMS: Array<{ title: string; body: string }> = [
    {
        title: 'Terms of Service',
        body: 'Rivo AI is an offline-first personal assistant built by Sanket Padhyal. Outputs and generated images are produced locally on your device and provided as-is — always verify critical facts, code, or calculations before relying on them.',
    },
    {
        title: 'Privacy Policy',
        body: 'Your prompts, chat history, documents, and generated images stay on your device. Rivo does not upload your offline conversations or media to external inference servers. Sign-in credentials are used solely for optional account authentication.',
    },
    {
        title: 'Third-party notices',
        body: 'On-device language and vision inference runs via llama.cpp (llama.rn). Local image generation uses stable-diffusion.cpp. Speech playback uses Android TextToSpeech.',
    },
    {
        title: 'Open-source licenses',
        body: 'Built with open-source libraries under MIT, Apache-2.0, and BSD licenses, including React Native, Expo, llama.rn, react-native-svg, and @react-native-async-storage/async-storage.',
    },
];

interface SegmentOption<T extends string | number> {
    value: T;
    label: string;
}

function SlidingSegmentControl<T extends string | number>({
    options,
    selectedValue,
    onSelect,
    accentColor,
    isDark,
    textPrimary,
}: {
    options: Array<SegmentOption<T>>;
    selectedValue: T;
    onSelect: (val: T) => void;
    accentColor: string;
    isDark: boolean;
    textPrimary: string;
}) {
    const [trackWidth, setTrackWidth] = useState(0);
    const activeIdx = Math.max(
        0,
        options.findIndex((o) => o.value === selectedValue),
    );
    const slideX = useRef(new Animated.Value(0)).current;
    const innerWidth = Math.max(0, trackWidth - 6);
    const itemWidth = options.length > 0 ? innerWidth / options.length : 0;

    useEffect(() => {
        if (itemWidth <= 0) return;
        Animated.spring(slideX, {
            toValue: activeIdx * itemWidth,
            tension: 240,
            friction: 24,
            useNativeDriver: true,
        }).start();
    }, [activeIdx, itemWidth, slideX]);

    return (
        <View
            onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
            style={[
                styles.segmentTrack,
                {
                    backgroundColor: isDark
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(15,23,42,0.06)',
                },
            ]}
        >
            {itemWidth > 0 ? (
                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.segmentThumb,
                        {
                            width: itemWidth,
                            backgroundColor: accentColor,
                            transform: [{ translateX: slideX }],
                        },
                    ]}
                />
            ) : null}
            {options.map((opt) => {
                const active = opt.value === selectedValue;
                return (
                    <Pressable
                        key={String(opt.value)}
                        onPress={() => onSelect(opt.value)}
                        style={styles.segmentItem}
                    >
                        <Text
                            style={[
                                styles.speedChipText,
                                { color: active ? '#FFFFFF' : textPrimary },
                            ]}
                        >
                            {opt.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

export default function SettingsPage({
    visible,
    onClose,
    displayName,
    photoUrl,
    email,
    profile,
    recentTopics,
    settings,
    onChangeSettings,
    onClearChats,
    onClearMediaCache,
    onSignOut,
}: SettingsPageProps) {
    const systemIsDark = useColorScheme() === 'dark';
    const isDark =
        settings.appearance === 'dark'
            ? true
            : settings.appearance === 'light'
                ? false
                : systemIsDark;
    const insets = useSafeAreaInsets();
    const { height: screenHeight } = useWindowDimensions();
    const reduceMotion = useReduceMotion();

    const [mounted, setMounted] = useState(visible);
    const [modalReady, setModalReady] = useState(false);
    const [route, setRoute] = useState<SettingsRoute>('main');
    const [subRoute, setSubRoute] = useState<SettingsRoute | null>(null);
    const [clearedHint, setClearedHint] = useState('');
    const [confirmAction, setConfirmAction] = useState<'media' | 'chats' | 'signout' | null>(null);
    const [expandedLegal, setExpandedLegal] = useState<string | null>(null);

    const slideAnim = useRef(new Animated.Value(0)).current;
    const subProgress = useRef(new Animated.Value(0)).current;
    const subAnimRef = useRef<Animated.CompositeAnimation | null>(null);

    useLayoutEffect(() => {
        if (!visible) return;
        Keyboard.dismiss();
        subAnimRef.current?.stop();
        setRoute('main');
        setSubRoute(null);
        setClearedHint('');
        setConfirmAction(null);
        setExpandedLegal(null);
        subProgress.setValue(0);
        setMounted(true);
    }, [visible, subProgress]);

    useEffect(() => {
        if (!mounted || !modalReady) return;
        const animation = Animated.timing(slideAnim, {
            toValue: visible ? 1 : 0,
            duration: reduceMotion ? 0 : PAGE_SLIDE_DURATION,
            easing: PAGE_SLIDE_EASING,
            useNativeDriver: true,
            isInteraction: false,
        });
        animation.start(({ finished }) => {
            if (finished && !visible) {
                setModalReady(false);
                setMounted(false);
            }
        });
        return () => animation.stop();
    }, [visible, mounted, modalReady, reduceMotion, slideAnim]);

    const goToRoute = useCallback((nextRoute: SettingsRoute) => {
        if (nextRoute === route) return;
        subAnimRef.current?.stop();
        if (nextRoute === 'main') {
            setRoute('main');
            if (reduceMotion) {
                subProgress.setValue(0);
                setSubRoute(null);
                return;
            }
            const anim = Animated.timing(subProgress, {
                toValue: 0,
                duration: 200,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
                isInteraction: false,
            });
            subAnimRef.current = anim;
            anim.start(({ finished }) => {
                if (finished) {
                    setSubRoute(null);
                }
            });
            return;
        }
        setRoute(nextRoute);
        setSubRoute(nextRoute);
        if (reduceMotion) {
            subProgress.setValue(1);
            return;
        }
        subProgress.setValue(0);
        requestAnimationFrame(() => {
            const anim = Animated.timing(subProgress, {
                toValue: 1,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
                isInteraction: false,
            });
            subAnimRef.current = anim;
            anim.start();
        });
    }, [route, reduceMotion, subProgress]);

    useEffect(() => {
        if (!visible) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (route !== 'main') {
                goToRoute('main');
                return true;
            }
            onClose();
            return true;
        });
        return () => sub.remove();
    }, [visible, route, goToRoute, onClose]);

    const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
        const next = { ...settings, [key]: value };
        onChangeSettings(next);
        AsyncStorage.setItem(APP_SETTINGS_KEY, JSON.stringify(next)).catch(() => { });
    };

    if (!mounted) return null;

    const activeAccent =
        ACCENT_OPTIONS.find((a) => a.id === settings.accentId) || ACCENT_OPTIONS[0];
    const bg = isDark ? '#141517' : '#F2F4F7';
    const cardBg = isDark ? '#1E1F22' : '#FFFFFF';
    const circleBg = isDark ? '#27282C' : '#FFFFFF';
    const divider = isDark ? 'rgba(255, 255, 255, 0.065)' : 'rgba(15, 23, 42, 0.065)';
    const textPrimary = isDark ? '#F4F4F5' : '#111827';
    const muted = isDark ? '#8E939C' : '#6B7280';
    const handleBlue = isDark ? '#4D8EFF' : '#2563EB';
    const danger = isDark ? '#F87171' : '#DC2626';

    const translateY = slideAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [screenHeight, 0],
    });
    const mainTranslateX = subProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -28],
    });
    const mainOpacity = subProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.15],
    });
    const subTranslateX = subProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [44, 0],
    });
    const subOpacity = subProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
    });

    const normalizedName = displayName
        .normalize('NFKD')
        .replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ]/g, (ch) => {
            const idx = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'.indexOf(ch);
            return idx >= 0 ? 'abcdefghijklmnopqrstuvwxyz'[idx] : ch;
        });
    const handleSlug =
        normalizedName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'rivo_user';
    const profileSubtitle = `@${handleSlug}`;

    const headerTitle: Record<SettingsRoute, string> = {
        main: 'Settings',
        apps: 'Apps & tools',
        voice: 'Voice',
        notifications: 'Notifications',
        appearance: 'App appearance',
        accent: 'Accent color',
        privacy: 'Data & privacy',
        info: 'App info',
        legal: 'Legal & safety',
    };

    const renderChevron = () => (
        <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
            <Path
                d="M9 18l6-6-6-6"
                fill="none"
                stroke={muted}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </Svg>
    );

    const renderRadio = (selected: boolean) => (
        <View
            style={[
                styles.radioOuter,
                {
                    borderColor: selected
                        ? activeAccent.color
                        : isDark
                            ? 'rgba(255,255,255,0.45)'
                            : 'rgba(15,23,42,0.4)',
                },
            ]}
        >
            {selected ? (
                <View style={[styles.radioInner, { backgroundColor: activeAccent.color }]} />
            ) : null}
        </View>
    );

    const renderRow = (
        label: string,
        onPress: () => void,
        icon?: React.ReactNode,
        right?: React.ReactNode,
        dangerText = false,
    ) => (
        <Pressable
            onPress={onPress}
            android_ripple={{
                color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
            }}
            style={styles.row}
        >
            {icon ? <View style={styles.rowIcon}>{icon}</View> : null}
            <Text
                style={[
                    styles.rowLabel,
                    { color: dangerText ? danger : textPrimary },
                ]}
            >
                {label}
            </Text>
            {right ?? renderChevron()}
        </Pressable>
    );

    return (
        <Modal
            visible={mounted}
            transparent
            statusBarTranslucent
            animationType="none"
            onShow={() => setModalReady(true)}
            onRequestClose={() => {
                if (route !== 'main') {
                    goToRoute('main');
                } else {
                    onClose();
                }
            }}
        >
        <Animated.View
            pointerEvents={visible ? 'auto' : 'none'}
            style={[
                styles.overlay,
                {
                    backgroundColor: bg,
                    transform: [{ translateY: reduceMotion ? 0 : translateY }],
                    paddingTop: insets.top + 8,
                    paddingBottom: Math.max(16, insets.bottom),
                },
            ]}
        >
            <View style={styles.header}>
                <Pressable
                    onPress={() => {
                        if (route !== 'main') {
                            goToRoute('main');
                        } else {
                            onClose();
                        }
                    }}
                    style={[
                        styles.circleBtn,
                        { backgroundColor: circleBg },
                    ]}
                    hitSlop={8}
                >
                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                        {route === 'main' ? (
                            <Path
                                d="M18 6L6 18M6 6l12 12"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={2}
                                strokeLinecap="round"
                            />
                        ) : (
                            <Path
                                d="M15 18l-6-6 6-6"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        )}
                    </Svg>
                </Pressable>
                <Text style={[styles.headerTitle, { color: textPrimary }]}>
                    {headerTitle[route]}
                </Text>
            </View>

            <View style={styles.bodyWrap}>
                <Animated.View
                    pointerEvents={route === 'main' ? 'auto' : 'none'}
                    style={[
                        styles.stackLayer,
                        {
                            opacity: reduceMotion ? (route === 'main' ? 1 : 0) : mainOpacity,
                            transform: [{ translateX: reduceMotion ? 0 : mainTranslateX }],
                        },
                    ]}
                >
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.scrollContent}
                    >
                            <View
                                style={[styles.profileCard, { backgroundColor: cardBg }]}
                            >
                                <Image
                                    source={photoUrl ? { uri: photoUrl } : DEFAULT_PROFILE_AVATAR}
                                    style={styles.profileAvatar}
                                />
                                <View style={styles.profileTextCol}>
                                    <Text style={[styles.profileName, { color: textPrimary }]}>
                                        {displayName}
                                    </Text>
                                    <Text
                                        numberOfLines={1}
                                        style={[styles.profileHandle, { color: handleBlue }]}
                                    >
                                        {profileSubtitle}
                                    </Text>
                                </View>
                            </View>

                            <Text style={[styles.sectionLabel, { color: muted }]}>
                                Rivo AI settings
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {renderRow(
                                    'Apps & tools',
                                    () => goToRoute('apps'),
                                    <Image
                                        source={SETTINGS_ICONS.apps}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Voice',
                                    () => goToRoute('voice'),
                                    <Image
                                        source={SETTINGS_ICONS.voice}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                            </View>

                            <Text style={[styles.sectionLabel, { color: muted }]}>
                                App settings
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {renderRow(
                                    'Notifications',
                                    () => goToRoute('notifications'),
                                    <Image
                                        source={SETTINGS_ICONS.notifications}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'App appearance',
                                    () => goToRoute('appearance'),
                                    <Image
                                        source={SETTINGS_ICONS.appearance}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Accent color',
                                    () => goToRoute('accent'),
                                    <Image
                                        source={SETTINGS_ICONS.accent}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                    <View style={styles.accentRight}>
                                        <View style={[styles.accentDotSm, { backgroundColor: activeAccent.color }]} />
                                        <Text style={[styles.rightValue, { color: muted }]}>
                                            {activeAccent.label}
                                        </Text>
                                        {renderChevron()}
                                    </View>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Data & privacy',
                                    () => goToRoute('privacy'),
                                    <Image
                                        source={SETTINGS_ICONS.privacy}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'App info',
                                    () => goToRoute('info'),
                                    <Image
                                        source={SETTINGS_ICONS.info}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Legal & safety',
                                    () => goToRoute('legal'),
                                    <Image
                                        source={SETTINGS_ICONS.legal}
                                        style={[styles.rowPngIcon, { tintColor: textPrimary }]}
                                    />,
                                )}
                            </View>

                            {onSignOut ? (
                                <View style={[styles.card, styles.signOutCard, { backgroundColor: cardBg }]}>
                                    {renderRow(
                                        'Sign out',
                                        () => setConfirmAction('signout'),
                                        <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                                                fill="none"
                                                stroke={danger}
                                                strokeWidth={2}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>,
                                        undefined,
                                        true,
                                    )}
                                </View>
                            ) : null}
                    </ScrollView>
                </Animated.View>

                {subRoute ? (
                    <Animated.View
                        pointerEvents={route !== 'main' ? 'auto' : 'none'}
                        style={[
                            styles.stackLayer,
                            {
                                backgroundColor: bg,
                                opacity: reduceMotion ? 1 : subOpacity,
                                transform: [{ translateX: reduceMotion ? 0 : subTranslateX }],
                            },
                        ]}
                    >
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={styles.scrollContent}
                        >
                            {subRoute === 'apps' ? (
                        <>
                            <Text style={[styles.pageHeroTitle, { color: textPrimary }]}>
                                Built-in offline tools
                            </Text>
                            <Text style={[styles.pageHeroSub, { color: muted }]}>
                                Everything runs locally on your device for full privacy.
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {[
                                    ['Local Chat Engine', 'llama.rn · Active'],
                                    ['Image Generator', 'Realistic Vision V6 Q8 · Active'],
                                    ['Image Reader', 'Offline vision'],
                                    ['Voice TTS', 'Indian English'],
                                ].map(([name, status], idx, arr) => (
                                    <View key={name}>
                                        <View style={styles.row}>
                                            <View style={styles.flexCol}>
                                                <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                                    {name}
                                                </Text>
                                                <Text style={[styles.rowSub, { color: muted }]}>
                                                    {status}
                                                </Text>
                                            </View>
                                            <View
                                                pointerEvents="none"
                                                accessible
                                                accessibilityRole="switch"
                                                accessibilityState={{ checked: true, disabled: true }}
                                                style={styles.appleToggleLockedOn}
                                            >
                                                <View style={styles.appleToggleThumb} />
                                            </View>
                                        </View>
                                        {idx < arr.length - 1 ? (
                                            <View style={[styles.divider, { backgroundColor: divider }]} />
                                        ) : null}
                                    </View>
                                ))}
                            </View>
                        </>
                    ) : null}

                    {subRoute === 'voice' ? (
                        <>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                <View style={styles.speedHeader}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>Speed</Text>
                                    <Text style={[styles.rightValue, { color: textPrimary }]}>
                                        {`${settings.voiceSpeed}x`}
                                    </Text>
                                </View>
                                <View style={styles.speedRow}>
                                    <SlidingSegmentControl
                                        options={SPEED_CHOICES.map((s) => ({
                                            value: s,
                                            label: `${s}x`,
                                        }))}
                                        selectedValue={settings.voiceSpeed}
                                        onSelect={(s) => updateSetting('voiceSpeed', s)}
                                        accentColor={activeAccent.color}
                                        isDark={isDark}
                                        textPrimary={textPrimary}
                                    />
                                </View>
                            </View>

                            <View style={[styles.card, styles.cardGap, { backgroundColor: cardBg }]}>
                                <View style={styles.row}>
                                    <View style={styles.flexCol}>
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            Background conversations
                                        </Text>
                                        <Text style={[styles.rowSub, { color: muted }]}>
                                            Keep voice active while using other apps.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={settings.backgroundVoice}
                                        onValueChange={(v) => updateSetting('backgroundVoice', v)}
                                        trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                            </View>
                        </>
                    ) : null}

                    {subRoute === 'notifications' ? (
                        <>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                <View style={styles.row}>
                                    <View style={styles.flexCol}>
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            Periodic Rivo AI updates
                                        </Text>
                                        <Text style={[styles.rowSub, { color: muted }]}>
                                            Receive fresh AI prompts, quizzes, and alerts over time.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={settings.notificationsEnabled}
                                        onValueChange={(v) => {
                                            updateSetting('notificationsEnabled', v);
                                            syncRivoNotifications({
                                                enabled: v,
                                                profile,
                                                recentTopics,
                                                intervalMinutes: settings.notificationIntervalMin ?? 240,
                                            }).catch(() => { });
                                        }}
                                        trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                <View style={styles.row}>
                                    <View style={styles.flexCol}>
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            Daily AI sparks & quizzes
                                        </Text>
                                        <Text style={[styles.rowSub, { color: muted }]}>
                                            Tailored ideas based on your interests and recent chats.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={settings.dailySparks ?? true}
                                        onValueChange={(v) => updateSetting('dailySparks', v)}
                                        trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                <View style={styles.row}>
                                    <View style={styles.flexCol}>
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            Download & gallery alerts
                                        </Text>
                                        <Text style={[styles.rowSub, { color: muted }]}>
                                            Notify when models finish or HD images save to Gallery.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={settings.downloadAlerts ?? true}
                                        onValueChange={(v) => updateSetting('downloadAlerts', v)}
                                        trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                            </View>

                            <View style={[styles.card, styles.cardGap, { backgroundColor: cardBg }]}>
                                <View style={styles.speedHeader}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>Frequency</Text>
                                    <Text style={[styles.rightValue, { color: muted }]}>
                                        {settings.notificationIntervalMin === 120
                                            ? 'Every 2h'
                                            : settings.notificationIntervalMin === 480
                                                ? 'Every 8h'
                                                : settings.notificationIntervalMin === 1440
                                                    ? 'Daily'
                                                    : 'Every 4h'}
                                    </Text>
                                </View>
                                <View style={styles.speedRow}>
                                    <SlidingSegmentControl
                                        options={[
                                            { value: 120, label: '2h' },
                                            { value: 240, label: '4h' },
                                            { value: 480, label: '8h' },
                                            { value: 1440, label: 'Daily' },
                                        ]}
                                        selectedValue={settings.notificationIntervalMin ?? 240}
                                        onSelect={(mins) => {
                                            updateSetting('notificationIntervalMin', mins);
                                            if (settings.notificationsEnabled) {
                                                syncRivoNotifications({
                                                    enabled: true,
                                                    profile,
                                                    recentTopics,
                                                    intervalMinutes: mins,
                                                }).catch(() => { });
                                            }
                                        }}
                                        accentColor={activeAccent.color}
                                        isDark={isDark}
                                        textPrimary={textPrimary}
                                    />
                                </View>
                            </View>
                        </>
                    ) : null}

                    {subRoute === 'appearance' ? (
                        <>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {(
                                    [
                                        ['system', 'Automatic'],
                                        ['light', 'Light'],
                                        ['dark', 'Dark'],
                                    ] as Array<[AppearanceMode, string]>
                                ).map(([id, label], idx, arr) => {
                                    const isLocked = id !== 'system';
                                    return (
                                        <View key={id}>
                                            <Pressable
                                                disabled={isLocked}
                                                pointerEvents={isLocked ? 'none' : 'auto'}
                                                onPress={() => {
                                                    if (!isLocked) {
                                                        updateSetting('appearance', 'system');
                                                    }
                                                }}
                                                style={[
                                                    styles.row,
                                                    isLocked ? { opacity: 0.38 } : null,
                                                ]}
                                            >
                                                <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                                    {label}
                                                </Text>
                                                {renderRadio(id === 'system')}
                                            </Pressable>
                                            {idx < arr.length - 1 ? (
                                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                            ) : null}
                                        </View>
                                    );
                                })}
                            </View>
                            <Text style={[styles.hintText, { color: muted }]}>
                                Only system theme will be applied.
                            </Text>
                        </>
                    ) : null}

                    {subRoute === 'accent' ? (
                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            {ACCENT_OPTIONS.map((opt, idx) => (
                                <View key={opt.id}>
                                    <Pressable
                                        onPress={() => updateSetting('accentId', opt.id)}
                                        style={styles.row}
                                    >
                                        <View style={[styles.accentSwatch, { backgroundColor: opt.color }]} />
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            {opt.label}
                                        </Text>
                                        {renderRadio(settings.accentId === opt.id)}
                                    </Pressable>
                                    {idx < ACCENT_OPTIONS.length - 1 ? (
                                        <View style={[styles.divider, { backgroundColor: divider }]} />
                                    ) : null}
                                </View>
                            ))}
                        </View>
                    ) : null}

                    {subRoute === 'privacy' ? (
                        <>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {renderRow(
                                    'Clear recent media cache',
                                    () => setConfirmAction('media'),
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Clear all chats',
                                    () => setConfirmAction('chats'),
                                    undefined,
                                    <View />,
                                    true,
                                )}
                            </View>
                            {clearedHint ? (
                                <Text style={[styles.hintText, { color: activeAccent.color }]}>
                                    {clearedHint}
                                </Text>
                            ) : null}
                        </>
                    ) : null}

                    {subRoute === 'info' ? (
                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            <View style={styles.infoRow}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>App version</Text>
                                <Text style={[styles.rowSub, { color: muted }]}>4.0.0</Text>
                            </View>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <View style={styles.infoRow}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>App language</Text>
                                <Text style={[styles.rowSub, { color: muted }]}>English (United States)</Text>
                            </View>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <View style={styles.infoRow}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>Built by</Text>
                                <Text style={[styles.rowSub, { color: muted }]}>Sanket Padhyal</Text>
                            </View>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <View style={styles.infoRow}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>Runtime</Text>
                                <Text style={[styles.rowSub, { color: muted }]}>
                                    100% offline · llama.rn + stable-diffusion.cpp
                                </Text>
                            </View>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <Pressable
                                onPress={() => Linking.openURL('https://github.com/sanketpadhyal').catch(() => { })}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={styles.row}
                            >
                                <View style={styles.flexCol}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>GitHub</Text>
                                    <Text style={[styles.rowSub, { color: handleBlue }]}>
                                        @sanketpadhyal
                                    </Text>
                                </View>
                                {renderChevron()}
                            </Pressable>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <Pressable
                                onPress={() =>
                                    Linking.openURL(
                                        'https://github.com/sanketpadhyal/Rivo-Agent-Application',
                                    ).catch(() => { })
                                }
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={styles.row}
                            >
                                <View style={styles.flexCol}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                        Project repository
                                    </Text>
                                    <Text
                                        numberOfLines={1}
                                        style={[styles.rowSub, { color: handleBlue }]}
                                    >
                                        github.com/sanketpadhyal/Rivo-Agent-Application
                                    </Text>
                                </View>
                                {renderChevron()}
                            </Pressable>
                        </View>
                    ) : null}

                    {subRoute === 'legal' ? (
                        <>
                            <View style={[styles.card, styles.aboutAiCard, { backgroundColor: cardBg }]}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                    About AI messages
                                </Text>
                                <Text style={[styles.rowSub, { color: muted, marginTop: 4 }]}>
                                    Responses and images are generated locally by on-device AI models. Some outputs may be inaccurate — verify important details.
                                </Text>
                            </View>
                            <View style={[styles.card, styles.cardGap, { backgroundColor: cardBg }]}>
                                {LEGAL_ITEMS.map((item, idx, arr) => {
                                    const isOpen = expandedLegal === item.title;
                                    return (
                                        <View key={item.title}>
                                            <Pressable
                                                onPress={() => {
                                                    LayoutAnimation.configureNext(
                                                        LayoutAnimation.Presets.easeInEaseOut,
                                                    );
                                                    setExpandedLegal((prev) =>
                                                        prev === item.title ? null : item.title,
                                                    );
                                                }}
                                                android_ripple={{
                                                    color: isDark
                                                        ? 'rgba(255,255,255,0.06)'
                                                        : 'rgba(15,23,42,0.05)',
                                                }}
                                                style={styles.row}
                                            >
                                                <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                                    {item.title}
                                                </Text>
                                                <View
                                                    style={{
                                                        transform: [{ rotate: isOpen ? '90deg' : '0deg' }],
                                                    }}
                                                >
                                                    {renderChevron()}
                                                </View>
                                            </Pressable>
                                            {isOpen ? (
                                                <View style={styles.legalExpandedBody}>
                                                    <Text style={[styles.rowSub, { color: muted }]}>
                                                        {item.body}
                                                    </Text>
                                                </View>
                                            ) : null}
                                            {idx < arr.length - 1 ? (
                                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                            ) : null}
                                        </View>
                                    );
                                })}
                            </View>
                        </>
                    ) : null}
                        </ScrollView>
                    </Animated.View>
                ) : null}
            </View>
        </Animated.View>
        <BottomSheet
            visible={confirmAction !== null}
            onClose={() => setConfirmAction(null)}
            header={
                <Text style={[styles.confirmTitle, { color: textPrimary }]}>
                    {confirmAction === 'chats'
                        ? 'Clear all chats?'
                        : confirmAction === 'signout'
                            ? 'Sign out?'
                            : 'Clear recent media cache?'}
                </Text>
            }
            footer={
                <View style={styles.confirmActions}>
                    <Pressable
                        onPress={() => setConfirmAction(null)}
                        android_ripple={{
                            color: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                        }}
                        style={[
                            styles.confirmBtn,
                            {
                                backgroundColor: isDark
                                    ? 'rgba(255,255,255,0.09)'
                                    : 'rgba(15,23,42,0.07)',
                            },
                        ]}
                    >
                        <Text style={[styles.confirmBtnText, { color: textPrimary }]}>
                            Cancel
                        </Text>
                    </Pressable>
                    <Pressable
                        onPress={() => {
                            const action = confirmAction;
                            setConfirmAction(null);
                            if (action === 'chats') {
                                onClearChats();
                                setClearedHint('All saved chats cleared.');
                            } else if (action === 'media') {
                                onClearMediaCache();
                                setClearedHint('Recent media cache cleared.');
                            } else if (action === 'signout') {
                                onClose();
                                onSignOut?.();
                            }
                        }}
                        android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
                        style={[
                            styles.confirmBtn,
                            { backgroundColor: '#DC2626' },
                        ]}
                    >
                        <Text style={[styles.confirmBtnText, { color: '#FFFFFF' }]}>
                            {confirmAction === 'chats'
                                ? 'Clear all'
                                : confirmAction === 'signout'
                                    ? 'Sign out'
                                    : 'Clear cache'}
                        </Text>
                    </Pressable>
                </View>
            }
        >
            <Text style={[styles.confirmBody, { color: muted }]}>
                {confirmAction === 'chats'
                    ? 'Are you sure you want to permanently delete all saved conversations? This action cannot be undone.'
                    : confirmAction === 'signout'
                        ? 'Are you sure you want to sign out of your Rivo AI account? Your local models will remain on your device.'
                        : 'Are you sure you want to clear cached recent media? Generated images saved to your Gallery will remain safe.'}
            </Text>
        </BottomSheet>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 80,
        elevation: 20,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 14,
        paddingBottom: 14,
    },
    circleBtn: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 20.5,
        fontWeight: '600',
        letterSpacing: -0.25,
    },
    bodyWrap: {
        flex: 1,
        position: 'relative',
    },
    stackLayer: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    },
    scrollContent: {
        paddingHorizontal: 14,
        paddingBottom: 36,
        paddingTop: 8,
    },
    profileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 24,
        paddingHorizontal: 16,
        paddingVertical: 16,
        gap: 15,
        overflow: 'hidden',
    },
    profileAvatar: {
        width: 54,
        height: 54,
        borderRadius: 27,
    },
    profileTextCol: {
        flex: 1,
        gap: 3,
    },
    profileName: {
        fontSize: 18,
        fontWeight: '500',
    },
    profileHandle: {
        fontSize: 14.5,
        fontWeight: '400',
    },
    sectionLabel: {
        fontSize: 15.5,
        fontWeight: '500',
        marginTop: 22,
        marginBottom: 10,
        marginLeft: 4,
    },
    card: {
        borderRadius: 24,
        overflow: 'hidden',
    },
    cardGap: {
        marginTop: 14,
    },
    signOutCard: {
        marginTop: 18,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingVertical: 18.5,
        gap: 16,
    },
    infoRow: {
        paddingHorizontal: 18,
        paddingVertical: 15,
        gap: 3,
    },
    rowIcon: {
        width: 26,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowPngIcon: {
        width: 25,
        height: 25,
        resizeMode: 'contain',
    },
    rowLabel: {
        flex: 1,
        fontSize: 17.5,
        fontWeight: '400',
    },
    rowSub: {
        fontSize: 14,
        lineHeight: 20,
    },
    flexCol: {
        flex: 1,
        gap: 2,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: 18,
    },
    accentRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    accentDotSm: {
        width: 13,
        height: 13,
        borderRadius: 6.5,
    },
    accentSwatch: {
        width: 22,
        height: 22,
        borderRadius: 11,
    },
    rightValue: {
        fontSize: 16,
        fontWeight: '400',
    },
    radioOuter: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    radioInner: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    pageHeroTitle: {
        fontSize: 22,
        fontWeight: '700',
        textAlign: 'center',
        marginTop: 8,
    },
    pageHeroSub: {
        fontSize: 14,
        textAlign: 'center',
        marginTop: 6,
        marginBottom: 20,
        paddingHorizontal: 16,
        lineHeight: 20,
    },
    appleToggleLockedOn: {
        width: 50,
        height: 30,
        borderRadius: 15,
        backgroundColor: '#34C759',
        padding: 2,
        justifyContent: 'center',
        alignItems: 'flex-end',
        opacity: 0.45,
    },
    appleToggleThumb: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: '#FFFFFF',
    },
    speedHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 14,
    },
    speedRow: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 16,
    },
    segmentTrack: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        padding: 3,
        position: 'relative',
    },
    segmentThumb: {
        position: 'absolute',
        top: 3,
        bottom: 3,
        left: 3,
        borderRadius: 999,
    },
    segmentItem: {
        flex: 1,
        paddingVertical: 8,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    speedChipText: {
        fontSize: 13.5,
        fontWeight: '600',
    },
    aboutAiCard: {
        paddingHorizontal: 16,
        paddingVertical: 16,
    },
    legalExpandedBody: {
        paddingHorizontal: 18,
        paddingBottom: 16,
        paddingTop: 2,
    },
    hintText: {
        fontSize: 13,
        fontWeight: '500',
        marginTop: 12,
        marginLeft: 8,
    },
    confirmTitle: {
        fontSize: 19,
        fontWeight: '600',
    },
    confirmBody: {
        fontSize: 15,
        lineHeight: 22,
        paddingHorizontal: 4,
        paddingBottom: 10,
    },
    confirmActions: {
        flexDirection: 'row',
        gap: 12,
        paddingHorizontal: 18,
        paddingTop: 4,
        paddingBottom: 6,
    },
    confirmBtn: {
        flex: 1,
        height: 48,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    confirmBtnText: {
        fontSize: 15.5,
        fontWeight: '600',
    },
});
