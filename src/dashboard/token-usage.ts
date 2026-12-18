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
    updatedAt: number;
}

export function createEmptyTokenUsage(): TokenUsageRecord {
    return {
        totalTokens: 0,
        chatTokens: 0,
        visionTokens: 0,
        imageGenTokens: 0,
        chatCount: 0,
        visionCount: 0,
        imageGenCount: 0,
        updatedAt: Date.now(),
    };
}

export function estimateTokens(text: string): number {
    const clean = text.trim();
    if (!clean) return 0;
    return Math.max(1, Math.ceil(clean.length / 4));
}

export function formatTokenCount(count: number): string {
    const safe = Math.max(0, Math.round(count));
    if (safe >= 1_000_000) {
        return `${(safe / 1_000_000).toFixed(safe >= 10_000_000 ? 0 : 1)}M`;
    }
    if (safe >= 1000) {
        return `${(safe / 1000).toFixed(safe >= 100_000 ? 0 : 1)}K`;
    }
    return String(safe);
}

export async function loadTokenUsage(): Promise<TokenUsageRecord> {
    try {
        const raw = await AsyncStorage.getItem(TOKEN_USAGE_STORAGE_KEY);
        if (!raw) return createEmptyTokenUsage();
        const parsed = JSON.parse(raw) as Partial<TokenUsageRecord>;
        const chatTokens = Math.max(0, Number(parsed.chatTokens) || 0);
        const visionTokens = Math.max(0, Number(parsed.visionTokens) || 0);
        const imageGenTokens = Math.max(0, Number(parsed.imageGenTokens) || 0);
        return {
            totalTokens: chatTokens + visionTokens + imageGenTokens,
            chatTokens,
            visionTokens,
            imageGenTokens,
            chatCount: Math.max(0, Number(parsed.chatCount) || 0),
            visionCount: Math.max(0, Number(parsed.visionCount) || 0),
            imageGenCount: Math.max(0, Number(parsed.imageGenCount) || 0),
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
    const next: TokenUsageRecord = {
        ...current,
        chatTokens: current.chatTokens + (params.kind === 'chat' ? add : 0),
        visionTokens: current.visionTokens + (params.kind === 'vision' ? add : 0),
        imageGenTokens: current.imageGenTokens + (params.kind === 'imagegen' ? add : 0),
        chatCount: current.chatCount + (params.kind === 'chat' ? 1 : 0),
        visionCount: current.visionCount + (params.kind === 'vision' ? 1 : 0),
        imageGenCount: current.imageGenCount + (params.kind === 'imagegen' ? 1 : 0),
        totalTokens: current.totalTokens + add,
        updatedAt: Date.now(),
    };
    try {
        await AsyncStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
    }
    return next;
}

export async function resetTokenUsage(): Promise<TokenUsageRecord> {
    const empty = createEmptyTokenUsage();
    try {
        await AsyncStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(empty));
    } catch {
    }
    return empty;
}
