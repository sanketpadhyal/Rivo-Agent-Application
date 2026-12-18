import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOKEN_USAGE_STORAGE_KEY = '@rivo_token_usage_v1';

export type TokenUsageKind = 'chat' | 'vision' | 'imagegen';

export interface TokenUsageRecord {
    totalTokens: number;
    chatTokens: number;
    visionTokens: number;
    imageGenTokens: number;
    chatCount: number;
    visionCount: number;
    imageGenCount: number;
    daily: Record<string, number>;
    firstUsedAt: number;
    updatedAt: number;
}

const SCALE_UNITS: Array<{ value: number; suffix: string }> = [
    { value: 1e33, suffix: 'Dc' },
    { value: 1e30, suffix: 'No' },
    { value: 1e27, suffix: 'Oc' },
    { value: 1e24, suffix: 'Sp' },
    { value: 1e21, suffix: 'Sx' },
    { value: 1e18, suffix: 'Qi' },
    { value: 1e15, suffix: 'Qa' },
    { value: 1e12, suffix: 'T' },
    { value: 1e9, suffix: 'B' },
    { value: 1e6, suffix: 'M' },
    { value: 1e3, suffix: 'K' },
];

export function getDayKey(date: Date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function formatShortDate(dayKey: string): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return dayKey;
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

export function createEmptyTokenUsage(firstUsedAt: number = Date.now()): TokenUsageRecord {
    return {
        totalTokens: 0,
        chatTokens: 0,
        visionTokens: 0,
        imageGenTokens: 0,
        chatCount: 0,
        visionCount: 0,
        imageGenCount: 0,
        daily: {},
        firstUsedAt,
        updatedAt: Date.now(),
    };
}

export function estimateTokens(text: string): number {
    const clean = text.trim();
    if (!clean) return 0;
    return Math.max(1, Math.ceil(clean.length / 4));
}

export function formatTokenCount(count: number): string {
    const safe = Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0);
    if (safe >= 1e36) {
        return safe.toExponential(2).replace('+', '');
    }
    for (const unit of SCALE_UNITS) {
        if (safe >= unit.value) {
            const scaled = safe / unit.value;
            const formatted =
                scaled >= 100
                    ? Math.floor(scaled).toString()
                    : scaled >= 10
                        ? scaled.toFixed(1).replace(/\.0$/, '')
                        : scaled.toFixed(2).replace(/\.?0+$/, '');
            return `${formatted}${unit.suffix}`;
        }
    }
    return String(safe);
}

export function formatExactTokens(count: number): string {
    const safe = Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0);
    if (safe >= 1e15) {
        return formatTokenCount(safe);
    }
    return safe.toLocaleString();
}

export async function loadTokenUsage(): Promise<TokenUsageRecord> {
    try {
        const raw = await AsyncStorage.getItem(TOKEN_USAGE_STORAGE_KEY);
        if (!raw) {
            const initial = createEmptyTokenUsage();
            await AsyncStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(initial));
            return initial;
        }
        const parsed = JSON.parse(raw) as Partial<TokenUsageRecord>;
        const chatTokens = Math.max(0, Number(parsed.chatTokens) || 0);
        const visionTokens = Math.max(0, Number(parsed.visionTokens) || 0);
        const imageGenTokens = Math.max(0, Number(parsed.imageGenTokens) || 0);
        const totalTokens = chatTokens + visionTokens + imageGenTokens;
        const firstUsedAt = Number(parsed.firstUsedAt) || Number(parsed.updatedAt) || Date.now();
        const rawDaily = parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {};
        const daily: Record<string, number> = {};
        for (const [k, v] of Object.entries(rawDaily)) {
            const n = Math.max(0, Number(v) || 0);
            if (n > 0) daily[k] = n;
        }
        if (Object.keys(daily).length === 0 && totalTokens > 0) {
            daily[getDayKey(new Date(Number(parsed.updatedAt) || Date.now()))] = totalTokens;
        }
        return {
            totalTokens,
            chatTokens,
            visionTokens,
            imageGenTokens,
            chatCount: Math.max(0, Number(parsed.chatCount) || 0),
            visionCount: Math.max(0, Number(parsed.visionCount) || 0),
            imageGenCount: Math.max(0, Number(parsed.imageGenCount) || 0),
            daily,
            firstUsedAt,
            updatedAt: Number(parsed.updatedAt) || Date.now(),
        };
    } catch {
        return createEmptyTokenUsage();
    }
}

export async function recordTokenUsage(
    current: TokenUsageRecord,
    params: {
        kind: TokenUsageKind;
        tokens: number;
    },
): Promise<TokenUsageRecord> {
    const add = Math.max(0, Math.round(params.tokens));
    const todayKey = getDayKey();
    const nextDaily = {
        ...current.daily,
        [todayKey]: (current.daily[todayKey] || 0) + add,
    };
    const next: TokenUsageRecord = {
        ...current,
        chatTokens: current.chatTokens + (params.kind === 'chat' ? add : 0),
        visionTokens: current.visionTokens + (params.kind === 'vision' ? add : 0),
        imageGenTokens: current.imageGenTokens + (params.kind === 'imagegen' ? add : 0),
        chatCount: current.chatCount + (params.kind === 'chat' ? 1 : 0),
        visionCount: current.visionCount + (params.kind === 'vision' ? 1 : 0),
        imageGenCount: current.imageGenCount + (params.kind === 'imagegen' ? 1 : 0),
        totalTokens: current.totalTokens + add,
        daily: nextDaily,
        firstUsedAt: current.firstUsedAt || Date.now(),
        updatedAt: Date.now(),
    };
    try {
        await AsyncStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
    }
    return next;
}

export async function resetTokenUsage(keepFirstUsedAt?: number): Promise<TokenUsageRecord> {
    const empty = createEmptyTokenUsage(keepFirstUsedAt || Date.now());
    try {
        await AsyncStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(empty));
    } catch {
    }
    return empty;
}

export interface HeatmapWeek {
    monthLabel: string;
    days: Array<{ key: string; tokens: number; level: 0 | 1 | 2 | 3 | 4; isFuture: boolean }>;
}

export function buildContributionWeeks(
    daily: Record<string, number>,
    firstUsedAt: number,
    minWeeks = 14,
): { weeks: HeatmapWeek[]; activeDays: number; streak: number } {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const start = new Date(firstUsedAt || today.getTime());
    start.setHours(0, 0, 0, 0);
    const minStart = new Date(today);
    minStart.setDate(minStart.getDate() - (minWeeks * 7 - 1));
    const effectiveStart = start < minStart ? start : minStart;

    const alignedStart = new Date(effectiveStart);
    alignedStart.setDate(alignedStart.getDate() - alignedStart.getDay());

    const values = Object.values(daily).filter((v) => v > 0);
    const maxDay = values.length > 0 ? Math.max(...values) : 0;

    const getLevel = (tokens: number): 0 | 1 | 2 | 3 | 4 => {
        if (tokens <= 0 || maxDay <= 0) return 0;
        const ratio = tokens / maxDay;
        if (ratio >= 0.75) return 4;
        if (ratio >= 0.45) return 3;
        if (ratio >= 0.2) return 2;
        return 1;
    };

    const weeks: HeatmapWeek[] = [];
    const cursor = new Date(alignedStart);
    let lastMonth = -1;
    let activeDays = 0;

    while (cursor <= today || cursor.getDay() !== 0) {
        const weekStartMonth = cursor.getMonth();
        const showMonth = weekStartMonth !== lastMonth && cursor <= today;
        const monthLabel = showMonth
            ? cursor.toLocaleDateString('en-US', { month: 'short' })
            : '';
        if (showMonth) lastMonth = weekStartMonth;

        const days: HeatmapWeek['days'] = [];
        for (let i = 0; i < 7; i += 1) {
            const key = getDayKey(cursor);
            const isFuture = cursor > today;
            const tokens = isFuture ? 0 : daily[key] || 0;
            if (!isFuture && tokens > 0) activeDays += 1;
            days.push({
                key,
                tokens,
                level: isFuture ? 0 : getLevel(tokens),
                isFuture,
            });
            cursor.setDate(cursor.getDate() + 1);
        }
        weeks.push({ monthLabel, days });
        if (weeks.length > 60) break;
    }

    let streak = 0;
    const streakCursor = new Date(today);
    if ((daily[getDayKey(streakCursor)] || 0) <= 0) {
        streakCursor.setDate(streakCursor.getDate() - 1);
    }
    while ((daily[getDayKey(streakCursor)] || 0) > 0) {
        streak += 1;
        streakCursor.setDate(streakCursor.getDate() - 1);
    }

    return { weeks, activeDays, streak };
}
