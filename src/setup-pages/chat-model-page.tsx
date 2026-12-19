import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    BackHandler,
    Easing,
    Image,
    Keyboard,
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
import ChatModelDownload from './chatmodelpage/chatmodel-download';
import {
    AppleCard,
    AppleInfoRow,
    type SetupPageProps,
} from './setup-shell';

const CHAT_PROVIDERS = [
    {
        company: 'Google DeepMind',
        model: 'Gemma 4',
        logo: require('../assets/Google_Favicon_2025.svg.webp'),
    },
    {
        company: 'Meta',
        model: 'Llama 3.2',
        logo: require('../assets/model-logos/meta.png'),
    },
    {
        company: 'Mistral AI',
        model: 'Ministral & Mistral',
        logo: require('../assets/model-logos/mistral.png'),
    },
    {
        company: 'Alibaba Qwen',
        model: 'Qwen 3.5',
        logo: require('../assets/model-logos/qwen.png'),
    },
    {
        company: 'Hugging Face',
        model: 'SmolLM2',
        logo: require('../assets/hugging-face.png'),
    },
] as const;

const ICON_SIZE = 72;
const TARGET_SCALE = 0.56;

export default function ChatModelPage({
    isActive = true,
    onNext,
    onBack,
    onSkip,
}: SetupPageProps) {
    const insets = useSafeAreaInsets();
    const isDark = useColorScheme() === 'dark';
    const { width } = useWindowDimensions();
    const [showDownload, setShowDownload] = useState(false);
    const [viewingModel, setViewingModel] = useState(false);
    const [downloadingModel, setDownloadingModel] = useState(false);
    const [hasInstalledModel, setHasInstalledModel] = useState(false);
    const [showBlurredLayer, setShowBlurredLayer] = useState(true);
    const closeModelRef = useRef<(() => void) | null>(null);
    const closeDownloadingRef = useRef<(() => void) | null>(null);

    const focusAnim = useRef(new Animated.Value(0)).current;
    const stageAnim = useRef(new Animated.Value(0)).current;
    const introScrollRef = useRef<ScrollView>(null);
    const introScrollY = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        let mounted = true;
        Promise.all([
            AsyncStorage.getItem('@rivo_active_download_model'),
            NativeModules.RivoModelDownloader?.getDownloadState?.(null),
        ])
            .then(([rawActive, state]) => {
                if (!mounted || !rawActive) return;
                const st = state?.status;
                if (st === 'downloading' || st === 'paused' || st === 'done' || st === 'error') {
                    setShowDownload(true);
                    stageAnim.setValue(3);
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
        Keyboard.dismiss();
        setDownloadingModel(false);
        closeDownloadingRef.current?.();
        setViewingModel(false);
        closeModelRef.current?.();
        setShowDownload(false);
        Animated.timing(stageAnim, {
            toValue: 0,
            duration: 320,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [stageAnim]);

    useEffect(() => {
        if (!showDownload) return;
        const targetStage = downloadingModel ? 3 : viewingModel ? 2 : 1;
        Animated.timing(stageAnim, {
            toValue: targetStage,
            duration: 340,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [showDownload, viewingModel, downloadingModel, stageAnim]);

    useEffect(() => {
        if (Platform.OS !== 'android' || !showDownload) return undefined;
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            if (downloadingModel) {
                closeDownloadingRef.current?.();
                return true;
            }
            if (viewingModel) {
                closeModelRef.current?.();
                return true;
            }
            closeDownload();
            return true;
        });
        return () => subscription.remove();
    }, [showDownload, viewingModel, downloadingModel, closeDownload]);

    const handleTopBack = useCallback(() => {
        if (downloadingModel) {
            closeDownloadingRef.current?.();
            return;
        }
        if (viewingModel) {
            closeModelRef.current?.();
            return;
        }
        if (showDownload) {
            closeDownload();
            return;
        }
        onBack?.();
    }, [downloadingModel, viewingModel, showDownload, closeDownload, onBack]);

    const focusScale = focusAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1.22, 1],
    });
    const blurredOpacity = focusAnim.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: [1, 0.35, 0],
    });
    const sharpOpacity = focusAnim.interpolate({
        inputRange: [0, 0.25, 1],
        outputRange: [0, 0.85, 1],
    });
    const contentTranslateY = focusAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [14, 0],
    });
    const contentOpacity = focusAnim.interpolate({
        inputRange: [0, 0.3, 1],
        outputRange: [0, 0.7, 1],
    });

    const targetCenterX = 22 + 38 + 10 + (ICON_SIZE * TARGET_SCALE) / 2;
    const iconTranslateX = stageAnim.interpolate({
        inputRange: [0, 1, 2, 3],
        outputRange: [0, targetCenterX - width / 2, -55.5, targetCenterX - width / 2],
    });
    const iconTranslateY = stageAnim.interpolate({
        inputRange: [0, 1, 2, 3],
        outputRange: [0, -100, 75.5, -100],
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
        inputRange: [0, 1, 2, 3],
        outputRange: [1, TARGET_SCALE, 0.45, TARGET_SCALE],
    });

    const overviewOpacity = stageAnim.interpolate({
        inputRange: [0, 0.6, 1, 2, 3],
        outputRange: [1, 0, 0, 0, 0],
    });
    const overviewTranslateY = stageAnim.interpolate({
        inputRange: [0, 1, 2, 3],
        outputRange: [0, 18, 18, 18],
    });
    const stepOpacity = stageAnim.interpolate({
        inputRange: [0, 0.45, 1, 2, 3],
        outputRange: [1, 0, 0, 0, 0],
    });
    const doneOpacity = stageAnim.interpolate({
        inputRange: [0, 0.45, 1, 2, 3],
        outputRange: [0, 0, 1, 1, 1],
    });

    const tileBg = isDark ? '#1E293B' : '#F2F2F7';

    return (
        <View
            style={[
                styles.container,
                {
                    backgroundColor: isDark ? '#131F22' : '#FFFFFF',
                    paddingTop: insets.top + 12,
                    paddingBottom: Math.max(insets.bottom, 20) + 12,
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
                        3 / 7
                    </Animated.Text>
                    <Animated.View
                        pointerEvents={showDownload ? 'auto' : 'none'}
                        style={[styles.doneWrap, { opacity: doneOpacity }]}
                    >
                        <UniversalButton
                            onPress={() => {
                                AsyncStorage.removeItem('@rivo_active_download_model').catch(() => { });
                                NativeModules.RivoModelDownloader?.clearDownloadState?.().catch(() => { });
                                onNext();
                            }}
                            disabled={!hasInstalledModel}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !hasInstalledModel }}
                            pressedScale={0.94}
                            style={styles.doneButton}
                        >
                            <Text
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
                        source={require('../assets/setup-icons/chat-model.png')}
                        blurRadius={20}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        style={[
                            styles.heroLogo,
                            styles.heroLogoOverlay,
                            {
                                opacity: blurredOpacity,
                                transform: [{ scale: focusScale }],
                            },
                        ]}
                        resizeMode="contain"
                    />
                ) : null}
                <Animated.Image
                    source={require('../assets/setup-icons/chat-model.png')}
                    accessibilityLabel="Chat Model"
                    style={[
                        styles.heroLogo,
                        {
                            opacity: sharpOpacity,
                            transform: [{ scale: focusScale }],
                        },
                    ]}
                    resizeMode="contain"
                />
            </Animated.View>

            <View style={styles.stageWrap}>
                <Animated.View
                    pointerEvents={showDownload ? 'none' : 'auto'}
                    style={[
                        styles.stageLayer,
                        {
                            opacity: overviewOpacity,
                            transform: [{ translateY: overviewTranslateY }],
                        },
                    ]}
                >
                    <Animated.ScrollView
                        ref={introScrollRef}
                        style={styles.scroll}
                        contentContainerStyle={styles.scrollContent}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        scrollEventThrottle={16}
                        onScroll={Animated.event(
                            [{ nativeEvent: { contentOffset: { y: introScrollY } } }],
                            { useNativeDriver: true },
                        )}
                    >
                        <View style={styles.heroSpacer} />
                        <Animated.View
                            style={{
                                opacity: contentOpacity,
                                transform: [{ translateY: contentTranslateY }],
                            }}
                        >
                            <Text style={[styles.title, isDark && styles.titleDark]}>
                                Chat Model
                            </Text>
                            <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
                                Supported on-device chat model providers.
                            </Text>

                            <AppleCard>
                                {CHAT_PROVIDERS.map(({ company, model, logo }, index) => (
                                    <AppleInfoRow
                                        key={company}
                                        title={company}
                                        description={model}
                                        iconBg={tileBg}
                                        showDivider={index < CHAT_PROVIDERS.length - 1}
                                        icon={
                                            <Image
                                                source={logo}
                                                accessibilityLabel={company}
                                                style={styles.logo}
                                                resizeMode="contain"
                                            />
                                        }
                                    />
                                ))}
                            </AppleCard>

                            <Text style={[styles.footerNote, isDark && styles.mutedDark]}>
                                Once you continue, you will be redirected to the model download page where you can download local chat models.
                            </Text>
                        </Animated.View>
                    </Animated.ScrollView>

                    <UniversalButton
                        onPress={openDownload}
                        pressedScale={0.96}
                        pressedOpacity={0.88}
                        accessibilityRole="button"
                        style={[styles.nextButton, isDark && styles.nextButtonDark]}
                    >
                        <Text style={styles.nextButtonText}>Continue</Text>
                        <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M9 5l7 7-7 7"
                                fill="none"
                                stroke="#FFFFFF"
                                strokeWidth={2.8}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                    </UniversalButton>
                    {onSkip ? (
                        <UniversalButton
                            onPress={onSkip}
                            accessibilityRole="button"
                            pressedScale={0.98}
                            style={[styles.skipButton, isDark && styles.skipButtonDark]}
                        >
                            <Text style={[styles.skipButtonText, isDark && styles.skipButtonTextDark]}>
                                Skip for now
                            </Text>
                        </UniversalButton>
                    ) : null}
                </Animated.View>

                <View
                    pointerEvents={showDownload ? 'auto' : 'none'}
                    style={styles.stageLayer}
                >
                    <ChatModelDownload
                        visible={showDownload}
                        onInstalledChange={setHasInstalledModel}
                        onViewingModelChange={setViewingModel}
                        onDownloadingModelChange={setDownloadingModel}
                        onContinue={() => {
                            AsyncStorage.removeItem('@rivo_active_download_model').catch(() => { });
                            NativeModules.RivoModelDownloader?.clearDownloadState?.().catch(() => { });
                            onNext();
                        }}
                        closeModelRef={closeModelRef}
                        closeDownloadingRef={closeDownloadingRef}
                    />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    topRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 40,
        zIndex: 2,
    },
    backCircle: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    backCircleDark: {
        backgroundColor: '#1B2B30',
    },
    backPlaceholder: {
        width: 38,
        height: 38,
    },
    stepText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#8E8E93',
    },
    topRightWrap: {
        minWidth: 52,
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    doneWrap: {
        position: 'absolute',
        right: 0,
    },
    doneButton: {
        paddingHorizontal: 4,
        paddingVertical: 6,
    },
    doneText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#007AFF',
    },
    doneTextDark: {
        color: '#0A84FF',
    },
    doneTextDisabled: {
        opacity: 0.3,
    },
    floatingIconWrap: {
        position: 'absolute',
        width: ICON_SIZE,
        height: ICON_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 3,
    },
    heroLogo: {
        width: ICON_SIZE,
        height: ICON_SIZE,
    },
    heroLogoOverlay: {
        position: 'absolute',
    },
    stageWrap: {
        flex: 1,
        position: 'relative',
    },
    stageLayer: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    },
    scroll: {
        flex: 1,
    },
    scrollContent: {
        paddingTop: 22,
        paddingBottom: 20,
    },
    heroSpacer: {
        height: 116,
        marginBottom: 18,
    },
    title: {
        fontSize: 25,
        fontWeight: '700',
        letterSpacing: -0.45,
        color: '#000000',
        textAlign: 'left',
        marginBottom: 8,
    },
    titleDark: {
        color: '#F8FAFC',
    },
    subtitle: {
        fontSize: 16,
        lineHeight: 22,
        color: '#8E8E93',
        textAlign: 'left',
        marginBottom: 26,
    },
    mutedDark: {
        color: '#94A3B8',
    },
    logo: {
        width: 22,
        height: 22,
    },
    footerNote: {
        fontSize: 13,
        lineHeight: 18,
        color: '#8E8E93',
        marginTop: 12,
    },
    nextButton: {
        height: 52,
        borderRadius: 999,
        backgroundColor: '#7C3AED',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    nextButtonDark: {
        backgroundColor: '#8B5CF6',
    },
    nextButtonText: {
        color: '#FFFFFF',
        fontSize: 16.5,
        fontWeight: '700',
        letterSpacing: -0.2,
    },
    skipButton: {
        height: 46,
        borderRadius: 999,
        backgroundColor: '#F2F2F7',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 10,
    },
    skipButtonDark: {
        backgroundColor: '#1B2B30',
    },
    skipButtonText: {
        color: '#7C3AED',
        fontSize: 16,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    skipButtonTextDark: {
        color: '#A78BFA',
    },
});
