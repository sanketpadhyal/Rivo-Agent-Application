import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import UniversalLoader from '../universal-loader';
import LegalSheet, { type LegalDocType } from './legal-sheet';
import { formatGoogleSignInError, signInWithGoogle } from './google-auth';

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
    });

    const checkProgress = useRef(new Animated.Value(0)).current;
    const boxScale = useRef(new Animated.Value(1)).current;
    const buttonColorProgress = useRef(new Animated.Value(0)).current;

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
        setLegalSheet((prev) => ({ ...prev, visible: false }));
    };

    const handleAcceptLegal = () => {
        setAccepted(true);
        closeLegalSheet();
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
        }
    };

    return (
        <View
            style={[
                styles.container,
                {
                    backgroundColor: isDark ? '#131F22' : '#FFFFFF',
                    paddingTop: insets.top,
                    paddingBottom: insets.bottom,
                    paddingLeft: insets.left + 24,
                    paddingRight: insets.right + 24,
                },
            ]}
        >
            <View style={styles.logoWrap}>
                <Image
                    source={require('../assets/rivo.png')}
                    accessibilityLabel="Rivo"
                    style={styles.logo}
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

    {
        errorMessage?(
          <Text style = { [styles.errorText, isDark && styles.errorTextDark]} >
                { errorMessage }
          </Text>
        ) : null
}
      </View >

            <View style={styles.bottomFooter}>
                <UniversalButton
                    onPress={() =>
                    </Svg>
                </UniversalButton>
            </View>

            <LegalSheet
                visible={legalSheet.visible}
                initialTab={legalSheet.tab}
                onClose={closeLegalSheet}
                onAccept={handleAcceptLegal}
            />
        </View >
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FFFFFF',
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