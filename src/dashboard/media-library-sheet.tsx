import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useState } from 'react';
import {
    FlatList,
    Image,
    Modal,
    NativeModules,
    PermissionsAndroid,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import BottomSheet from '../components/bottom-sheet';

export type AttachmentKind = 'image' | 'pdf' | 'file';

export interface MediaAttachment {
    id: string;
    kind: AttachmentKind;
    name: string;
    uri?: string;
    mimeType?: string;
    sizeLabel?: string;
    addedAt: number;
}

const RECENT_MEDIA_KEY = '@rivo_recent_media_v1';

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
    const seen = new Set<string>();
    for (const item of items) {
        const key = `${item.kind}:${item.uri || item.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
        if (deduped.length >= 30) break;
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

    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        setSelectedIds(initialSelectedIds ?? []);
        setGridOpen(false);
        setFilterMenuOpen(false);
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
    }, [visible, initialSelectedIds]);

    const mergedMedia = useMemo(() => {
        const out: MediaAttachment[] = [];
        const seen = new Set<string>();
        for (const item of [...recentMedia, ...devicePhotos]) {
            const key = `${item.kind}:${item.uri || item.name}`;
            if (seen.has(key)) continue;
            seen.add(key);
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
            if (prev.length >= 9) return prev;
            return [...prev, id];
        });
    };

    const handleAddSelected = () => {
        const chosen = mergedMedia.filter((m) => selectedIds.includes(m.id));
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
            <BottomSheet
                visible={visible && !gridOpen}
                onClose={onClose}
                header={
                    <Text style={[styles.sheetHeaderTitle, { color: textPrimary }]}>
                        Library
                    </Text>
                }
                footer={
                    addCount > 0 ? (
                        <Pressable
                            onPress={handleAddSelected}
                            android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
                            style={styles.addBtn}
                        >
                            <Text style={styles.addBtnText}>
                                {`Add ${addCount} ${addCount === 1 ? 'item' : 'items'}`}
                            </Text>
                        </Pressable>
                    ) : undefined
                }
            >
                <View style={styles.sheetBody}>
                    <View style={styles.stripHeaderRow}>
                        <Text style={[styles.stripLabel, { color: muted }]}>Recent</Text>
                        <Pressable
                            onPress={() => {
                                requestMediaPermissions().catch(() => { });
                                setActiveFilter('photo');
                                setGridOpen(true);
                            }}
                            hitSlop={10}
                        >
                            <Text style={[styles.seeAllText, { color: accent }]}>See all</Text>
                        </Pressable>
                    </View>
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.recentStrip}
                    >
                        <Pressable
                            onPress={() => {
                                requestMediaPermissions().catch(() => { });
                                if (onPickSystemCamera) onPickSystemCamera();
                            }}
                            style={[
                                styles.cameraTile,
                                { backgroundColor: cardBg },
                            ]}
                        >
                            <Svg width={26} height={26} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={1.8}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                                <Rect
                                    x={9}
                                    y={10}
                                    width={6}
                                    height={6}
                                    rx={3}
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={1.8}
                                />
                            </Svg>
                        </Pressable>
                        {mergedMedia.slice(0, 12).map((item) => renderThumbCard(item, 86))}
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
                                requestMediaPermissions().catch(() => { });
                                setActiveFilter('recent');
                                setGridOpen(true);
                            }}
                            android_ripple={{
                                color: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
                            }}
                            style={styles.actionRow}
                        >
                            <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={1.8}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                            <Text style={[styles.actionText, { color: textPrimary }]}>
                                Recently uploaded
                            </Text>
                        </Pressable>
                        <View style={[styles.actionDivider, { backgroundColor: divider }]} />
                        <Pressable
                            onPress={() => {
                                requestMediaPermissions().catch(() => { });
                                if (onPickSystemFile) onPickSystemFile();
                            }}
                            android_ripple={{
                                color: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
                            }}
                            style={styles.actionRow}
                        >
                            <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={1.8}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                            <Text style={[styles.actionText, { color: textPrimary }]}>
                                Files
                            </Text>
                        </Pressable>
                    </View>
                </View>
            </BottomSheet>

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
                        Select up to 9 photos or files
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
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        paddingTop: 18,
        paddingHorizontal: 16,
        gap: 14,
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
    recentStrip: {
        gap: 10,
        paddingVertical: 2,
    },
    cameraTile: {
        width: 86,
        height: 86,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    thumbTile: {
        borderRadius: 16,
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
        borderRadius: 20,
        overflow: 'hidden',
    },
    actionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 16,
        paddingVertical: 15,
    },
    actionText: {
        fontSize: 16,
        fontWeight: '500',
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
