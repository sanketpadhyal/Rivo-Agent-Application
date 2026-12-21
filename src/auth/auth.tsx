import React, { useEffect, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    Image,
    Linking,
    Pressable,
    StyleSheet,
    Text,
    View,
    useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import UniversalLoader from '../universal-loader';
import LegalSheet, { type LegalDocType } from './legal-sheet';
import {
    completeGoogleSignInWithIdToken,
    formatGoogleSignInError,
    pickGoogleIdToken,
    signInWithGoogle,
} from './google-auth';

export interface AuthScreenProps {
    onGooglePress?: () => void | Promise<void>;
}

function GoogleIcon({ size = 18 }: { size?: number }) {
    return (
        <View style={styles.googleBadge}>
            <Svg width={size} height={size} viewBox="0 0 24 24">
                <Path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <Path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <Path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <Path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
            </Svg>
        </View>
    );
}

export default function AuthScreen({ onGooglePress }: AuthScreenProps) {
    const insets = useSafeAreaInsets();
    const isDark = useColorScheme() === 'dark';
    const [accepted, setAccepted] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [legalSheet, setLegalSheet] = useState<{ visible: boolean; tab: LegalDocType }>({
        visible: false,
        tab: 'terms',
    });

    const checkProgress = useRef(new Animated.Value(0)).current;
    const boxScale = useRef(new Animated.Value(1)).current;
    const buttonColorProgress = useRef(new Animated.Value(0)).current;
    const enterOpacity = useRef(new Animated.Value(0)).current;
    const enterScale = useRef(new Animated.Value(1.05)).current;
    const enterY = useRef(new Animated.Value(12)).current;
    const logoOpacity = useRef(new Animated.Value(0)).current;
    const logoScale = useRef(new Animated.Value(1.16)).current;
    const veilOpacity = useRef(new Animated.Value(1)).current;
    const [showVeil, setShowVeil] = useState(true);
    const [pendingIdToken, setPendingIdToken] = useState<string | null>(null);
    const acceptedRef = useRef(accepted);
    const didAutoPromptRef = useRef(false);

    useEffect(() => {
        acceptedRef.current = accepted;
    }, [accepted]);

    useEffect(() => {
        if (didAutoPromptRef.current || onGooglePress) return undefined;
        didAutoPromptRef.current = true;
        let active = true;
        const timer = setTimeout(async () => {
            if (!active) return;
            setSubmitting(true);
            try {
                const idToken = await pickGoogleIdToken();
                if (!active || !idToken) return;
                if (acceptedRef.current) {
                    await completeGoogleSignInWithIdToken(idToken);
                } else {
                    setPendingIdToken(idToken);
                    setLegalSheet({ visible: true, tab: 'privacy' });
                }
            } catch {
            } finally {
                if (active) setSubmitting(false);
            }
        }, 460);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [onGooglePress]);

    useEffect(() => {
        Animated.parallel([
            Animated.timing(enterOpacity, {
                toValue: 1,
                duration: 400,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: true,
            }),
            Animated.timing(enterY, {
                toValue: 0,
                duration: 420,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: true,
            }),
            Animated.spring(enterScale, {
                toValue: 1,
                damping: 24,
                stiffness: 210,
                mass: 0.85,
                useNativeDriver: true,
            }),
            Animated.timing(logoOpacity, {
                toValue: 1,
                duration: 500,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: true,
            }),
            Animated.spring(logoScale, {
                toValue: 1,
                damping: 22,
                stiffness: 180,
                mass: 0.9,
                useNativeDriver: true,
            }),
            Animated.timing(veilOpacity, {
                toValue: 0,
                duration: 460,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
        ]).start(({ finished }) => {
            if (finished) setShowVeil(false);
        });
    }, [enterOpacity, enterScale, enterY, logoOpacity, logoScale, veilOpacity]);

    useEffect(() => {
        Animated.parallel([
            Animated.spring(checkProgress, {
                toValue: accepted ? 1 : 0,
                damping: 18,
                stiffness: 280,
                mass: 0.7,
                useNativeDriver: true,
            }),
            Animated.sequence([
                Animated.timing(boxScale, {
                    toValue: 0.85,
                    duration: 75,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.spring(boxScale, {
                    toValue: 1,
                    damping: 12,
                    stiffness: 320,
                    mass: 0.6,
                    useNativeDriver: true,
                }),
            ]),
            Animated.timing(buttonColorProgress, {
                toValue: accepted && !submitting ? 1 : 0,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: false,
            }),
        ]).start();
    }, [accepted, submitting, checkProgress, boxScale, buttonColorProgress]);

    const checkScale = checkProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.4, 1],
    });
    const animatedButtonBg = buttonColorProgress.interpolate({
        inputRange: [0, 1],
        outputRange: isDark ? ['#1B2B30', '#0A84FF'] : ['#E2E8F0', '#007AFF'],
    });
    const animatedButtonBorder = buttonColorProgress.interpolate({
        inputRange: [0, 1],
        outputRange: isDark ? ['#283C42', '#0A84FF'] : ['#CBD5E1', '#007AFF'],
    });

    const openLegalSheet = (tab: LegalDocType) => {
        setLegalSheet({ visible: true, tab });
    };

    const closeLegalSheet = () => {
        setPendingIdToken(null);
        setLegalSheet((prev) => ({ ...prev, visible: false }));
    };

    const handleAcceptLegal = async () => {
        setAccepted(true);
        const tokenToComplete = pendingIdToken;
        setPendingIdToken(null);
        setLegalSheet((prev) => ({ ...prev, visible: false }));
        if (!tokenToComplete) return;
        setErrorMessage(null);
        setSubmitting(true);
        try {
            await completeGoogleSignInWithIdToken(tokenToComplete);
        } catch (error) {
            const message = formatGoogleSignInError(error);
            if (message) {
                setErrorMessage(message);
            }
        } finally {
            setSubmitting(false);
        }
    };

    const canContinue = accepted && !submitting;

    const handleGooglePress = async () => {
        if (!canContinue) return;
        setErrorMessage(null);
        setSubmitting(true);
        try {
            if (onGooglePress) {
                await onGooglePress();
            } else {
                await signInWithGoogle();
            }
        } catch (error) {
            const message = formatGoogleSignInError(error);
            if (message) {
                setErrorMessage(message);
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <View
            style={[
                styles.root,
                { backgroundColor: isDark ? '#131F22' : '#FFFFFF' },
            ]}
        >
            <Animated.View
                style={[
                    styles.container,
                    {
                        paddingTop: insets.top,
                        paddingBottom: insets.bottom,
                        paddingLeft: insets.left + 24,
                        paddingRight: insets.right + 24,
                        opacity: enterOpacity,
                        transform: [{ scale: enterScale }, { translateY: enterY }],
                    },
                ]}
            >
            <View style={styles.logoWrap}>
                <Animated.Image
                    source={require('../assets/rivo.png')}
                    accessibilityLabel="Rivo"
                    style={[
                        styles.logo,
                        {
                            opacity: logoOpacity,
                            transform: [{ scale: logoScale }],
                        },
                    ]}
                    resizeMode="contain"
                />
            </View>

            <View style={styles.content}>
                <Text style={[styles.title, isDark && styles.titleDark]}>
                    Log in or create an account
                </Text>

                <View style={styles.permissionRow}>
                    <Pressable
                        onPress={() => setAccepted((prev) => !prev)}
                        disabled={submitting}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: accepted }}
                        hitSlop={8}
                    >
                        <Animated.View
                            style={[
                                styles.checkbox,
                                isDark && styles.checkboxDark,
                                accepted && styles.checkboxChecked,
                                { transform: [{ scale: boxScale }] },
                            ]}
                        >
                            <Animated.View
                                style={{
                                    opacity: checkProgress,
                                    transform: [{ scale: checkScale }],
                                }}
                            >
                                <Svg width={13} height={13} viewBox="0 0 24 24">
                                    <Path
                                        fill="none"
                                        stroke="#FFFFFF"
                                        strokeWidth={3.2}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M5 13l4 4L19 7"
                                    />
                                </Svg>
                            </Animated.View>
                        </Animated.View>
                    </Pressable>
                    <Text style={[styles.permissionText, isDark && styles.permissionTextDark]}>
                        <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
                            I agree to the{' '}
                        </Text>
                        <Text
                            onPress={() => openLegalSheet('terms')}
                            style={[styles.permissionLink, isDark && styles.permissionLinkDark]}
                        >
                            Terms of Service
                        </Text>
                        <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
                            {' & '}
                        </Text>
                        <Text
                            onPress={() => openLegalSheet('privacy')}
                            style={[styles.permissionLink, isDark && styles.permissionLinkDark]}
                        >
                            Privacy Policy
                        </Text>
                        <Text onPress={() => !submitting && setAccepted((prev) => !prev)}>
                            {' and grant permission to access my basic Google profile to sign in.'}
                        </Text>
                    </Text>
                </View>

                <UniversalButton
                    onPress={handleGooglePress}
                    disabled={!canContinue}
                    pressedScale={0.96}
                    pressedOpacity={0.88}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Google"
                >
                    <Animated.View
                        style={[
                            styles.googleButton,
                            {
                                backgroundColor: animatedButtonBg,
                                borderColor: animatedButtonBorder,
                            },
                        ]}
                    >
                        {submitting ? (
                            <UniversalLoader size="mini" color="#FFFFFF" label="Signing in" />
                        ) : (
                            <View style={[styles.buttonInner, !canContinue && styles.buttonInnerDisabled]}>
                                <GoogleIcon size={17} />
                                <Text
                                    style={[
                                        styles.googleButtonText,
                                        !canContinue &&
                                        (isDark
                                            ? styles.googleButtonTextMutedDark
                                            : styles.googleButtonTextMutedLight),
                                    ]}
                                >
                                    Continue with Google
                                </Text>
                            </View>
                        )}
                    </Animated.View>
                </UniversalButton>

                {errorMessage ? (
                    <Text style={[styles.errorText, isDark && styles.errorTextDark]}>
                        {errorMessage}
                    </Text>
                ) : null}
            </View>

            <View style={styles.bottomFooter}>
                <UniversalButton
                    onPress={() =>
                        Linking.openURL('https://github.com/sanketpadhyal/Rivo-Agent-Application')
                    }
                    pressedScale={0.96}
                    pressedOpacity={0.65}
                    accessibilityRole="link"
                    accessibilityLabel="Open Source on GitHub"
                    style={styles.footerAppleLink}
                >
                    <Svg width={15} height={15} viewBox="0 0 24 24">
                        <Path
                            fill="none"
                            stroke={isDark ? '#0A84FF' : '#007AFF'}
                            strokeWidth={2.1}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9"
                        />
                    </Svg>
                    <Text style={[styles.footerAppleText, isDark && styles.footerAppleTextDark]}>
                        Rivo Open Source
                    </Text>
                    <Svg width={13} height={13} viewBox="0 0 24 24">
                        <Path
                            fill="none"
                            stroke={isDark ? '#0A84FF' : '#007AFF'}
                            strokeWidth={2.4}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M9 6l6 6-6 6"
                        />
                    </Svg>
                </UniversalButton>
            </View>

            <LegalSheet
                visible={legalSheet.visible}
                initialTab={legalSheet.tab}
                onClose={closeLegalSheet}
                onAccept={handleAcceptLegal}
            />
            </Animated.View>

            {showVeil ? (
                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.frostedVeil,
                        {
                            backgroundColor: isDark
                                ? 'rgba(19, 31, 34, 0.86)'
                                : 'rgba(255, 255, 255, 0.88)',
                            opacity: veilOpacity,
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
    container: {
        flex: 1,
    },
    frostedVeil: {
        ...StyleSheet.absoluteFill,
    },
    logoWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingBottom: 24,
    },
    logo: {
        width: 156,
        height: 156,
    },
    content: {
        flex: 1.1,
        width: '100%',
        maxWidth: 400,
        alignSelf: 'center',
        justifyContent: 'flex-start',
        paddingTop: 8,
    },
    title: {
        fontSize: 22,
        fontWeight: '700',
        letterSpacing: -0.3,
        color: '#0F172A',
        textAlign: 'center',
        marginBottom: 22,
    },
    titleDark: {
        color: '#F8FAFC',
    },
    permissionRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        paddingHorizontal: 4,
        marginBottom: 22,
    },
    checkbox: {
        width: 22,
        height: 22,
        borderRadius: 6,
        borderWidth: 1.8,
        borderColor: '#CBD5E1',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 1,
    },
    checkboxDark: {
        borderColor: '#334850',
        backgroundColor: '#1B2B30',
    },
    checkboxChecked: {
        borderColor: '#1877F2',
        backgroundColor: '#1877F2',
    },
    permissionText: {
        flex: 1,
        fontSize: 13.5,
        lineHeight: 19,
        color: '#475569',
        fontWeight: '500',
    },
    permissionTextDark: {
        color: '#94A3B8',
    },
    permissionLink: {
        color: '#1877F2',
        fontWeight: '700',
        textDecorationLine: 'underline',
    },
    permissionLinkDark: {
        color: '#4DA3FF',
    },
    googleButton: {
        height: 54,
        borderRadius: 999,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 22,
    },
    buttonInner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
    },
    buttonInnerDisabled: {
        opacity: 0.7,
    },
    googleBadge: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    googleButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
        letterSpacing: -0.1,
    },
    googleButtonTextMutedLight: {
        color: '#64748B',
    },
    googleButtonTextMutedDark: {
        color: '#94A3B8',
    },
    errorText: {
        marginTop: 14,
        fontSize: 13.5,
        fontWeight: '500',
        lineHeight: 19,
        color: '#DC2626',
        textAlign: 'center',
    },
    errorTextDark: {
        color: '#F87171',
    },
    bottomFooter: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: 22,
    },
    footerAppleLink: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 14,
        paddingVertical: 8,
    },
    footerAppleText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#007AFF',
        letterSpacing: -0.1,
    },
    footerAppleTextDark: {
        color: '#0A84FF',
    },
});
