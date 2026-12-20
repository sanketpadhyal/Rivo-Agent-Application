import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View, useColorScheme } from 'react-native';
import UniversalButton from '../../universalbutton';
import { getVeenaFiles, VEENA_FILES, voiceDownloader } from '../../dashboard/veena';

const totalBytes = VEENA_FILES.reduce((sum, file) => sum + file.bytes, 0);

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
    const [requested, setRequested] = useState(false);
    const [installed, setInstalled] = useState<boolean | null>(null);
    const [status, setStatus] = useState('idle');
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState('');
    const [downloadId, setDownloadId] = useState<string | null>(null);

    useEffect(() => {
        if (!visible) return;
        let mounted = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let startedFile: string | undefined;
        let startedAt = 0;

        const refresh = async () => {
            try {
                const files = await getVeenaFiles();
                if (!mounted) return;
                const remaining = files.find((file) => !file.path);
                setInstalled(!remaining);
                setDownloadId(remaining?.id ?? null);
                onInstalledChange?.(!remaining);
                if (!remaining) return;
                const state = await voiceDownloader?.getDownloadState(remaining.id);
                if (!mounted) return;
                const completed = files.reduce((bytes, file) => bytes + (file.path ? file.bytes : 0), 0);
                setProgress(Math.min(99, Math.floor((completed + (state?.bytesWritten ?? 0)) / totalBytes * 100)));
                if (startedFile === remaining.id && (state?.status === 'error' ||
                    (state?.status === 'idle' && Date.now() - startedAt > 15_000))) {
                    setRequested(false);
                    setStatus('error');
                    setError(state.errorMessage || 'The download could not start. Try again.');
                    return;
                }
                if (requested && startedFile !== remaining.id && state?.status !== 'downloading' &&
                    AppState.currentState === 'active') {
                    if (!voiceDownloader) throw new Error('The model downloader is unavailable in this build.');
                    startedFile = remaining.id;
                    startedAt = Date.now();
                    setStatus('downloading');
                    await voiceDownloader.startDownload(remaining.id, remaining.url, remaining.filename, 'Veena · Kavya', 'voice');
                } else {
                    setStatus(requested && startedFile === remaining.id ? 'downloading' : state?.status ?? 'idle');
                }
            } catch (cause) {
                if (mounted) {
                    setError(cause instanceof Error ? cause.message : 'The download failed. Try again.');
                    setStatus('error');
                    setRequested(false);
                }
            } finally {
                if (mounted) timer = setTimeout(refresh, 1000);
            }
        };

        void refresh();
        return () => {
            mounted = false;
            if (timer) clearTimeout(timer);
        };
    }, [visible, requested, onInstalledChange]);

    if (!visible) return null;

    const isDownloading = !installed && status === 'downloading';
    const onPress = async () => {
        if (installed) {
            onContinue();
        } else if (isDownloading && downloadId) {
            setRequested(false);
            try {
                await voiceDownloader?.pauseDownload(downloadId);
            } catch {
                setError('The download could not be paused.');
            }
        } else {
            setError('');
            setRequested(true);
        }
    };

    return (
        <View style={[styles.screen, { backgroundColor: isDark ? '#0F2023' : '#F5F7F8' }]}>
            <View style={[styles.card, { backgroundColor: isDark ? '#192B30' : '#FFFFFF' }]}>
                <Text style={[styles.title, { color: isDark ? '#F8FAFC' : '#0F172A' }]}>Veena · Kavya</Text>
                <Text style={[styles.detail, { color: isDark ? '#A7B6C8' : '#475569' }]}>
                    {installed
                        ? 'Ready to read replies aloud offline in Indian English.'
                        : 'Neural Indian English voice for read-aloud · 2.53 GB download'}
                </Text>
                {isDownloading ? (
                    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress }}>
                        <View style={[styles.fill, { width: `${progress}%` }]} />
                    </View>
                ) : null}
                {error ? <Text style={[styles.detail, { color: isDark ? '#FDA4AF' : '#9F1239' }]}>{error}</Text> : null}
            </View>
            <UniversalButton
                onPress={onPress}
                disabled={installed === null || (isDownloading && !downloadId)}
                accessibilityRole="button"
                style={styles.button}
            >
                <Text style={styles.buttonText}>
                    {installed === null ? 'Checking voice…' : installed ? 'Done' : isDownloading
                        ? `Pause download · ${progress}%` : status === 'paused' ? 'Resume download' : 'Download Veena'}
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
    track: { backgroundColor: '#64748B50', borderRadius: 4, height: 4, overflow: 'hidden' },
    fill: { height: 4, backgroundColor: '#007AFF' },
    button: { borderRadius: 24, padding: 14, alignItems: 'center', backgroundColor: '#007AFF' },
    buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
