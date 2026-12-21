import AsyncStorage from '@react-native-async-storage/async-storage';
import { isNewerVersion } from './version-utils';

export const CURRENT_APP_VERSION = '4.0.0';
export const GITHUB_RELEASES_API =
    'https://api.github.com/repos/sanketpadhyal/Rivo-Agent-Application/releases/latest';
export const GITHUB_RELEASES_PAGE =
    'https://github.com/sanketpadhyal/Rivo-Agent-Application/releases/latest';

const DISMISSED_UPDATE_TAG_KEY = '@rivo_dismissed_update_tag_v1';

export interface AppUpdateInfo {
    tagName: string;
    version: string;
    title: string;
    htmlUrl: string;
    apkUrl: string | null;
    summary: string;
}

function summarizeReleaseBody(body: string): string {
    const cleaned = body
        .replace(/<[^>]+>/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[`*_>#|]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return '';
    return cleaned.length > 150 ? `${cleaned.slice(0, 147).trimEnd()}...` : cleaned;
}

export async function dismissAppUpdateTag(tagName: string): Promise<void> {
    try {
        await AsyncStorage.setItem(DISMISSED_UPDATE_TAG_KEY, tagName);
    } catch {
    }
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const res = await fetch(GITHUB_RELEASES_API, {
            method: 'GET',
            headers: {
                Accept: 'application/vnd.github+json',
            },
            signal: controller.signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
            tag_name?: string;
            name?: string;
            html_url?: string;
            body?: string;
            draft?: boolean;
            prerelease?: boolean;
            assets?: Array<{ name?: string; browser_download_url?: string }>;
        };
        if (!data || data.draft || data.prerelease || !data.tag_name) {
            return null;
        }
        const tagName = data.tag_name.trim();
        if (!isNewerVersion(CURRENT_APP_VERSION, tagName)) {
            return null;
        }
        const dismissedTag = await AsyncStorage.getItem(DISMISSED_UPDATE_TAG_KEY).catch(() => null);
        if (dismissedTag === tagName) {
            return null;
        }
        const apkAsset = (data.assets || []).find((a) =>
            (a.name || '').toLowerCase().endsWith('.apk'),
        );
        return {
            tagName,
            version: tagName.replace(/^v/i, ''),
            title: (data.name || `Rivo Agent ${tagName}`).trim(),
            htmlUrl: data.html_url || GITHUB_RELEASES_PAGE,
            apkUrl: apkAsset?.browser_download_url || null,
            summary: summarizeReleaseBody(data.body || ''),
        };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}
