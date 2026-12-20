import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    Image,
    Keyboard,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    View,
    useColorScheme,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { PAGE_SLIDE_DURATION, PAGE_SLIDE_EASING, useReduceMotion } from '../navigation/page-transition';
import { sendFreshNotificationNow, syncRivoNotifications } from '../notifications/rivo-notifications';
import type { LocalUserProfile } from '../setup-pages/user-profile';

const DEFAULT_PROFILE_AVATAR = require('../assets/default_profile_avatar.png');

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
    voiceName: string;
    voiceSpeed: number;
    backgroundVoice: boolean;
    incognitoChat: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
    appearance: 'system',
    accentId: 'default',
    notificationsEnabled: true,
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

const VOICE_CHOICES = ['Lessac (US)', 'Helio', 'Nova', 'Echo'];
const SPEED_CHOICES = [0.75, 1, 1.25, 1.5];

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
    const [clearedHint, setClearedHint] = useState('');
    const [notifSentHint, setNotifSentHint] = useState('');

    const slideAnim = useRef(new Animated.Value(0)).current;
    const subAnim = useRef(new Animated.Value(1)).current;

    useLayoutEffect(() => {
        if (!visible) return;
        Keyboard.dismiss();
        setRoute('main');
        setClearedHint('');
        subAnim.setValue(1);
        setMounted(true);
    }, [visible, subAnim]);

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
        subAnim.setValue(reduceMotion ? 1 : 0);
        setRoute(nextRoute);
    }, [route, reduceMotion, subAnim]);

    useLayoutEffect(() => {
        if (!visible || reduceMotion) {
            subAnim.setValue(1);
            return;
        }
        const animation = Animated.timing(subAnim, {
            toValue: 1,
            duration: PAGE_SLIDE_DURATION,
            easing: PAGE_SLIDE_EASING,
            useNativeDriver: true,
            isInteraction: false,
        });
        animation.start();
        return () => animation.stop();
    }, [route, visible, reduceMotion, subAnim]);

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
    const bg = isDark ? '#141517' : '#F3F4F6';
    const cardBg = isDark ? '#1E1F22' : '#FFFFFF';
    const circleBg = isDark ? '#27282C' : '#FFFFFF';
    const divider = isDark ? 'rgba(255, 255, 255, 0.065)' : 'rgba(15, 23, 42, 0.07)';
    const textPrimary = isDark ? '#F4F4F5' : '#0F172A';
    const muted = isDark ? '#8E939C' : '#64748B';
    const handleBlue = isDark ? '#4D8EFF' : '#2563EB';
    const danger = isDark ? '#F87171' : '#DC2626';

    const translateY = slideAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [screenHeight, 0],
    });
    const subTranslateX = subAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [route === 'main' ? -18 : 26, 0],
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

            <Animated.View
                style={[
                    styles.bodyWrap,
                    {
                        transform: [{ translateX: subTranslateX }],
                    },
                ]}
            >
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.scrollContent}
                >
                    {route === 'main' ? (
                        <>
                            <Pressable
                                onPress={() => goToRoute('info')}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                                }}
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
                                {renderChevron()}
                            </Pressable>

                            <Text style={[styles.sectionLabel, { color: muted }]}>
                                Rivo AI settings
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {renderRow(
                                    'Apps & tools',
                                    () => goToRoute('apps'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Rect x={3.5} y={3.5} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.8} />
                                        <Rect x={14} y={3.5} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.8} />
                                        <Rect x={3.5} y={14} width={6.5} height={6.5} rx={1.6} fill="none" stroke={textPrimary} strokeWidth={1.8} />
                                        <Path d="M17.25 14l3.25 3.25-3.25 3.25L14 17.25z" fill="none" stroke={textPrimary} strokeWidth={1.8} strokeLinejoin="round" />
                                    </Svg>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Voice',
                                    () => goToRoute('voice'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.85}
                                            strokeLinecap="round"
                                        />
                                    </Svg>,
                                )}
                            </View>

                            <Text style={[styles.sectionLabel, { color: muted }]}>
                                App settings
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {renderRow(
                                    'Notifications',
                                    () => goToRoute('notifications'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.8}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'App appearance',
                                    () => goToRoute('appearance'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Circle cx={12} cy={12} r={4} fill="none" stroke={textPrimary} strokeWidth={1.8} />
                                        <Path
                                            d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.8}
                                            strokeLinecap="round"
                                        />
                                    </Svg>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Accent color',
                                    () => goToRoute('accent'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 22 9.8C22 6 17.5 3 12 3z"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.75}
                                        />
                                        <Circle cx={8} cy={11} r={1} fill={textPrimary} />
                                        <Circle cx={11} cy={7.5} r={1} fill={textPrimary} />
                                        <Circle cx={15.5} cy={8.5} r={1} fill={textPrimary} />
                                    </Svg>,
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
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M12 3l7 4v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V7l7-4z"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.8}
                                            strokeLinejoin="round"
                                        />
                                    </Svg>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'App info',
                                    () => goToRoute('info'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Circle cx={12} cy={12} r={9} fill="none" stroke={textPrimary} strokeWidth={1.8} />
                                        <Path d="M12 11v5M12 8h.01" fill="none" stroke={textPrimary} strokeWidth={2} strokeLinecap="round" />
                                    </Svg>,
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Legal & safety',
                                    () => goToRoute('legal'),
                                    <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.8}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>,
                                )}
                            </View>

                            {onSignOut ? (
                                <View style={[styles.card, styles.signOutCard, { backgroundColor: cardBg }]}>
                                    {renderRow(
                                        'Sign out',
                                        () => {
                                            onClose();
                                            onSignOut();
                                        },
                                        undefined,
                                        <View />,
                                        true,
                                    )}
                                </View>
                            ) : null}
                        </>
                    ) : null}

                    {route === 'apps' ? (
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
                                            <View style={[styles.statusBadge, { backgroundColor: 'rgba(34, 197, 94, 0.14)' }]}>
                                                <Text style={styles.statusBadgeText}>On</Text>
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

                    {route === 'voice' ? (
                        <>
                            <Text style={[styles.sectionLabel, { color: muted }]}>
                                Voice controls
                            </Text>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                {VOICE_CHOICES.map((v, idx) => (
                                    <View key={v}>
                                        <Pressable
                                            onPress={() => updateSetting('voiceName', v)}
                                            style={styles.row}
                                        >
                                            <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                                {v}
                                            </Text>
                                            {renderRadio(settings.voiceName === v)}
                                        </Pressable>
                                        {idx < VOICE_CHOICES.length - 1 ? (
                                            <View style={[styles.divider, { backgroundColor: divider }]} />
                                        ) : null}
                                    </View>
                                ))}
                            </View>

                            <View style={[styles.card, styles.cardGap, { backgroundColor: cardBg }]}>
                                <View style={styles.speedHeader}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>Speed</Text>
                                    <Text style={[styles.rightValue, { color: textPrimary }]}>
                                        {`${settings.voiceSpeed}x`}
                                    </Text>
                                </View>
                                <View style={styles.speedRow}>
                                    {SPEED_CHOICES.map((s) => {
                                        const active = settings.voiceSpeed === s;
                                        return (
                                            <Pressable
                                                key={s}
                                                onPress={() => updateSetting('voiceSpeed', s)}
                                                style={[
                                                    styles.speedChip,
                                                    {
                                                        backgroundColor: active
                                                            ? activeAccent.color
                                                            : isDark
                                                                ? 'rgba(255,255,255,0.08)'
                                                                : 'rgba(15,23,42,0.06)',
                                                    },
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.speedChipText,
                                                        { color: active ? '#FFFFFF' : textPrimary },
                                                    ]}
                                                >
                                                    {`${s}x`}
                                                </Text>
                                            </Pressable>
                                        );
                                    })}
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

                    {route === 'notifications' ? (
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
                                        }).catch(() => { });
                                    }}
                                    trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                    thumbColor="#FFFFFF"
                                />
                            </View>
                            <View style={[styles.divider, { backgroundColor: divider }]} />
                            <Pressable
                                onPress={() => {
                                    setNotifSentHint('Sending...');
                                    sendFreshNotificationNow({
                                        profile,
                                        recentTopics,
                                    })
                                        .then((item) => {
                                            setNotifSentHint(item ? 'Sent' : 'Unavailable');
                                            setTimeout(() => setNotifSentHint(''), 2500);
                                        })
                                        .catch(() => {
                                            setNotifSentHint('');
                                        });
                                }}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={styles.row}
                            >
                                <View style={styles.flexCol}>
                                    <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                        Send fresh notification now
                                    </Text>
                                    <Text style={[styles.rowSub, { color: muted }]}>
                                        Generates a new non-repeating notification from your interests.
                                    </Text>
                                </View>
                                {notifSentHint ? (
                                    <Text style={[styles.rightValue, { color: activeAccent.color }]}>
                                        {notifSentHint}
                                    </Text>
                                ) : (
                                    renderChevron()
                                )}
                            </Pressable>
                        </View>
                    ) : null}

                    {route === 'appearance' ? (
                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            {(
                                [
                                    ['system', 'Automatic'],
                                    ['light', 'Light'],
                                    ['dark', 'Dark'],
                                ] as Array<[AppearanceMode, string]>
                            ).map(([id, label], idx, arr) => (
                                <View key={id}>
                                    <Pressable
                                        onPress={() => updateSetting('appearance', id)}
                                        style={styles.row}
                                    >
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            {label}
                                        </Text>
                                        {renderRadio(settings.appearance === id)}
                                    </Pressable>
                                    {idx < arr.length - 1 ? (
                                        <View style={[styles.divider, { backgroundColor: divider }]} />
                                    ) : null}
                                </View>
                            ))}
                        </View>
                    ) : null}

                    {route === 'accent' ? (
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

                    {route === 'privacy' ? (
                        <>
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                <View style={styles.row}>
                                    <View style={styles.flexCol}>
                                        <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                            Incognito chat
                                        </Text>
                                        <Text style={[styles.rowSub, { color: muted }]}>
                                            Do not save new conversations to history.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={settings.incognitoChat}
                                        onValueChange={(v) => updateSetting('incognitoChat', v)}
                                        trackColor={{ false: '#64748B55', true: activeAccent.color }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Clear recent media cache',
                                    () => {
                                        onClearMediaCache();
                                        setClearedHint('Recent media cache cleared.');
                                    },
                                )}
                                <View style={[styles.divider, { backgroundColor: divider }]} />
                                {renderRow(
                                    'Clear all chats',
                                    () => {
                                        onClearChats();
                                        setClearedHint('All saved chats cleared.');
                                    },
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

                    {route === 'info' ? (
                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            <View style={styles.infoRow}>
                                <Text style={[styles.rowLabel, { color: textPrimary }]}>App version</Text>
                                <Text style={[styles.rowSub, { color: muted }]}>0.1.0</Text>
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
                        </View>
                    ) : null}

                    {route === 'legal' ? (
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
                                {[
                                    'Terms of Service',
                                    'Privacy Policy',
                                    'Third-party notices',
                                    'Open-source licenses',
                                ].map((item, idx, arr) => (
                                    <View key={item}>
                                        <View style={styles.row}>
                                            <Text style={[styles.rowLabel, { color: textPrimary }]}>
                                                {item}
                                            </Text>
                                            {renderChevron()}
                                        </View>
                                        {idx < arr.length - 1 ? (
                                            <View style={[styles.divider, { backgroundColor: divider }]} />
                                        ) : null}
                                    </View>
                                ))}
                            </View>
                        </>
                    ) : null}
                </ScrollView>
            </Animated.View>
        </Animated.View>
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
        paddingHorizontal: 18,
        paddingBottom: 14,
    },
    circleBtn: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 18.5,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    bodyWrap: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: 18,
        paddingBottom: 32,
        paddingTop: 6,
    },
    profileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 18,
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 14,
        overflow: 'hidden',
    },
    profileAvatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
    },
    profileTextCol: {
        flex: 1,
        gap: 2,
    },
    profileName: {
        fontSize: 16,
        fontWeight: '500',
    },
    profileHandle: {
        fontSize: 13.5,
        fontWeight: '400',
    },
    sectionLabel: {
        fontSize: 13.5,
        fontWeight: '500',
        marginTop: 22,
        marginBottom: 8,
        marginLeft: 4,
    },
    card: {
        borderRadius: 18,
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
        paddingHorizontal: 16,
        paddingVertical: 15.5,
        gap: 16,
    },
    infoRow: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 3,
    },
    rowIcon: {
        width: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowLabel: {
        flex: 1,
        fontSize: 15.5,
        fontWeight: '400',
    },
    rowSub: {
        fontSize: 13,
        lineHeight: 18,
    },
    flexCol: {
        flex: 1,
        gap: 2,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: 16,
    },
    accentRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    accentDotSm: {
        width: 11,
        height: 11,
        borderRadius: 5.5,
    },
    accentSwatch: {
        width: 22,
        height: 22,
        borderRadius: 11,
    },
    rightValue: {
        fontSize: 14,
        fontWeight: '500',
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
    statusBadge: {
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    statusBadgeText: {
        color: '#22C55E',
        fontSize: 12,
        fontWeight: '600',
    },
    speedHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 14,
    },
    speedRow: {
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 16,
    },
    speedChip: {
        flex: 1,
        borderRadius: 999,
        paddingVertical: 9,
        alignItems: 'center',
    },
    speedChipText: {
        fontSize: 13.5,
        fontWeight: '600',
    },
    aboutAiCard: {
        paddingHorizontal: 16,
        paddingVertical: 16,
    },
    hintText: {
        fontSize: 13,
        fontWeight: '500',
        marginTop: 12,
        marginLeft: 8,
    },
});
