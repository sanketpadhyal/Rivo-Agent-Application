import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Animated,
    Dimensions,
    Easing,
    FlatList,
    Image,
    Modal,
    NativeModules,
    PanResponder,
    PermissionsAndroid,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

const ICON_CAMERA = require('../assets/icon_library_camera.png');
const ICON_RECENT = require('../assets/icon_library_recent.png');
const ICON_FILES = require('../assets/icon_library_files.png');
const SHEET_SCREEN_HEIGHT = Dimensions.get('window').height;

export type AttachmentKind = 'image' | 'pdf' | 'file';

export interface MediaAttachment {
    id: string;
    kind: AttachmentKind;
    name: string;
    uri?: string;
    mimeType?: string;
    sizeLabel?: string;
    sizeBytes?: number;
    source?: 'used' | 'generated';
    addedAt: number;
}

const RECENT_MEDIA_KEY = '@rivo_recent_media_v1';

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
    return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

export async function getFileSizeBytes(uri?: string): Promise<number> {
    if (!uri) return 0;
    try {
        const res = await fetch(uri);
        if (!res || typeof res.blob !== 'function') return 0;
        const blob = await res.blob();
        return typeof blob?.size === 'number' && blob.size > 0 ? blob.size : 0;
    } catch {
        return 0;
    }
}

export async function persistMediaToAppCache(
    item: MediaAttachment,
    source: 'used' | 'generated',
): Promise<MediaAttachment> {
    let uri = item.uri;
    if (
        Platform.OS === 'android' &&
        item.kind === 'image' &&
        uri &&
        uri.startsWith('content://') &&
        NativeModules.RivoMediaLibrary?.copyUriToCache
    ) {
        try {
            const cachedPath: string = await NativeModules.RivoMediaLibrary.copyUriToCache(uri);
            if (cachedPath) {
                uri = cachedPath.startsWith('file://') ? cachedPath : `file://${cachedPath}`;
            }
        } catch {
        }
    }
    const sizeBytes = item.sizeBytes && item.sizeBytes > 0
        ? item.sizeBytes
        : await getFileSizeBytes(uri);
    return {
        ...item,
        uri,
        source: item.source ?? source,
        sizeBytes: sizeBytes > 0 ? sizeBytes : undefined,
        sizeLabel: sizeBytes > 0 ? formatBytes(sizeBytes) : item.sizeLabel,
    };
}

export async function loadRecentMedia(): Promise<MediaAttachment[]> {
    try {
        const raw = await AsyncStorage.getItem(RECENT_MEDIA_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export async function saveRecentMedia(items: MediaAttachment[]): Promise<MediaAttachment[]> {
    const deduped: MediaAttachment[] = [];
    const seenUri = new Map<string, number>();
    const seenId = new Set<string>();
    for (const item of items) {
        const key = `${item.kind}:${item.uri || item.name}`;
        const existingIndex = seenUri.get(key);
        if (existingIndex !== undefined) {
            const prev = deduped[existingIndex];
            if (!prev.sizeBytes && item.sizeBytes) {
                deduped[existingIndex] = {
                    ...prev,
                    sizeBytes: item.sizeBytes,
                    sizeLabel: item.sizeLabel ?? prev.sizeLabel,
                    source: prev.source ?? item.source,
                };
            }
            continue;
        }
        if (seenId.has(item.id)) continue;
        seenUri.set(key, deduped.length);
        seenId.add(item.id);
        deduped.push(item);
        if (deduped.length >= 200) break;
    }
    try {
        await AsyncStorage.setItem(RECENT_MEDIA_KEY, JSON.stringify(deduped));
    } catch {
    }
    return deduped;
}

export async function cacheMediaAttachments(newItems: MediaAttachment[]): Promise<MediaAttachment[]> {
    const existing = await loadRecentMedia();
    return saveRecentMedia([...newItems, ...existing]);
}

export async function removeMediaByUris(
    uris: string[],
    deleteNativeFiles = false,
): Promise<MediaAttachment[]> {
    const normalized = new Set(
        uris
            .map((u) => u.trim())
            .filter(Boolean)
            .flatMap((u) => [u, u.replace(/^file:\/\//, ''), `file://${u.replace(/^file:\/\//, '')}`]),
    );
    const existing = await loadRecentMedia();
    const kept = existing.filter((item) => !item.uri || !normalized.has(item.uri));
    await saveRecentMedia(kept);
    if (deleteNativeFiles && Platform.OS === 'android') {
        const mod = NativeModules.RivoMediaLibrary as
            | { deleteMediaFile?: (uri: string) => Promise<boolean> }
            | undefined;
        if (mod?.deleteMediaFile) {
            for (const uri of uris) {
                if (!uri) continue;
                mod.deleteMediaFile(uri).catch(() => { });
            }
        }
    }
    return kept;
}

export function buildDemoMediaItems(count = 100): MediaAttachment[] {
    const items: MediaAttachment[] = [];
    const now = Date.now();
    for (let i = 0; i < count; i += 1) {
        const isGenerated = i % 5 === 0 || i % 7 === 0;
        const sizeBytes = isGenerated
            ? 920_000 + ((i * 197_311) % 1_850_000)
            : 260_000 + ((i * 131_071) % 1_450_000);
        items.push({
            id: `demo-media-${i + 1}`,
            kind: 'image',
            name: isGenerated ? `Generated ${i + 1}` : `Photo ${i + 1}`,
            uri: `https://picsum.photos/seed/rivo-media-${i + 1}/400/400`,
            mimeType: isGenerated ? 'image/png' : 'image/jpeg',
            sizeBytes,
            sizeLabel: formatBytes(sizeBytes),
            source: isGenerated ? 'generated' : 'used',
            addedAt: now - i * 3_600_000,
        });
    }
    return items;
}

export function getToolLabelForAttachments(attachments: MediaAttachment[]): {
    toolName: string;
    loadingText: string;
    workingText: string;
    kind: AttachmentKind;
} {
    if (attachments.some((a) => a.kind === 'image')) {
        return {
            toolName: 'Image Reader',
            loadingText: 'Loading Image Reader tool...',
            workingText: 'Analyzing image...',
            kind: 'image',
        };
    }
    if (attachments.some((a) => a.kind === 'pdf')) {
        return {
            toolName: 'PDF Reader',
            loadingText: 'Loading PDF Reader tool...',
            workingText: 'Reading PDF pages...',
            kind: 'pdf',
        };
    }
    return {
        toolName: 'File Reader',
        loadingText: 'Loading File Reader tool...',
        workingText: 'Reading file contents...',
        kind: 'file',
    };
}

async function requestMediaPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    try {
        const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : 33;
        const perms =
            apiLevel >= 34
                ? [
                    PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
                    PermissionsAndroid.PERMISSIONS.READ_MEDIA_VISUAL_USER_SELECTED,
                ]
                : apiLevel >= 33
                    ? [PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES]
                    : [PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE];
        const result = await PermissionsAndroid.requestMultiple(perms);
        return Object.values(result).some(
            (status) => status === PermissionsAndroid.RESULTS.GRANTED,
        );
    } catch {
        return false;
    }
}

async function fetchDeviceImages(limit = 60): Promise<MediaAttachment[]> {
    if (Platform.OS !== 'android') return [];
    const mod = NativeModules.RivoMediaLibrary as
        | { getRecentImages?: (max: number) => Promise<MediaAttachment[]> }
        | undefined;
    if (!mod?.getRecentImages) return [];
    try {
        const rows = await mod.getRecentImages(limit);
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

async function pickDeviceImages(maxCount = 3): Promise<MediaAttachment[]> {
    if (Platform.OS !== 'android') return [];
    const mod = NativeModules.RivoMediaLibrary as
        | { pickImages?: (max: number) => Promise<MediaAttachment[]> }
        | undefined;
    if (!mod?.pickImages) return [];
    try {
        const rows = await mod.pickImages(maxCount);
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

async function captureCameraPhoto(): Promise<MediaAttachment | null> {
    if (Platform.OS !== 'android') return null;
    try {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) return null;
    } catch {
        return null;
    }
    const mod = NativeModules.RivoMediaLibrary as
        | { captureCameraPhoto?: () => Promise<MediaAttachment | null> }
        | undefined;
    if (!mod?.captureCameraPhoto) return null;
    try {
        const item = await mod.captureCameraPhoto();
        return item && item.uri ? item : null;
    } catch {
        return null;
    }
}

async function pickDeviceFiles(maxCount = 3): Promise<MediaAttachment[]> {
    if (Platform.OS !== 'android') return [];
    const mod = NativeModules.RivoMediaLibrary as
        | { pickFiles?: (max: number) => Promise<MediaAttachment[]> }
        | undefined;
    if (!mod?.pickFiles) return [];
    try {
        const rows = await mod.pickFiles(maxCount);
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

export function MediaLibrarySheet({
    visible,
    isDark,
    recentMedia,
    initialSelectedIds,
    onClose,
    onConfirm,
    onPickSystemCamera,
    onPickSystemFile,
}: {
    visible: boolean;
    isDark: boolean;
    recentMedia: MediaAttachment[];
    initialSelectedIds?: string[];
    onClose: () => void;
    onConfirm: (items: MediaAttachment[]) => void;
    onPickSystemCamera?: () => void;
    onPickSystemFile?: () => void;
}) {
    const insets = useSafeAreaInsets();
    const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds ?? []);
    const [gridOpen, setGridOpen] = useState(false);
    const [filterMenuOpen, setFilterMenuOpen] = useState(false);
    const [activeFilter, setActiveFilter] = useState<'recent' | 'photo'>('photo');
    const [devicePhotos, setDevicePhotos] = useState<MediaAttachment[]>([]);
    const [sheetMounted, setSheetMounted] = useState(visible);

    const backdropOpacity = useRef(new Animated.Value(0)).current;
    const translateY = useRef(new Animated.Value(SHEET_SCREEN_HEIGHT)).current;
    const sheetScale = useRef(new Animated.Value(0.96)).current;
    const addBtnAnim = useRef(new Animated.Value(0)).current;
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const initialSelectedIdsRef = useRef(initialSelectedIds);
    initialSelectedIdsRef.current = initialSelectedIds;
    const sheetMountedRef = useRef(sheetMounted);
    sheetMountedRef.current = sheetMounted;

    const panResponder = useMemo(
        () =>
            PanResponder.create({
                onMoveShouldSetPanResponder: (_, g) =>
                    g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.3,
                onPanResponderMove: (_, g) => {
                    if (g.dy > 0) {
                        translateY.setValue(g.dy);
                        backdropOpacity.setValue(Math.max(0, 1 - g.dy / 360));
                    }
                },
                onPanResponderRelease: (_, g) => {
                    if (g.dy > 95 || g.vy > 0.7) {
                        Animated.parallel([
                            Animated.timing(translateY, {
                                toValue: SHEET_SCREEN_HEIGHT,
                                duration: 200,
                                easing: Easing.out(Easing.cubic),
                                useNativeDriver: true,
                            }),
                            Animated.timing(backdropOpacity, {
                                toValue: 0,
                                duration: 180,
                                useNativeDriver: true,
                            }),
                        ]).start(() => {
                            setSheetMounted(false);
                            onCloseRef.current();
                        });
                    } else {
                        Animated.parallel([
                            Animated.spring(translateY, {
                                toValue: 0,
                                tension: 110,
                                friction: 14,
                                useNativeDriver: true,
                            }),
                            Animated.timing(backdropOpacity, {
                                toValue: 1,
                                duration: 160,
                                useNativeDriver: true,
                            }),
                        ]).start();
                    }
                },
            }),
        [backdropOpacity, translateY],
    );

    useEffect(() => {
        if (!visible) {
            if (sheetMountedRef.current) {
                Animated.parallel([
                    Animated.timing(translateY, {
                        toValue: SHEET_SCREEN_HEIGHT,
                        duration: 210,
                        easing: Easing.out(Easing.cubic),
                        useNativeDriver: true,
                    }),
                    Animated.timing(backdropOpacity, {
                        toValue: 0,
                        duration: 180,
                        useNativeDriver: true,
                    }),
                    Animated.timing(sheetScale, {
                        toValue: 0.96,
                        duration: 180,
                        useNativeDriver: true,
                    }),
                ]).start(() => setSheetMounted(false));
            }
            return;
        }
        let cancelled = false;
        setSheetMounted(true);
        setSelectedIds(initialSelectedIdsRef.current ?? []);
        setGridOpen(false);
        setFilterMenuOpen(false);
        translateY.setValue(SHEET_SCREEN_HEIGHT);
        backdropOpacity.setValue(0);
        sheetScale.setValue(0.96);
        Animated.parallel([
            Animated.spring(translateY, {
                toValue: 0,
                tension: 92,
                friction: 13,
                useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
                toValue: 1,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
            Animated.spring(sheetScale, {
                toValue: 1,
                tension: 92,
                friction: 13,
                useNativeDriver: true,
            }),
        ]).start();
        (async () => {
            const granted = await requestMediaPermissions();
            if (!granted || cancelled) return;
            const rows = await fetchDeviceImages(60);
            if (!cancelled && rows.length > 0) {
                setDevicePhotos(rows);
            }
        })().catch(() => { });
        return () => {
            cancelled = true;
        };
    }, [visible, backdropOpacity, sheetScale, translateY]);

    const mergedMedia = useMemo(() => {
        const out: MediaAttachment[] = [];
        const seenUri = new Set<string>();
        const seenId = new Set<string>();
        for (const item of [...recentMedia, ...devicePhotos]) {
            const key = `${item.kind}:${item.uri || item.name}`;
            if (seenUri.has(key) || seenId.has(item.id)) continue;
            seenUri.add(key);
            seenId.add(item.id);
            out.push(item);
        }
        return out;
    }, [recentMedia, devicePhotos]);

    const photoItems = useMemo(
        () => mergedMedia.filter((m) => m.kind === 'image'),
        [mergedMedia],
    );
    const gridItems = activeFilter === 'photo' ? photoItems : recentMedia;

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => {
            if (prev.includes(id)) return prev.filter((x) => x !== id);
            if (prev.length >= 3) return prev;
            return [...prev, id];
        });
    };

    const handleAddSelected = () => {
        const chosen = mergedMedia.filter((m) => selectedIds.includes(m.id)).slice(0, 3);
        if (chosen.length > 0) {
            onConfirm(chosen);
        }
        onClose();
    };

    const bg = isDark ? '#18191C' : '#F4F5F7';
    const cardBg = isDark ? '#24262B' : '#FFFFFF';
    const textPrimary = isDark ? '#FFFFFF' : '#111827';
    const muted = isDark ? '#9CA3AF' : '#6B7280';
    const divider = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
    const accent = '#0088FF';
    const addCount = selectedIds.length;

    useEffect(() => {
        Animated.timing(addBtnAnim, {
            toValue: addCount > 0 ? 1 : 0,
            duration: addCount > 0 ? 260 : 190,
            easing: addCount > 0
                ? Easing.bezier(0.22, 1, 0.36, 1)
                : Easing.bezier(0.4, 0, 0.2, 1),
            useNativeDriver: false,
        }).start();
    }, [addCount, addBtnAnim]);

    const renderThumbCard = (item: MediaAttachment, size: number) => {
        const picked = selectedIds.includes(item.id);
        return (
            <Pressable
                key={item.id}
                onPress={() => toggleSelect(item.id)}
                style={[
                    styles.thumbTile,
                    {
                        width: size,
                        height: size,
                        backgroundColor: isDark ? '#2C2E33' : '#E5E7EB',
                        borderColor: picked ? accent : 'transparent',
                        borderWidth: picked ? 2 : 0,
                    },
                ]}
            >
                {item.kind === 'image' && item.uri ? (
                    <Image
                        source={{ uri: item.uri }}
                        style={styles.thumbImage}
                        resizeMode="cover"
                    />
                ) : (
                    <View style={styles.fileThumbInner}>
                        <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                                fill={item.kind === 'pdf' ? '#EF4444' : '#3B82F6'}
                            />
                            <Path
                                d="M14 2v6h6"
                                fill="rgba(255,255,255,0.35)"
                            />
                        </Svg>
                        <Text
                            numberOfLines={2}
                            style={[styles.fileThumbName, { color: textPrimary }]}
                        >
                            {item.name}
                        </Text>
                    </View>
                )}
                <View
                    style={[
                        styles.checkCircle,
                        {
                            backgroundColor: picked ? accent : 'rgba(0,0,0,0.28)',
                            borderColor: '#FFFFFF',
                        },
                    ]}
                >
                    {picked ? (
                        <Svg width={12} height={12} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M5 13l4 4L19 7"
                                fill="none"
                                stroke="#FFFFFF"
                                strokeWidth={3}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                    ) : null}
                </View>
            </Pressable>
        );
    };

    return (
        <>
            <Modal
                visible={sheetMounted && !gridOpen}
                transparent
                animationType="none"
                statusBarTranslucent
                onRequestClose={onClose}
            >
                <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
                    <Pressable style={styles.backdropTap} onPress={onClose} />
                    <Animated.View
                        {...panResponder.panHandlers}
                        style={[
                            styles.sheet,
                            {
                                backgroundColor: bg,
                                paddingBottom: Math.max(18, insets.bottom + 14),
                                transform: [{ translateY }, { scale: sheetScale }],
                            },
                        ]}
                    >
                        <View style={styles.panelHeaderRow}>
                            <Text style={[styles.panelLibraryLabel, { color: muted }]}>
                                Library
                            </Text>
                            <Pressable
                                onPress={() => {
                                    const remaining = Math.max(0, 3 - selectedIds.length);
                                    if (remaining === 0) return;
                                    pickDeviceImages(remaining)
                                        .then((picked) => {
                                            if (picked.length > 0) {
                                                const already = mergedMedia.filter((m) =>
                                                    selectedIds.includes(m.id),
                                                );
                                                onConfirm([...already, ...picked].slice(0, 3));
                                                onClose();
                                            }
                                        })
                                        .catch(() => { });
                                }}
                                hitSlop={10}
                            >
                                <Text style={[styles.seeAllText, { color: accent }]}>See all</Text>
                            </Pressable>
                        </View>

                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            style={styles.recentStripScroll}
                            contentContainerStyle={styles.recentStrip}
                        >
                            <Pressable
                                onPress={() => {
                                    if (onPickSystemCamera) {
                                        onPickSystemCamera();
                                        return;
                                    }
                                    const remaining = Math.max(0, 3 - selectedIds.length);
                                    if (remaining === 0) return;
                                    captureCameraPhoto()
                                        .then((photo) => {
                                            if (photo) {
                                                const already = mergedMedia.filter((m) =>
                                                    selectedIds.includes(m.id),
                                                );
                                                onConfirm([...already, photo].slice(0, 3));
                                                onClose();
                                            }
                                        })
                                        .catch(() => { });
                                }}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={[styles.cameraTile, { backgroundColor: cardBg }]}
                            >
                                <Image
                                    source={ICON_CAMERA}
                                    style={[styles.cameraIconImg, { tintColor: textPrimary }]}
                                    resizeMode="contain"
                                />
                            </Pressable>
                            {mergedMedia.slice(0, 12).map((item) => renderThumbCard(item, 88))}
                            {mergedMedia.length === 0 ? (
                                <View style={[styles.emptyRecentCard, { backgroundColor: cardBg }]}>
                                    <Text style={[styles.emptyRecentText, { color: muted }]}>
                                        Recent media will appear here
                                    </Text>
                                </View>
                            ) : null}
                        </ScrollView>

                        <View style={[styles.actionCard, { backgroundColor: cardBg }]}>
                            <Pressable
                                onPress={() => {
                                    const remaining = Math.max(0, 3 - selectedIds.length);
                                    if (remaining === 0) return;
                                    pickDeviceImages(remaining)
                                        .then((picked) => {
                                            if (picked.length > 0) {
                                                const already = mergedMedia.filter((m) =>
                                                    selectedIds.includes(m.id),
                                                );
                                                onConfirm([...already, ...picked].slice(0, 3));
                                                onClose();
                                            }
                                        })
                                        .catch(() => { });
                                }}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={styles.actionRow}
                            >
                                <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                    <Rect
                                        x={3.5}
                                        y={4.5}
                                        width={17}
                                        height={15}
                                        rx={4}
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.85}
                                    />
                                    <Circle cx={8.5} cy={9.6} r={1.35} fill={textPrimary} />
                                    <Path
                                        d="M4.8 17.6l4-4a1.2 1.2 0 0 1 1.7 0l1.9 1.9 2.1-2.1a1.2 1.2 0 0 1 1.7 0l3 3.1"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.8}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                                <Text style={[styles.actionText, { color: textPrimary }]}>
                                    My Photos
                                </Text>
                            </Pressable>
                            <View style={[styles.actionDivider, { backgroundColor: divider }]} />
                            <Pressable
                                onPress={() => {
                                    if (onPickSystemFile) {
                                        onPickSystemFile();
                                        return;
                                    }
                                    const remaining = Math.max(0, 3 - selectedIds.length);
                                    if (remaining === 0) return;
                                    pickDeviceFiles(remaining)
                                        .then((picked) => {
                                            if (picked.length > 0) {
                                                const already = mergedMedia.filter((m) =>
                                                    selectedIds.includes(m.id),
                                                );
                                                onConfirm([...already, ...picked].slice(0, 3));
                                                onClose();
                                            }
                                        })
                                        .catch(() => { });
                                }}
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
                                }}
                                style={styles.actionRow}
                            >
                                <Image
                                    source={ICON_FILES}
                                    style={[styles.rowIconImg, { tintColor: textPrimary }]}
                                    resizeMode="contain"
                                />
                                <Text style={[styles.actionText, { color: textPrimary }]}>
                                    Files
                                </Text>
                            </Pressable>
                        </View>

                        <Animated.View
                            pointerEvents={addCount > 0 ? 'auto' : 'none'}
                            style={{
                                height: addBtnAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [0, 50],
                                }),
                                opacity: addBtnAnim.interpolate({
                                    inputRange: [0, 0.25, 1],
                                    outputRange: [0, 0.55, 1],
                                }),
                                marginTop: addBtnAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [-16, 0],
                                }),
                                transform: [
                                    {
                                        scale: addBtnAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [0.92, 1],
                                        }),
                                    },
                                    {
                                        translateY: addBtnAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [10, 0],
                                        }),
                                    },
                                ],
                                overflow: 'hidden',
                            }}
                        >
                            <Pressable
                                onPress={handleAddSelected}
                                disabled={addCount === 0}
                                android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
                                style={styles.addBtn}
                            >
                                <Text style={styles.addBtnText}>
                                    {`Add ${Math.max(1, addCount)} ${addCount === 1 ? 'item' : 'items'}`}
                                </Text>
                                <Animated.View
                                    pointerEvents="none"
                                    style={[
                                        styles.addBtnBlurVeil,
                                        {
                                            opacity: addBtnAnim.interpolate({
                                                inputRange: [0, 0.6, 1],
                                                outputRange: [0.55, 0.18, 0],
                                            }),
                                        },
                                    ]}
                                />
                            </Pressable>
                        </Animated.View>
                    </Animated.View>
                </Animated.View>
            </Modal>

            <Modal
                visible={visible && gridOpen}
                transparent
                animationType="slide"
                onRequestClose={() => setGridOpen(false)}
            >
                <View
                    style={[
                        styles.fullGridSheet,
                        {
                            backgroundColor: isDark ? '#121316' : '#FFFFFF',
                            paddingTop: Math.max(14, insets.top + 8),
                            paddingBottom: Math.max(12, insets.bottom + 8),
                        },
                    ]}
                >
                    <View style={styles.gridHeader}>
                        <Pressable
                            onPress={() => {
                                setFilterMenuOpen(false);
                                setGridOpen(false);
                            }}
                            style={[
                                styles.gridIconBtn,
                                { backgroundColor: isDark ? '#24262B' : '#F3F4F6' },
                            ]}
                        >
                            <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M18 6L6 18M6 6l12 12"
                                    stroke={textPrimary}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            </Svg>
                        </Pressable>

                        <Pressable
                            onPress={() => setFilterMenuOpen((p) => !p)}
                            style={styles.gridTitleBtn}
                        >
                            <Text style={[styles.gridTitle, { color: textPrimary }]}>
                                {activeFilter === 'photo' ? 'Photo' : 'Recently uploaded'}
                            </Text>
                            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M6 9l6 6 6-6"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </Pressable>

                        <Pressable
                            onPress={handleAddSelected}
                            disabled={addCount === 0}
                            style={[
                                styles.gridConfirmBtn,
                                { opacity: addCount > 0 ? 1 : 0.45 },
                            ]}
                        >
                            <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M5 13l4 4L19 7"
                                    fill="none"
                                    stroke="#FFFFFF"
                                    strokeWidth={2.5}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </Pressable>
                    </View>

                    <Text style={[styles.gridSub, { color: muted }]}>
                        Select up to 3 photos or files
                    </Text>

                    {filterMenuOpen ? (
                        <View
                            style={[
                                styles.filterDropdown,
                                {
                                    backgroundColor: isDark ? '#24262B' : '#FFFFFF',
                                    borderColor: divider,
                                },
                            ]}
                        >
                            <Pressable
                                onPress={() => {
                                    setActiveFilter('recent');
                                    setFilterMenuOpen(false);
                                }}
                                style={styles.filterOption}
                            >
                                <Text style={[styles.filterOptionText, { color: textPrimary }]}>
                                    Recently uploaded
                                </Text>
                                {activeFilter === 'recent' ? (
                                    <Text style={{ color: accent, fontWeight: '700' }}>✓</Text>
                                ) : null}
                            </Pressable>
                            <View style={[styles.actionDivider, { backgroundColor: divider }]} />
                            <Pressable
                                onPress={() => {
                                    setActiveFilter('photo');
                                    setFilterMenuOpen(false);
                                }}
                                style={styles.filterOption}
                            >
                                <Text style={[styles.filterOptionText, { color: textPrimary }]}>
                                    Photo
                                </Text>
                                {activeFilter === 'photo' ? (
                                    <Text style={{ color: accent, fontWeight: '700' }}>✓</Text>
                                ) : null}
                            </Pressable>
                        </View>
                    ) : null}

                    <FlatList
                        data={gridItems}
                        keyExtractor={(item) => item.id}
                        numColumns={3}
                        columnWrapperStyle={styles.gridRow}
                        contentContainerStyle={styles.gridContent}
                        ListEmptyComponent={
                            <View style={styles.gridEmpty}>
                                <Text style={[styles.emptyRecentText, { color: muted }]}>
                                    No cached media yet.
                                </Text>
                            </View>
                        }
                        renderItem={({ item }) => renderThumbCard(item, 112)}
                    />
                </View>
            </Modal>
        </>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.38)',
        justifyContent: 'flex-end',
    },
    backdropTap: {
        flex: 1,
    },
    sheet: {
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        paddingTop: 22,
        paddingHorizontal: 18,
        gap: 16,
    },
    panelHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 2,
    },
    panelLibraryLabel: {
        fontSize: 16,
        fontWeight: '500',
    },
    cameraIconImg: {
        width: 28,
        height: 28,
    },
    rowIconImg: {
        width: 22,
        height: 22,
    },
    sheetHeaderTitle: {
        fontSize: 18,
        fontWeight: '600',
    },
    stripHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 2,
    },
    stripLabel: {
        fontSize: 14,
        fontWeight: '600',
    },
    sheetBody: {
        gap: 12,
        paddingTop: 2,
    },
    sheetTitle: {
        fontSize: 15,
        fontWeight: '600',
    },
    seeAllText: {
        fontSize: 15,
        fontWeight: '600',
    },
    recentStripScroll: {
        marginHorizontal: -18,
    },
    recentStrip: {
        gap: 10,
        paddingHorizontal: 18,
        paddingVertical: 2,
    },
    cameraTile: {
        width: 88,
        height: 88,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    thumbTile: {
        borderRadius: 20,
        overflow: 'hidden',
        position: 'relative',
    },
    thumbImage: {
        width: '100%',
        height: '100%',
    },
    fileThumbInner: {
        flex: 1,
        padding: 8,
        justifyContent: 'space-between',
    },
    fileThumbName: {
        fontSize: 11,
        fontWeight: '500',
    },
    checkCircle: {
        position: 'absolute',
        top: 6,
        right: 6,
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 1.8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyRecentCard: {
        height: 86,
        borderRadius: 18,
        paddingHorizontal: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyRecentText: {
        fontSize: 13.5,
        fontWeight: '500',
    },
    actionCard: {
        borderRadius: 24,
        overflow: 'hidden',
    },
    actionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        paddingHorizontal: 18,
        paddingVertical: 16,
    },
    actionText: {
        fontSize: 16.5,
        fontWeight: '400',
    },
    actionDivider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: 16,
    },
    addBtn: {
        height: 48,
        borderRadius: 24,
        backgroundColor: '#0088FF',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    addBtnText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
    },
    addBtnBlurVeil: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: '#FFFFFF',
    },
    fullGridSheet: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        paddingHorizontal: 14,
    },
    gridHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    gridIconBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
    },
    gridTitleBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    gridTitle: {
        fontSize: 17,
        fontWeight: '600',
    },
    gridConfirmBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: '#0088FF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    gridSub: {
        fontSize: 13,
        textAlign: 'center',
        marginBottom: 12,
    },
    filterDropdown: {
        position: 'absolute',
        top: 90,
        alignSelf: 'center',
        width: 220,
        borderRadius: 16,
        borderWidth: 1,
        zIndex: 20,
        overflow: 'hidden',
    },
    filterOption: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 13,
    },
    filterOptionText: {
        fontSize: 15,
        fontWeight: '500',
    },
    gridContent: {
        gap: 8,
        paddingBottom: 20,
    },
    gridRow: {
        gap: 8,
    },
    gridEmpty: {
        paddingVertical: 64,
        alignItems: 'center',
    },
});
