import React, { useEffect, useState } from 'react';
import { Alert, AppState, NativeModules, StyleSheet, Text, View, useColorScheme } from 'react-native';
import UniversalButton from '../../universalbutton';

const deviceSpeech = NativeModules.RivoSpeech as {
    getDeviceVoices: () => Promise<{ indianEnglish: boolean }>;
    installDeviceVoices: () => Promise<void>;
} | undefined;

export async function hasIndianEnglishVoice(): Promise<boolean> {
    const status = await deviceSpeech?.getDeviceVoices?.().catch(() => null);
    return status?.indianEnglish === true;
}

export default function VoiceModelSetup({
    visible,
    onInstalledChange,
    onContinue,
}: {
    visible: boolean;
    onInstalledChange?: (installed: boolean) => void;
    onContinue: () => void;
}) {
    const isDark = useColorScheme() === 'dark';
    const [installed, setInstalled] = useState<boolean | null>(null);

    useEffect(() => {
        if (!visible) return;
        let mounted = true;
        const refresh = async () => {
            const available = await hasIndianEnglishVoice();
            if (!mounted) return;
            setInstalled(available);
            onInstalledChange?.(available);
        };
        void refresh();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') void refresh();
        });
        return () => {
            mounted = false;
            subscription.remove();
        };
    }, [visible, onInstalledChange]);

    if (!visible) return null;

    const install = async () => {
        try {
            await deviceSpeech?.installDeviceVoices();
        } catch {
            Alert.alert('Indian English', 'Open Android text-to-speech settings and install English (India).');
        }
    };

    return (
        <View style={[styles.screen, { backgroundColor: isDark ? '#0F2023' : '#F5F7F8' }]}>
            <View style={[styles.card, { backgroundColor: isDark ? '#192B30' : '#FFFFFF' }]}>
                <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#0F172A' }]}>Indian English</Text>
                <Text style={[styles.detail, { color: isDark ? '#A7B6C8' : '#475569' }]}>
                    {installed
                        ? 'Ready to read replies aloud offline.'
                        : 'Install English (India) in Android’s voice settings to read replies aloud offline.'}
                </Text>
            </View>
            <UniversalButton
                onPress={installed ? onContinue : install}
                disabled={installed === null || (!installed && !deviceSpeech?.installDeviceVoices)}
                accessibilityRole="button"
                style={styles.button}
            >
                <Text style={styles.buttonText}>
                    {installed === null ? 'Checking voice…' : installed ? 'Done' : 'Open Android voice settings'}
                </Text>
            </UniversalButton>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, padding: 20, paddingTop: 32, gap: 18 },
    card: { borderRadius: 20, padding: 18, gap: 6 },
    title: { fontSize: 23, fontWeight: '700' },
    detail: { fontSize: 15, lineHeight: 21 },
    button: { borderRadius: 24, padding: 14, alignItems: 'center', backgroundColor: '#007AFF' },
    buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
