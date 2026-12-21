import React from 'react';
import {
    Image,
    Linking,
    Pressable,
    StyleSheet,
    Text,
    View,
    useColorScheme,
} from 'react-native';
import BottomSheet from './bottom-sheet';
import type { AppUpdateInfo } from '../utils/app-update';

const RIVO_LOGO = require('../assets/rivo.png');

interface UpdateSheetProps {
    update: AppUpdateInfo | null;
    visible: boolean;
    onLater: () => void;
}

export default function UpdateSheet({ update, visible, onLater }: UpdateSheetProps) {
    const isDark = useColorScheme() === 'dark';
    const textPrimary = isDark ? '#FFFFFF' : '#000000';
    const mutedColor = isDark ? '#9BA3AD' : '#6E6E73';
    const pillBg = isDark ? '#1F292E' : '#F2F2F7';

    const handleOpenRelease = () => {
        const target = update?.htmlUrl || update?.apkUrl;
        if (target) {
            Linking.openURL(target).catch(() => {
            });
        }
        onLater();
    };

    return (
        <BottomSheet
            visible={visible && Boolean(update)}
            onClose={onLater}
            header={
                <View style={styles.header}>
                    <Image source={RIVO_LOGO} style={styles.logo} resizeMode="contain" />
                    <Text style={[styles.title, { color: textPrimary }]}>
                        {update ? `Update available (${update.tagName})` : 'Update available'}
                    </Text>
                </View>
            }
            footer={
                <View style={styles.footer}>
                    <Pressable
                        onPress={handleOpenRelease}
                        android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
                        style={styles.primaryBtn}
                    >
                        <Text style={styles.primaryBtnText}>View on GitHub Releases</Text>
                    </Pressable>
                    <Pressable
                        onPress={onLater}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255,255,255,0.12)'
                                : 'rgba(15,23,42,0.08)',
                        }}
                        style={[styles.secondaryBtn, { backgroundColor: pillBg }]}
                    >
                        <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>
                            Later
                        </Text>
                    </Pressable>
                </View>
            }
        >
            <View style={styles.body}>
                <Text style={[styles.subtitle, { color: mutedColor }]}>
                    {`A newer version of Rivo Agent is ready on GitHub. You can keep using this version offline and update whenever you like.`}
                </Text>
                {update?.summary ? (
                    <View style={[styles.summaryCard, { backgroundColor: pillBg }]}>
                        <Text style={[styles.summaryText, { color: textPrimary }]}>
                            {update.summary}
                        </Text>
                    </View>
                ) : null}
            </View>
        </BottomSheet>
    );
}

const styles = StyleSheet.create({
    header: {
        alignItems: 'center',
        gap: 10,
        paddingTop: 4,
    },
    logo: {
        width: 54,
        height: 54,
    },
    title: {
        fontSize: 20,
        fontWeight: '600',
        letterSpacing: -0.3,
        textAlign: 'center',
    },
    body: {
        paddingTop: 6,
        paddingBottom: 14,
        gap: 12,
    },
    subtitle: {
        fontSize: 14.5,
        lineHeight: 20.5,
        textAlign: 'center',
        paddingHorizontal: 6,
    },
    summaryCard: {
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 12,
    },
    summaryText: {
        fontSize: 13.5,
        lineHeight: 19,
    },
    footer: {
        paddingHorizontal: 18,
        paddingTop: 4,
        paddingBottom: 6,
        gap: 10,
    },
    primaryBtn: {
        height: 50,
        borderRadius: 999,
        backgroundColor: '#007AFF',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    primaryBtnText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
        letterSpacing: -0.2,
    },
    secondaryBtn: {
        height: 48,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    secondaryBtnText: {
        fontSize: 15.5,
        fontWeight: '600',
    },
});
