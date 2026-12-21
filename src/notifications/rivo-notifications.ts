import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { generateNotificationIdeas } from '../dashboard/local-llm';
import type { LocalUserProfile } from '../setup-pages/user-profile';

const SENT_NOTIF_HISTORY_KEY = '@rivo_sent_notifications_v1';
const MAX_HISTORY_ITEMS = 80;
const DEFAULT_INTERVAL_MINUTES = 240;

export interface RivoNotificationItem {
    title: string;
    body: string;
    prompt: string;
}

interface NativeRivoNotifications {
    showNow(title: string, body: string, prompt: string | null): Promise<boolean>;
    syncSchedule(
        enabled: boolean,
        intervalMinutes: number,
        queueJson: string,
        interestsCsv: string,
        userName: string,
    ): Promise<boolean>;
    cancelAll(): Promise<boolean>;
}

const nativeNotifications: NativeRivoNotifications | undefined =
    Platform.OS === 'android' ? NativeModules.RivoNotifications : undefined;

function getTimeOfDay(): 'morning' | 'afternoon' | 'evening' | 'late night' {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 17) return 'afternoon';
    if (hour >= 17 && hour < 22) return 'evening';
    return 'late night';
}

function normalizeText(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function readSentHistory(): Promise<string[]> {
    try {
        const raw = await AsyncStorage.getItem(SENT_NOTIF_HISTORY_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
            ? parsed.filter((x): x is string => typeof x === 'string')
            : [];
    } catch {
        return [];
    }
}

async function appendSentHistory(bodies: string[]): Promise<void> {
    if (bodies.length === 0) return;
    try {
        const existing = await readSentHistory();
        const merged = [...existing, ...bodies].slice(-MAX_HISTORY_ITEMS);
        await AsyncStorage.setItem(SENT_NOTIF_HISTORY_KEY, JSON.stringify(merged));
    } catch {
    }
}

function composeDynamicCandidates(params: {
    userName: string;
    interests: string[];
    recentTopics: string[];
    timeOfDay: string;
    avoidSet: Set<string>;
    count: number;
}): RivoNotificationItem[] {
    const topicPool = [
        ...params.interests,
        ...params.recentTopics.filter((t) => t.length >= 3 && t.length <= 36),
    ].filter(Boolean);
    const topics =
        topicPool.length > 0
            ? Array.from(new Set(topicPool))
            : ['AI & Tech', 'Coding', 'Science', 'Design'];

    const secondaryTopics =
        topics.length > 1
            ? topics
            : [...topics, 'futuristic architecture', 'minimalist UI', 'space photography'];

    const openersByTime: Record<string, string[]> = {
        morning: ['Fresh morning spark', 'Start sharp today', 'Morning idea', 'New today'],
        afternoon: ['Midday reset', 'Quick afternoon idea', 'Take a 2-min break', 'Fresh angle'],
        evening: ['Evening explore', 'Unwind with an idea', 'Tonight in Rivo', 'Evening spark'],
        'late night': ['Late-night curiosity', 'Quiet-hour thought', 'Midnight spark', 'Night explore'],
    };

    const openers = openersByTime[params.timeOfDay] || openersByTime.afternoon;
    const namePrefix = params.userName ? `${params.userName}, ` : '';
    const dateTag = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const builders: Array<(t1: string, t2: string, opener: string) => RivoNotificationItem> = [
        (t1, _t2, opener) => ({
            title: 'Rivo AI',
            body: `${opener}: ${namePrefix}try a 4-question offline quiz on ${t1} (${dateTag}).`,
            prompt: `Quiz me with 4 fresh MCQs on ${t1}.`,
        }),
        (t1, t2, opener) => ({
            title: 'Rivo AI',
            body: `${opener}: Generate an HD concept blending ${t1} and ${t2}.`,
            prompt: `Generate an HD image blending ${t1} and ${t2} in a clean editorial style.`,
        }),
        (t1, _t2, opener) => ({
            title: 'Rivo AI',
            body: `${opener}: Ask for 3 surprising facts about ${t1} you likely missed.`,
            prompt: `Share 3 surprising, lesser-known facts about ${t1}.`,
        }),
        (t1, _t2, opener) => ({
            title: 'Rivo AI',
            body: `${opener}: Want a 60-second voice breakdown of ${t1}?`,
            prompt: `Give me a crisp 60-second spoken-style summary of a key concept in ${t1}.`,
        }),
        (t1, t2, _opener) => ({
            title: 'Rivo AI',
            body: `${namePrefix}Ready to connect ${t1} with ${t2} in one quick brainstorm?`,
            prompt: `Brainstorm 3 practical project ideas combining ${t1} and ${t2}.`,
        }),
        (t1, _t2, _opener) => ({
            title: 'Rivo AI',
            body: `1 new prompt waiting: test your instincts on ${t1} with Rivo Thinking mode.`,
            prompt: `Give me one challenging problem in ${t1} and walk me through solving it step by step.`,
        }),
        (t1, _t2, opener) => ({
            title: 'Rivo AI',
            body: `${opener}: Create a minimalist wallpaper inspired by ${t1}.`,
            prompt: `Generate an HD minimalist dark wallpaper inspired by ${t1}.`,
        }),
    ];

    const seed = Math.floor(Date.now() / 1000);
    const out: RivoNotificationItem[] = [];
    const localSeen = new Set<string>();

    for (let attempt = 0; attempt < params.count * 6 && out.length < params.count; attempt += 1) {
        const t1 = topics[(seed + attempt) % topics.length];
        const t2 = secondaryTopics[(seed + attempt * 3 + 1) % secondaryTopics.length];
        const opener = openers[(seed + attempt * 2) % openers.length];
        const builder = builders[(seed + attempt) % builders.length];
        const item = builder(t1, t2 === t1 ? 'future tech' : t2, opener);
        const norm = normalizeText(item.body);
        if (!params.avoidSet.has(norm) && !localSeen.has(norm)) {
            localSeen.add(norm);
            out.push(item);
        }
    }

    if (out.length === 0) {
        const fallbackTopic = topics[seed % topics.length];
        const uniqueStamp = new Date().toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
        });
        out.push({
            title: 'Rivo AI',
            body: `New idea (${uniqueStamp}): explore ${fallbackTopic} or generate a fresh HD visual.`,
            prompt: `Give me a fresh idea or mini-quiz on ${fallbackTopic}.`,
        });
    }

    return out;
}

export async function buildFreshNotifications(params: {
    profile?: LocalUserProfile | null;
    recentTopics?: string[];
    count?: number;
}): Promise<RivoNotificationItem[]> {
    const count = params.count ?? 6;
    const userName = (params.profile?.name || '').trim().split(/\s+/)[0] || '';
    const interests = params.profile?.interests ?? [];
    const recentTopics = (params.recentTopics ?? [])
        .map((t) => t.trim())
        .filter((t) => t.length > 2 && t.toLowerCase() !== 'new chat');
    const timeOfDay = getTimeOfDay();

    const history = await readSentHistory();
    const avoidSet = new Set(history.map(normalizeText));

    const aiIdeas = await generateNotificationIdeas({
        userName,
        interests,
        recentTopics,
        timeOfDay,
        avoidList: history.slice(-8),
        count: Math.min(count, 5),
    });

    const results: RivoNotificationItem[] = [];
    for (const idea of aiIdeas) {
        const norm = normalizeText(idea.body);
        if (!avoidSet.has(norm)) {
            avoidSet.add(norm);
            results.push({
                title: 'Rivo AI',
                body: idea.body,
                prompt: idea.prompt,
            });
        }
    }

    if (results.length < count) {
        const procedural = composeDynamicCandidates({
            userName,
            interests,
            recentTopics,
            timeOfDay,
            avoidSet,
            count: count - results.length,
        });
        results.push(...procedural);
    }

    return results.slice(0, count);
}

export async function syncRivoNotifications(params: {
    enabled: boolean;
    profile?: LocalUserProfile | null;
    recentTopics?: string[];
    intervalMinutes?: number;
}): Promise<void> {
    if (!nativeNotifications) return;

    if (!params.enabled) {
        await nativeNotifications.syncSchedule(false, DEFAULT_INTERVAL_MINUTES, '[]', '', '');
        return;
    }

    const userName = (params.profile?.name || '').trim();
    const interestsCsv = (params.profile?.interests ?? []).join(',');
    const queue = await buildFreshNotifications({
        profile: params.profile,
        recentTopics: params.recentTopics,
        count: 8,
    });

    await nativeNotifications.syncSchedule(
        true,
        params.intervalMinutes ?? DEFAULT_INTERVAL_MINUTES,
        JSON.stringify(queue),
        interestsCsv,
        userName,
    );
}

export async function sendFreshNotificationNow(params: {
    profile?: LocalUserProfile | null;
    recentTopics?: string[];
}): Promise<RivoNotificationItem | null> {
    const items = await buildFreshNotifications({
        profile: params.profile,
        recentTopics: params.recentTopics,
        count: 1,
    });
    const next = items[0];
    if (!next) return null;

    if (nativeNotifications) {
        await nativeNotifications.showNow(next.title, next.body, next.prompt);
    }
    await appendSentHistory([next.body]);
    return next;
}

export async function cancelAllRivoNotifications(): Promise<void> {
    if (!nativeNotifications) return;
    await nativeNotifications.cancelAll();
}
