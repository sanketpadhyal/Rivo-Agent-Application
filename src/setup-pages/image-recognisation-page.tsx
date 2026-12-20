import { QWEN_VISION_MODEL } from './vision-models';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    Easing,
    Image,
    NativeModules,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    View,
    useColorScheme,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import VisionModelDownloadingView from './imagerecognisationpage/vision-model-downloading-view';
import {
    AppleCard,
    AppleInfoRow,
    type SetupPageProps,
} from './setup-shell';

const ICON_SIZE = 72;
const TARGET_SCALE = 0.56;

export default function ImageRecognisationPage({
    isActive = true,
    onNext,
    onBack,
    onSkip,
}: SetupPageProps) {
    const insets = useSafeAreaInsets();
    const isDark = useColorScheme() === 'dark';
    const { width } = useWindowDimensions();
    const [showDownload, setShowDownload] = useState(false);
    const [hasInstalledModel, setHasInstalledModel] = useState(false);
    const [showBlurredLayer, setShowBlurredLayer] = useState(true);

    const focusAnim = useRef(new Animated.Value(0)).current;
    const stageAnim = useRef(new Animated.Value(0)).current;
    const introScrollRef = useRef<ScrollView>(null);
    const introScrollY = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        let mounted = true;
        Promise.all([
            AsyncStorage.getItem('@rivo_active_vision_download_model'),
            NativeModules.RivoModelDownloader?.getDownloadState?.(QWEN_VISION_MODEL.id),
        ])
            .then(([rawActive, state]) => {
                if (!mounted || !rawActive) return;
                const st = state?.status;
                if (st === 'downloading' || st === 'paused' || st === 'done' || st === 'error') {
                    setShowDownload(true);
                    stageAnim.setValue(1);
                }
            })
            .catch(() => { });
        return () => {
            mounted = false;
        };
    }, [stageAnim]);

    useEffect(() => {
        if (!isActive) return;
        focusAnim.setValue(0);
        setShowBlurredLayer(true);
        Animated.timing(focusAnim, {
            toValue: 1,
            duration: 520,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start(({ finished }) => {
            if (finished) setShowBlurredLayer(false);
        });
    }, [isActive, focusAnim]);

    const openDownload = useCallback(() => {
        introScrollRef.current?.scrollTo({ y: 0, animated: false });
        introScrollY.setValue(0);
        setShowDownload(true);
        Animated.timing(stageAnim, {
            toValue: 1,
            duration: 340,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [stageAnim]);

    const closeDownload = useCallback(() => {
        setShowDownload(false);
        Animated.timing(stageAnim, {
            toValue: 0,
            duration: 320,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [stageAnim]);

    useEffect(() => {
        if (Platform.OS !== 'android' || !showDownload) return undefined;
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            closeDownload();
            return true;
        });
        return () => subscription.remove();
    }, [showDownload, closeDownload]);

    const handleTopBack = () => {
        if (showDownload) {
            closeDownload();
            return;
        }
        onBack?.();
    };

    const sharpOpacity = focusAnim;
    const blurredOpacity = focusAnim.interpolate({
        inputRange: [0, 0.65, 1],
        outputRange: [1, 0.35, 0],
    });
    const iconScale = focusAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.96, 1],
    });

    const headerTop = insets.top + 12;
    const heroIconTop = headerTop + 40 + 22 + 22;
    const targetLeft = 22 + 40 + 12;
    const targetTop = headerTop + (40 - ICON_SIZE) / 2;
    const initialLeft = (width - ICON_SIZE) / 2;
    const deltaX = targetLeft - initialLeft - (ICON_SIZE * (1 - TARGET_SCALE)) / 2;
    const deltaY = targetTop - heroIconTop;

    const iconTranslateX = stageAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, deltaX],
    });
    const iconTranslateY = stageAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, deltaY],
    });
    const combinedIconTranslateY = Animated.add(
        iconTranslateY,
        Animated.multiply(introScrollY, -1),
    );
    const introIconOpacity = introScrollY.interpolate({
        inputRange: [0, 32, 88],
        outputRange: [1, 1, 0],
        extrapolate: 'clamp',
    });
    const iconDockScale = stageAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, TARGET_SCALE],
    });

    const introOpacity = stageAnim.interpolate({
        inputRange: [0, 0.55, 1],
        outputRange: [1, 0, 0],
    });
    const introTranslateY = stageAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -14],
    });
    const stepOpacity = stageAnim.interpolate({
        inputRange: [0, 0.4, 1],
        outputRange: [1, 0, 0],
    });
    const doneOpacity = stageAnim.interpolate({
        inputRange: [0, 0.4, 1],
        outputRange: [0, 0, 1],
    });

    const handleContinueDone = () => {
        AsyncStorage.removeItem('@rivo_active_vision_download_model').catch(() => { });
        NativeModules.RivoModelDownloader?.clearDownloadState?.().catch(() => { });
        onNext();
    };

    return (
        <View
            style={[
                styles.container,
                {
                    backgroundColor: isDark ? '#121E22' : '#FFFFFF',
                    paddingTop: insets.top + 12,
                    paddingBottom: insets.bottom + 24,
                    paddingHorizontal: 22,
                },
            ]}
        >
            <View style={styles.topRow}>
                {onBack || showDownload ? (
                    <UniversalButton
                        onPress={handleTopBack}
                        pressedScale={0.92}
                        pressedOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        style={[styles.backCircle, isDark && styles.backCircleDark]}
                    >
                        <Svg width={18} height={18} viewBox="0 0 24 24">
                            <Path
                                fill="none"
                                stroke={isDark ? '#F8FAFC' : '#0F172A'}
                                strokeWidth={2.4}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M15 6l-6 6 6 6"
                            />
                        </Svg>
                    </UniversalButton>
                ) : (
                    <View style={styles.backPlaceholder} />
                )}
                <View style={styles.topRightWrap}>
                    <Animated.Text
                        pointerEvents="none"
                        style={[styles.stepText, isDark && styles.mutedDark, { opacity: stepOpacity }]}
                    >
                        4 / 7
                    </Animated.Text>
                    <Animated.View
                        pointerEvents={showDownload ? 'auto' : 'none'}
                        style={[styles.doneWrap, { opacity: doneOpacity }]}
                    >
                        <UniversalButton
                            onPress={handleContinueDone}
                            disabled={!hasInstalledModel}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !hasInstalledModel }}
                            pressedScale={0.94}
                            style={styles.doneButton}
                        >
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.doneText,
                                    isDark && styles.doneTextDark,
                                    !hasInstalledModel && styles.doneTextDisabled,
                                ]}
                            >
                                Done
                            </Text>
                        </UniversalButton>
                    </Animated.View>
                </View>
            </View>

            <Animated.View
                pointerEvents="none"
                style={[
                    styles.floatingIconWrap,
                    {
                        top: insets.top + 12 + 40 + 22 + 22,
                        left: (width - ICON_SIZE) / 2,
                        opacity: introIconOpacity,
                        transform: [
                            { translateX: iconTranslateX },
                            { translateY: combinedIconTranslateY },
                            { scale: iconDockScale },
                        ],
                    },
                ]}
            >
                {showBlurredLayer ? (
                    <Animated.Image
                        source={require('../assets/setup-icons/image-recognition.png')}
                        blurRadius={20}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        style={[
                            styles.heroLogo,
                            styles.heroLogoOverlay,
                            {
                                opacity: blurredOpacity,
                                transform: [{ scale: iconScale }],
                            },
                        ]}
                        resizeMode="contain"
                    />
                ) : null}
                <Animated.Image
                    source={require('../assets/setup-icons/image-recognition.png')}
                    accessibilityLabel="Image Recognition"
                    style={[
                        styles.heroLogo,
                        {
                            opacity: sharpOpacity,
                            transform: [{ scale: iconScale }],
                        },
                    ]}
                    resizeMode="contain"
                />
            </Animated.View>

            <Animated.View
                pointerEvents={showDownload ? 'none' : 'auto'}
                style={[
                    styles.introLayer,
                    {
                        opacity: introOpacity,
                        transform: [{ translateY: introTranslateY }],
                    },
                ]}
            >
                <Animated.ScrollView
                    ref={introScrollRef}
                    style={styles.scroll}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    scrollEventThrottle={16}
                    onScroll={Animated.event(
                        [{ nativeEvent: { contentOffset: { y: introScrollY } } }],
                        { useNativeDriver: true },
                    )}
                >
                    <View style={styles.hero}>
                        <View style={styles.iconSpacer} />
                        <Text style={[styles.title, isDark && styles.titleDark]}>
                            Image Recognition
                        </Text>
                        <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
                            Read photos, screenshots, and photos of documents offline.
                        </Text>
                    </View>

                    <AppleCard>
                        <View style={styles.providerRow}>
                            <Image
                                source={require('../assets/model-logos/qwen.png')}
                                accessibilityLabel={QWEN_VISION_MODEL.name}
                                style={styles.providerLogo}
                                resizeMode="contain"
                            />
                            <View style={styles.providerText}>
                                <Text style={[styles.providerCompany, isDark && styles.titleDark]}>
                                    {QWEN_VISION_MODEL.name}
                                </Text>
                                <Text style={[styles.providerModel, isDark && styles.mutedDark]}>
                                    1.55 GB download · Runs offline
                                </Text>
                            </View>
                        </View>
                    </AppleCard>

                    <View style={styles.infoGap}>
                        <AppleCard>
                            <AppleInfoRow
                                title="Read text in images"
                                description="Ask about details in photos, read screenshot text, or summarize a photographed page."
                                iconBg={isDark ? '#1D2D33' : '#F4F5F7'}
                                icon={
                                    <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
                                            fill="none"
                                            stroke={isDark ? '#34D399' : '#059669'}
                                            strokeWidth={2}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>
                                }
                            />
                        </AppleCard>
                    </View>
                </Animated.ScrollView>

                <View style={styles.footer}>
                    <UniversalButton
                        onPress={openDownload}
                        pressedScale={0.96}
                        pressedOpacity={0.9}
                        accessibilityRole="button"
                        accessibilityLabel="Continue"
                        style={[styles.primaryButton, isDark && styles.primaryButtonDark]}
                    >
                        <Text style={styles.primaryText}>Continue</Text>
                        <Svg width={18} height={18} viewBox="0 0 24 24">
                            <Path
                                fill="none"
                                stroke="#FFFFFF"
                                strokeWidth={2.5}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M9 6l6 6-6 6"
                            />
                        </Svg>
                    </UniversalButton>

                    <UniversalButton
                        onPress={onSkip ?? onNext}
                        pressedScale={0.96}
                        pressedOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Skip for now"
                        style={[styles.skipButton, isDark && styles.skipButtonDark]}
                    >
                        <Text style={[styles.skipText, isDark && styles.skipTextDark]}>
                            Skip for now
                        </Text>
                    </UniversalButton>
                </View>
            </Animated.View>

            <VisionModelDownloadingView
                visible={showDownload}
                onInstalledChange={setHasInstalledModel}
                onContinue={handleContinueDone}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    topRow: {
        height: 40,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        zIndex: 20,
    },
    backCircle: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    backCircleDark: {
        backgroundColor: '#1E2D33',
    },
    backPlaceholder: {
        width: 36,
        height: 36,
    },
    topRightWrap: {
        minWidth: 72,
        height: 36,
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    stepText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#6E6E73',
    },
    doneWrap: {
        position: 'absolute',
        right: 0,
    },
    doneButton: {
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    doneText: {
        fontSize: 16,
        fontWeight: '700',
        color: '#059669',
    },
    doneTextDark: {
        color: '#34D399',
    },
    doneTextDisabled: {
        opacity: 0.35,
    },
    floatingIconWrap: {
        position: 'absolute',
        width: ICON_SIZE,
        height: ICON_SIZE,
        zIndex: 15,
    },
    introLayer: {
        flex: 1,
    },
    scroll: {
        flex: 1,
    },
    scrollContent: {
        paddingTop: 22,
        paddingBottom: 24,
    },
    hero: {
        alignItems: 'center',
        marginTop: 22,
        marginBottom: 28,
    },
    iconSpacer: {
        width: ICON_SIZE,
        height: ICON_SIZE,
        marginBottom: 18,
    },
    heroLogo: {
        width: ICON_SIZE,
        height: ICON_SIZE,
    },
    heroLogoOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
    },
    title: {
        fontSize: 30,
        fontWeight: '700',
        letterSpacing: -0.6,
        color: '#000000',
        textAlign: 'center',
    },
    titleDark: {
        color: '#F8FAFC',
    },
    subtitle: {
        fontSize: 16,
        lineHeight: 22,
        color: '#6E6E73',
        textAlign: 'center',
        marginTop: 8,
        paddingHorizontal: 12,
    },
    mutedDark: {
        color: '#94A3B8',
    },
    providerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        gap: 12,
    },
    providerLogo: {
        width: 30,
        height: 30,
        borderRadius: 7,
    },
    providerText: {
        flex: 1,
    },
    providerCompany: {
        fontSize: 15.5,
        fontWeight: '600',
        color: '#000000',
    },
    providerModel: {
        fontSize: 13.5,
        color: '#6E6E73',
        marginTop: 1,
    },
    infoGap: {
        marginTop: 12,
    },
    footer: {
        paddingTop: 12,
        gap: 10,
    },
    primaryButton: {
        height: 54,
        borderRadius: 999,
        backgroundColor: '#059669',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    primaryButtonDark: {
        backgroundColor: '#10B981',
    },
    primaryText: {
        fontSize: 17,
        fontWeight: '600',
        color: '#FFFFFF',
    },
    skipButton: {
        height: 52,
        borderRadius: 999,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    skipButtonDark: {
        backgroundColor: '#19282D',
    },
    skipText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#059669',
    },
    skipTextDark: {
        color: '#34D399',
    },
});
