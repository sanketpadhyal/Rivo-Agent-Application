import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AccessibilityInfo,
    Alert,
    Animated,
    AppState,
    BackHandler,
    DeviceEventEmitter,
    Dimensions,
    Easing,
    FlatList,
    Image,
    type ImageSourcePropType,
    Keyboard,
    LayoutAnimation,
    NativeModules,
    PanResponder,
    PermissionsAndroid,
    Platform,
    Pressable,
    ScrollView,
    Share,
    StyleSheet,
    Text,
    TextInput,
    Vibration,
    View,
    type StyleProp,
    type ViewStyle,
    useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { User } from '@react-native-firebase/auth';
import BottomSheet from '../components/bottom-sheet';
import { useReduceMotion } from '../navigation/page-transition';
import { syncRivoNotifications } from '../notifications/rivo-notifications';
import ChatModelDownload, { CHAT_MODELS } from '../setup-pages/chatmodelpage/chatmodel-download';
import ImageGenDownloadingView from '../setup-pages/imagegeneratorpage/image-gen-downloading-view';
import VisionModelDownloadingView from '../setup-pages/imagerecognisationpage/vision-model-downloading-view';
import type { LocalUserProfile } from '../setup-pages/user-profile';
import { rivoSpeech, speakWithSystemVoice, stopSystemVoice } from './veena';
import UniversalLoader from '../universal-loader';
import {
    buildDemoMediaItems,
    cacheMediaAttachments,
    formatBytes,
    getFileSizeBytes,
    getToolLabelForAttachments,
    loadRecentMedia,
    MediaLibrarySheet,
    persistMediaToAppCache,
    removeMediaByUris,
    saveRecentMedia,
    type MediaAttachment,
} from './media-library-sheet';
import {
    cancelLocalImageGeneration,
    estimateImageGenSeconds,
    extractImageSubject,
    formatEta,
    generateLocalImage,
    IMAGEGEN_DEFAULT_STEPS,
    isImageGenQuery,
} from './local-imagegen';
import SettingsPage, {
    ACCENT_OPTIONS,
    APP_SETTINGS_KEY,
    DEFAULT_APP_SETTINGS,
    type AppSettings,
} from './settings-page';
import VoiceCallOverlay, {
    ensureVoiceCallPermissions,
    hasSeenVoiceCallIntro,
    markVoiceCallIntroSeen,
    rivoVoiceCallNative,
    type VoiceCallPhase,
    type VoiceCaptionItem,
} from './voice-call-overlay';
import {
    STT_MODEL,
    abortActiveTranscription,
    cancelSttModelDownload,
    checkSttModelDownloaded,
    ensureWhisperReady,
    getSttDownloadState,
    releaseWhisperContext,
    rivoAudioVad,
    startSttModelDownload,
    transcribeUtteranceFile,
    type SttDownloadSnapshot,
} from './local-stt';
import {
    buildContributionWeeks,
    createEmptyTokenUsage,
    estimateTokens,
    formatExactTokens,
    formatShortDate,
    formatTokenCount,
    loadTokenUsage,
    recordTokenUsage,
    type TokenUsageKind,
    type TokenUsageRecord,
} from './token-usage';
import {
    compactChatHistory,
    generateChatTitle,
    generateLocalReply,
    generateVisionReply,
    getContextStats,
    getVisionModelBundle,
    isQuizProgressQuery,
    isQuizQuery,
    refineImagePromptWithChatModel,
    stopLocalGeneration,
    type GenerationPhase,
} from './local-llm';
import ModelsSheet, { type ModelSuiteType } from './models-sheet';

export interface ChatPageProps {
    user?: User | null;
    profile?: LocalUserProfile | null;
    isActive?: boolean;
    onSignOut?: () => void | Promise<void>;
}

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    thinking?: string;
    phase?: GenerationPhase;
    statusText?: string;
    streaming?: boolean;
    interrupted?: boolean;
    isQuiz?: boolean;
    thoughtMs?: number;
    elapsedMs?: number;
    tokensUsed?: number;
    finishedAt?: number;
    isCompactBanner?: boolean;
    feedback?: 'up' | 'down';
    attachments?: MediaAttachment[];
    toolUsed?: { name: string; kind: 'image' | 'pdf' | 'file' | 'imagegen' };
    generatedImage?: string;
    imageGen?: {
        subject: string;
        step: number;
        totalSteps: number;
        etaSec: number;
        progress: number;
        previewUri?: string;
        errorCode?: 'runtime_missing' | 'model_missing' | 'cancelled' | 'failed';
    };
}

const RIVO_LOGO = require('../assets/rivo.png');
const RIVO_THINKING_LOGO = require('../assets/rivo_thinking_split.gif');

function formatTime12h(timestamp: number): string {
    const d = new Date(timestamp);
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
}

function copyToClipboard(text: string): void {
    try {
        const rnClipboard = require('react-native').Clipboard as
            | { setString?: (val: string) => void }
            | undefined;
        if (rnClipboard?.setString) {
            rnClipboard.setString(text);
            return;
        }
        const nativeClip = NativeModules?.Clipboard as
            | { setString?: (val: string) => void }
            | undefined;
        if (nativeClip?.setString) {
            nativeClip.setString(text);
        }
    } catch {
    }
}

function triggerHaptic(kind: 'tap' | 'select' | 'send' | 'stop' | 'done' = 'tap') {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    try {
        const duration =
            kind === 'send'
                ? 22
                : kind === 'stop'
                    ? 16
                    : kind === 'done'
                        ? 14
                        : kind === 'select'
                            ? 12
                            : 9;
        Vibration.vibrate(duration);
    } catch {
    }
}

function ShimmerText({
    text,
    color,
    highlightColor,
}: {
    text: string;
    color: string;
    highlightColor: string;
}) {
    const [offset, setOffset] = useState(0);
    const maxWidth = Math.max(160, Dimensions.get('window').width - 48);
    const rawWidth = Math.max(120, Math.round(text.length * 8.6 + 18));
    const width = Math.min(maxWidth, rawWidth);

    useEffect(() => {
        let rafId = 0;
        const start = Date.now();
        const duration = 1750;
        const tick = () => {
            const elapsed = (Date.now() - start) % duration;
            setOffset(elapsed / duration);
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafId);
    }, []);

    const bandCenter = -0.35 + offset * 1.7;
    const x1 = `${Math.round((bandCenter - 0.35) * 100)}%`;
    const x2 = `${Math.round((bandCenter + 0.35) * 100)}%`;
    const gradId = 'rivo-shimmer-grad';

    return (
        <Svg width={width} height={24} viewBox={`0 0 ${width} 24`} accessible={false}>
            <Defs>
                <LinearGradient id={gradId} x1={x1} y1="0%" x2={x2} y2="0%">
                    <Stop offset="0%" stopColor={color} stopOpacity="0.52" />
                    <Stop offset="50%" stopColor={highlightColor} stopOpacity="1" />
                    <Stop offset="100%" stopColor={color} stopOpacity="0.52" />
                </LinearGradient>
            </Defs>
            <SvgText
                x={0}
                y={17}
                fontSize={15}
                fontWeight="500"
                fill={`url(#${gradId})`}
            >
                {text}
            </SvgText>
        </Svg>
    );
}

function decodeEntities(s: string): string {
    return s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ');
}

const INLINE_BOLD_WEIGHT: '600' | '700' = Platform.OS === 'ios' ? '600' : '700';
const ESCAPED_DOLLAR_TOKEN = '\uE000';

function restoreEscapedDollars(s: string): string {
    return s.replace(/\uE000/g, '$');
}

const BARE_SUP_CHARS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const BARE_SUB_MAP: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    'a': 'ₐ', 'e': 'ₑ', 'o': 'ₒ', 'x': 'ₓ', 'n': 'ₙ',
};

function formatBareInlineMath(text: string): string {
    if (!text || /^https?:\/\//i.test(text.trim())) return text;
    return text
        .replace(/(\d+|\)|[A-Za-z\]])\^\((-?[0-9+n]+)\)/g, (_m, base, grp) => {
            const sup = [...grp]
                .map((c) => (c === '+' ? '⁺' : c === '-' ? '⁻' : c === 'n' ? 'ⁿ' : BARE_SUP_CHARS[Number(c)] || c))
                .join('');
            return `${base}${sup}`;
        })
        .replace(/([A-Za-z0-9\]\)])\^([0-9]*[+\-\u2212]|[-\u2212][0-9]+|[0-9]{1,2})(?![A-Za-z0-9_])/g, (_m, base, grp) => {
            const sup = [...grp]
                .map((c) => (c === '+' ? '⁺' : c === '-' || c === '\u2212' ? '⁻' : BARE_SUP_CHARS[Number(c)] || c))
                .join('');
            return `${base}${sup}`;
        })
        .replace(/\bH2SO4\b/g, 'H₂SO₄')
        .replace(/\bH2O\b/g, 'H₂O')
        .replace(/\bCO2\b/g, 'CO₂')
        .replace(/\bH3O\+/g, 'H₃O⁺')
        .replace(
            /\b(HSO|SO|NO|NH|PO|HCO|H2PO|HPO)([2-4])([+\-])?(?![A-Za-z0-9])/g,
            (_m, head, num, charge) => {
                const headSub = head.replace('2', '₂');
                const numSub = BARE_SUB_MAP[num] || num;
                const chg = charge === '+' ? '⁺' : charge === '-' ? '⁻' : '';
                return `${headSub}${numSub}${chg}`;
            },
        )
        .replace(/(?<![A-Za-z0-9])H\+(?![A-Za-z0-9])/g, 'H⁺')
        .replace(/(?<![A-Za-z0-9\-])OH-(?![A-Za-z0-9\-])/g, 'OH⁻')
        .replace(/([A-Za-z\]\)])_([0-9]{1,2}|[aeoxn])(?![A-Za-z0-9_])/g, (_m, base, grp) => {
            const sub = [...grp].map((c) => BARE_SUB_MAP[c] || c).join('');
            return `${base}${sub}`;
        })
        .replace(/(\d)\s*[xX]\s*(10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, '$1 × $2');
}

function renderInlineMarkdown(
    line: string,
    textColor: string,
    isDark: boolean,
    keyPrefix: string,
) {
    let normalized = decodeEntities(line)
        .replace(/\[\/?p\]/gi, '')
        .replace(/\$\s*\\\$/g, ESCAPED_DOLLAR_TOKEN)
        .replace(/\\+\$/g, ESCAPED_DOLLAR_TOKEN)
        .replace(/\\-/g, '-')
        .replace(/\\_/g, '_')
        .replace(/\\\(([^)<]+?)<\/>/g, '$1')
        .replace(/<\/>/g, '');
    for (let pass = 0; pass < 2; pass += 1) {
        normalized = normalized.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname)\{([^{}]*)\}/g, '$1');
    }
    normalized = normalized
        .replace(/([0-9.])~([A-Za-z])/g, '$1 $2')
        .replace(/\\\[([^\\\n]{1,42})\\\)/g, (_m, inner) => prettifyLatex(inner))
        .replace(/\\\(([^\\\n]{1,42})\\\]/g, (_m, inner) => prettifyLatex(inner))
        .replace(/\\\[(\[[^\]\n]{1,36}\])(?!.*\\\])/g, '$1')
        .replace(/\\\[([^\\\n\]]{1,42})\](?!\\)(?!.*\\\])/g, (_m, inner) => `[${prettifyLatex(inner)}]`)
        .replace(/\\\(([^()\n]{1,36})\)(?!.*\\\))/g, (_m, inner) => prettifyLatex(inner))
        .replace(/\\\((?!.*\\\))/g, '')
        .replace(/([A-Za-z0-9\]\)])(\^\{[0-9+\-°o\s]{1,8}\}|_\{[0-9a-zA-Z]{1,6}\})(?![^$]*\$)/g, (_m, base, script) => `${base}${prettifyLatex(script)}`)
        .replace(/\\?\bfrac\{1\}\{2\}/g, '½')
        .replace(/\\?\bfrac\{1\}\{3\}/g, '⅓')
        .replace(/\\?\bfrac\{1\}\{4\}/g, '¼')
        .replace(/\\?\bfrac\{3\}\{4\}/g, '¾')
        .replace(/\\?\bfrac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    if ((normalized.match(/\*\*/g) || []).length % 2 === 1 && normalized.trimEnd().endsWith('**')) {
        normalized = normalized.replace(/\*\*\s*$/, '');
    }
    const tokens = normalized.split(/(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|<kbd>[^<\n]+<\/kbd>|\[[^\]]+\]\([^)]+\)|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$[^$\n]+\$|\*\S[^*\n]*\S\*|\*\S\*)/gi);
    return tokens.map((tok, i) => {
        if (tok.startsWith('***') && tok.endsWith('***') && tok.length > 6) {
            const inner = restoreEscapedDollars(tok.slice(3, -3));
            return (
                <Text
                    key={`${keyPrefix}-bi-${i}`}
                    style={{ fontWeight: INLINE_BOLD_WEIGHT, fontStyle: 'italic', color: textColor }}
                >
                    {inner}
                </Text>
            );
        }
        if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
            const inner = tok.slice(2, -2);
            return (
                <Text key={`${keyPrefix}-b-${i}`} style={{ fontWeight: INLINE_BOLD_WEIGHT, color: textColor }}>
                    {/\$.*\$|\\\(|\\\[|\*[^*]+\*|`[^`]+`|\uE000|[_^]/.test(inner)
                        ? renderInlineMarkdown(inner, textColor, isDark, `${keyPrefix}-bi-${i}`)
                        : formatBareInlineMath(restoreEscapedDollars(inner))}
                </Text>
            );
        }
        if (tok.startsWith('~~') && tok.endsWith('~~') && tok.length > 4) {
            return (
                <Text
                    key={`${keyPrefix}-s-${i}`}
                    style={{ textDecorationLine: 'line-through', opacity: 0.72, color: textColor }}
                >
                    {restoreEscapedDollars(tok.slice(2, -2))}
                </Text>
            );
        }
        if (tok.toLowerCase().startsWith('<kbd>') && tok.toLowerCase().endsWith('</kbd>')) {
            return (
                <Text
                    key={`${keyPrefix}-k-${i}`}
                    style={[
                        styles.kbdChip,
                        {
                            backgroundColor: isDark
                                ? 'rgba(255, 255, 255, 0.12)'
                                : 'rgba(60, 60, 67, 0.08)',
                            color: textColor,
                        },
                    ]}
                >
                    {` ${restoreEscapedDollars(tok.slice(5, -6).trim())} `}
                </Text>
            );
        }
        if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
            return (
                <Text
                    key={`${keyPrefix}-c-${i}`}
                    style={[
                        styles.inlineCode,
                        {
                            backgroundColor: isDark
                                ? 'rgba(255, 255, 255, 0.11)'
                                : 'rgba(60, 60, 67, 0.08)',
                            color: textColor,
                        },
                    ]}
                >
                    {` ${restoreEscapedDollars(tok.slice(1, -1))} `}
                </Text>
            );
        }
        if (
            ((tok.startsWith('\\(') && tok.endsWith('\\)')) ||
                (tok.startsWith('\\[') && tok.endsWith('\\]'))) &&
            tok.length > 4
        ) {
            return (
                <Text
                    key={`${keyPrefix}-im-${i}`}
                    style={{ fontStyle: 'italic', color: textColor }}
                >
                    {prettifyLatex(restoreEscapedDollars(tok.slice(2, -2)))}
                </Text>
            );
        }
        if (tok.startsWith('$') && tok.endsWith('$') && tok.length > 2) {
            const innerMath = restoreEscapedDollars(tok.slice(1, -1));
            if (/[=+\-^_\\/*<>]|^[A-Za-z][A-Za-z0-9]{0,3}$/.test(innerMath.trim())) {
                return (
                    <Text
                        key={`${keyPrefix}-dm-${i}`}
                        style={{ fontStyle: 'italic', color: textColor }}
                    >
                        {prettifyLatex(innerMath)}
                    </Text>
                );
            }
            return restoreEscapedDollars(tok);
        }
        const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (linkMatch) {
            return (
                <Text
                    key={`${keyPrefix}-l-${i}`}
                    style={{
                        color: isDark ? '#0A84FF' : '#007AFF',
                        textDecorationLine: 'underline',
                    }}
                >
                    {restoreEscapedDollars(linkMatch[1])}
                </Text>
            );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
            return (
                <Text key={`${keyPrefix}-i-${i}`} style={{ fontStyle: 'italic', color: textColor }}>
                    {formatBareInlineMath(restoreEscapedDollars(tok.slice(1, -1)))}
                </Text>
            );
        }
        return formatBareInlineMath(restoreEscapedDollars(tok));
    });
}

type QuizOption = {
    label: string;
    text: string;
};

type FormattedBlock =
    | { type: 'text'; content: string }
    | { type: 'code'; content: string; lang: string }
    | { type: 'math'; content: string }
    | { type: 'table'; headers: string[]; rows: string[][] }
    | {
        type: 'quiz';
        question: string;
        options: QuizOption[];
        answer?: string;
        explanation?: string;
        index: number;
    }
    | { type: 'quiz_building'; index: number };

function cleanQuizOuterBold(text: string): string {
    const trimmed = text.trim();
    const boldCount = (trimmed.match(/\*\*/g) || []).length;
    if (boldCount % 2 === 1 && trimmed.endsWith('**')) {
        return trimmed.slice(0, -2).trim();
    }
    if (boldCount % 2 === 1 && trimmed.startsWith('**')) {
        return trimmed.slice(2).trim();
    }
    return trimmed;
}

function parseQuizLines(rawLines: string[], quizIndex: number): Extract<FormattedBlock, { type: 'quiz' }> | null {
    let question = '';
    const options: QuizOption[] = [];
    const seenLabels = new Set<string>();
    let answer: string | undefined;
    let explanation = '';

    for (const raw of rawLines) {
        const line = raw.trim();
        if (!line) continue;
        const qMatch = line.match(/^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s*)(.+)$/i);
        if (qMatch && !question && options.length === 0) {
            question = cleanQuizOuterBold(qMatch[1]);
            continue;
        }
        const ansMatch = line.match(/^(?:\*{0,2}(?:Correct(?:\s+Answer)?|Answer)\s*[:\-]\*{0,2}\s*)\*{0,2}\(?([A-D])\)?(?:\*{0,2}[\).:\-]|$|\s)/i);
        if (ansMatch) {
            if (answer || options.length !== 4) return null;
            answer = ansMatch[1].toUpperCase();
            continue;
        }
        const expMatch = line.match(/^(?:\*{0,2}Explanation\s*[:\-]\*{0,2}\s*)(.+)$/i);
        if (expMatch) {
            if (!answer || explanation) return null;
            explanation = cleanQuizOuterBold(expMatch[1]);
            continue;
        }
        const optMatch = line.match(/^(?:[-*•]\s*)?\*{0,2}\(?([A-D])\)?[\).:\-]\*{0,2}\s+(.+)$/i);
        if (optMatch && !answer && options.length < 4) {
            const label = optMatch[1].toUpperCase();
            const optText = cleanQuizOuterBold(optMatch[2]);
            if (
                !seenLabels.has(label) &&
                optText.length > 0 &&
                !/^(?:correct|incorrect)\b/i.test(optText)
            ) {
                seenLabels.add(label);
                options.push({
                    label,
                    text: optText,
                });
            }
            continue;
        }
        if (!question && options.length === 0) {
            question = cleanQuizOuterBold(line.replace(/^\d+[.)]\s*/, ''));
        } else if (explanation && !/^A\)|^B\)|^C\)|^D\)/i.test(line)) {
            explanation = `${explanation} ${line}`.trim();
        }
    }

    const uniqueOptions = new Set(options.map((option) => option.text.toLowerCase().replace(/\s+/g, ' ')));
    const hasLeakedQuizText = /:::|\bnext question\s*:|\bbrief (?:one|1)[ -]sentence reason\b/i.test(explanation);
    if (!question || options.length !== 4 || uniqueOptions.size !== 4 ||
        !answer || !seenLabels.has(answer) || !explanation || hasLeakedQuizText) {
        return null;
    }

    return {
        type: 'quiz',
        question,
        options,
        answer,
        explanation: explanation || undefined,
        index: quizIndex,
    };
}

function parseTableCells(line: string): string[] {
    const cells = line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    while (cells.length > 1 && cells[cells.length - 1] === '') {
        cells.pop();
    }
    return cells;
}

function isTableSeparatorLine(line: string): boolean {
    const cells = parseTableCells(line);
    return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function isTableLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) return false;
    const pipeCount = (trimmed.match(/\|/g) || []).length;
    return pipeCount >= 2;
}

function splitStreamingBlocks(
    text: string,
    isStreaming = false,
    isQuizTurn = false,
): FormattedBlock[] {
    const blocks: FormattedBlock[] = [];
    const lines = text.split('\n');
    let inCode = false;
    let codeLang = '';
    let inMath = false;
    let mathOpenedByBracket = false;
    let mathBlankSeen = false;
    let inQuiz = false;
    let quizCount = 0;
    let buffer: string[] = [];

    const flushText = () => {
        if (buffer.length > 0) {
            const joined = buffer.join('\n');
            if (!joined.trim()) {
                buffer = [];
                return;
            }
            if (isStreaming && isQuizTurn) {
                const rawLead = joined.trim();
                if (
                    rawLead.length < 180 &&
                    (/:::|^Q\d*[:.)]|^Question\b|\bquiz\b|\bMCQ/i.test(rawLead) || quizCount === 0)
                ) {
                    buffer = [];
                    return;
                }
            }
            blocks.push({ type: 'text', content: joined });
            buffer = [];
        }
    };

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const trimmedLine = line.trim();
        if (!inCode && !inMath && /^:::quiz\s*$/i.test(trimmedLine)) {
            if (inQuiz) {
                const question = parseQuizLines(buffer, quizCount + 1);
                if (question) {
                    blocks.push(question);
                    quizCount += 1;
                }
                buffer = [];
            } else {
                flushText();
            }
            inQuiz = true;
            i += 1;
            continue;
        }
        if (inQuiz && /^:::\s*$/.test(trimmedLine)) {
            const parsedQuiz = parseQuizLines(buffer, quizCount + 1);
            if (parsedQuiz) {
                quizCount += 1;
                blocks.push(parsedQuiz);
            } else if (!isStreaming && buffer.length > 0) {
                blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
            }
            buffer = [];
            inQuiz = false;
            i += 1;
            continue;
        }
        if (inQuiz) {
            buffer.push(line);
            i += 1;
            continue;
        }
        if (!inCode && !inMath && /^:::\s*$/.test(trimmedLine)) {
            i += 1;
            continue;
        }
        if (
            !inCode &&
            !inMath &&
            /^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s+)\S/i.test(trimmedLine)
        ) {
            const lookahead = lines.slice(i + 1, i + 10);
            const optCount = lookahead.filter((l) =>
                /^\s*(?:[-*]\s*)?\*{0,2}\(?[A-D]\)?[\).:\-]\*{0,2}\s+/.test(l),
            ).length;
            if (optCount >= 2) {
                flushText();
                const quizChunk: string[] = [line];
                i += 1;
                while (i < lines.length) {
                    const nextTrim = lines[i].trim();
                    if (/^:::/.test(nextTrim)) {
                        if (/^:::\s*$/.test(nextTrim)) i += 1;
                        break;
                    }
                    if (
                        quizChunk.length >= 3 &&
                        /^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s+)\S/i.test(nextTrim)
                    ) {
                        break;
                    }
                    quizChunk.push(lines[i]);
                    i += 1;
                }
                const parsedQuiz = parseQuizLines(quizChunk, quizCount + 1);
                const readyToShow =
                    parsedQuiz &&
                    (!isStreaming || i < lines.length || parsedQuiz.options.length >= 4 || Boolean(parsedQuiz.answer));
                if (readyToShow && parsedQuiz) {
                    quizCount += 1;
                    blocks.push(parsedQuiz);
                    continue;
                }
                if (isStreaming) {
                    blocks.push({ type: 'quiz_building', index: quizCount + 1 });
                    continue;
                }
                if (parsedQuiz) {
                    quizCount += 1;
                    blocks.push(parsedQuiz);
                    continue;
                }
                if (isQuizTurn) {
                    blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
                } else {
                    buffer.push(...quizChunk);
                }
                continue;
            } else if (isStreaming && isQuizTurn) {
                flushText();
                blocks.push({ type: 'quiz_building', index: quizCount + 1 });
                break;
            }
        }
        const fenceMatch = line.match(/^\s*(?:```|~~~)([a-zA-Z0-9_+-]*)\s*$/);
        if (fenceMatch && !inMath) {
            if (!inCode) {
                flushText();
                inCode = true;
                codeLang = fenceMatch[1] || 'code';
            } else {
                const nonEmpty = buffer.filter((l) => l.trim().length > 0);
                const minIndent = nonEmpty.reduce(
                    (min, l) => Math.min(min, l.match(/^\s*/)?.[0].length ?? 0),
                    nonEmpty.length > 0 ? Infinity : 0,
                );
                const dedented = minIndent > 0 && Number.isFinite(minIndent)
                    ? buffer.map((l) => l.slice(minIndent))
                    : buffer;
                blocks.push({ type: 'code', content: dedented.join('\n'), lang: codeLang });
                buffer = [];
                inCode = false;
                codeLang = '';
            }
            i += 1;
            continue;
        }

        if (!inCode && !inMath) {
            const singleBracketMath = line.match(/^\s*\\\[(.+?)\\\]([,.;:)]?)\s*(.*)$/);
            if (singleBracketMath) {
                flushText();
                blocks.push({ type: 'math', content: singleBracketMath[1].trim() });
                const trailing = `${singleBracketMath[2] ?? ''}${singleBracketMath[3] ? ` ${singleBracketMath[3].trim()}` : ''}`.trim();
                if (trailing) {
                    buffer.push(trailing);
                }
                i += 1;
                continue;
            }
            if (!line.includes('\\]')) {
                const openBracketWithContent = line.match(/^\s*\\\[(.*)$/);
                if (openBracketWithContent) {
                    flushText();
                    inMath = true;
                    mathOpenedByBracket = true;
                    mathBlankSeen = false;
                    if (openBracketWithContent[1].trim()) {
                        buffer.push(openBracketWithContent[1]);
                    }
                    i += 1;
                    continue;
                }
            }
        }
        if (inMath) {
            const closeBracketWithContent = line.match(/^(.*)\\\]\s*(?:\[\/?p\])?\s*(.*)$/);
            if (closeBracketWithContent) {
                if (closeBracketWithContent[1].trim()) {
                    buffer.push(closeBracketWithContent[1]);
                }
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                if (closeBracketWithContent[2]?.trim()) {
                    buffer.push(closeBracketWithContent[2].trim());
                }
                i += 1;
                continue;
            }
            if (/^\[\/?p\]\s*$/i.test(trimmedLine)) {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                i += 1;
                continue;
            }
            if (trimmedLine === '') {
                mathBlankSeen = true;
            } else if (
                mathOpenedByBracket &&
                (/^(?:#{1,6}\s|:::\s*quiz\b|```|~~~|[-*•]\s+\S|\d+\.\s+\S|\*\*(?:Step\s+\d+|Final Answer|In summary|Note|Tip|Warning)\b)/i.test(trimmedLine) ||
                    (mathBlankSeen &&
                        /^[A-Z][a-z]{2,}\b(?:\s+[a-z]{2,}){1,}/.test(trimmedLine) &&
                        !/\\(?:frac|text|sqrt|log|ln|sum|prod|int)\b/.test(trimmedLine)))
            ) {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                continue;
            }
        }
        if (!inCode && line.trim() === '$$') {
            if (!inMath) {
                flushText();
                inMath = true;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
            } else {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
            }
            i += 1;
            continue;
        }

        if (!inCode && !inMath && isTableLine(line)) {
            const tableLines: string[] = [];
            while (i < lines.length) {
                if (isTableLine(lines[i])) {
                    tableLines.push(lines[i]);
                    i += 1;
                    continue;
                }
                if (
                    lines[i].trim() === '' &&
                    i + 1 < lines.length &&
                    isTableLine(lines[i + 1])
                ) {
                    i += 1;
                    continue;
                }
                break;
            }
            if (tableLines.length >= 2) {
                flushText();
                const headers = parseTableCells(tableLines[0]);
                const bodyStart = isTableSeparatorLine(tableLines[1]) ? 2 : 1;
                const rows = tableLines
                    .slice(bodyStart)
                    .filter((l) => !isTableSeparatorLine(l))
                    .map((l) => parseTableCells(l));
                blocks.push({ type: 'table', headers, rows });
                continue;
            }
            buffer.push(...tableLines);
            continue;
        }

        buffer.push(line);
        i += 1;
    }

    if (buffer.length > 0 || inCode || inMath || inQuiz) {
        if (inCode) {
            blocks.push({ type: 'code', content: buffer.join('\n'), lang: codeLang });
        } else if (inMath) {
            blocks.push({ type: 'math', content: buffer.join('\n').trim() });
        } else if (inQuiz) {
            if (isStreaming) {
                blocks.push({ type: 'quiz_building', index: quizCount + 1 });
            } else {
                const question = parseQuizLines(buffer, quizCount + 1);
                if (question) {
                    blocks.push(question);
                } else {
                    blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
                }
            }
        } else if (isStreaming && isQuizTurn) {
            blocks.push({ type: 'quiz_building', index: quizCount + 1 });
        } else {
            blocks.push({ type: 'text', content: buffer.join('\n') });
        }
    }

    return blocks;
}

const CODE_TOKEN_RE = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|struct|interface|type|export|import|from|default|async|await|try|catch|finally|throw|new|def|elif|True|False|None|null|undefined|true|false|int|float|double|char|bool|void|public|private|static|include|using|namespace|cout|cin|std|endl|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ORDER|BY|GROUP|LIMIT)\b|\b\d+(?:\.\d+)?\b)/g;

function renderHighlightedCode(code: string, isDark: boolean) {
    const parts = code.split(CODE_TOKEN_RE);
    return parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith('//') || part.startsWith('/*') || part.startsWith('#')) {
            return (
                <Text key={i} style={{ color: isDark ? '#6B7280' : '#64748B', fontStyle: 'italic' }}>
                    {part}
                </Text>
            );
        }
        if (part.startsWith('"') || part.startsWith("'") || part.startsWith('`')) {
            return (
                <Text key={i} style={{ color: isDark ? '#86EFAC' : '#059669' }}>
                    {part}
                </Text>
            );
        }
        if (/^\d+(?:\.\d+)?$/.test(part)) {
            return (
                <Text key={i} style={{ color: isDark ? '#FDBA74' : '#D97706' }}>
                    {part}
                </Text>
            );
        }
        if (/^(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|struct|interface|type|export|import|from|default|async|await|try|catch|finally|throw|new|def|elif|True|False|None|null|undefined|true|false|int|float|double|char|bool|void|public|private|static|include|using|namespace|cout|cin|std|endl|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ORDER|BY|GROUP|LIMIT)$/.test(part)) {
            return (
                <Text key={i} style={{ color: isDark ? '#93C5FD' : '#2563EB', fontWeight: '500' }}>
                    {part}
                </Text>
            );
        }
        return part;
    });
}

const CodeBlockView = React.memo(function CodeBlockView({
    code,
    lang,
    isDark,
}: {
    code: string;
    lang: string;
    isDark: boolean;
}) {
    const [copied, setCopied] = useState(false);
    const headerBg = isDark ? '#1C1C1E' : '#F2F2F7';
    const bodyBg = isDark ? '#141416' : '#FFFFFF';
    const borderColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(60, 60, 67, 0.14)';
    const iconColor = isDark ? '#AEAEB2' : '#636366';

    const handleCopy = () => {
        triggerHaptic('tap');
        setCopied(true);
        copyToClipboard(code);
        setTimeout(() => setCopied(false), 1600);
    };

    const handleShare = () => {
        triggerHaptic('tap');
        Share.share({ message: code }).catch(() => { });
    };

    return (
        <View style={[styles.codeBlockWrap, { backgroundColor: bodyBg, borderColor }]}>
            <View
                style={[
                    styles.codeBlockHeader,
                    { backgroundColor: headerBg, borderBottomColor: borderColor },
                ]}
            >
                <Text style={[styles.codeBlockLang, { color: isDark ? '#D1D5DB' : '#374151' }]}>
                    {lang || 'code'}
                </Text>
                <View style={styles.codeHeaderActions}>
                    <Pressable
                        onPress={handleCopy}
                        hitSlop={8}
                        accessibilityLabel="Copy code"
                        style={styles.codeActionBtn}
                    >
                        <Svg width={13} height={13} viewBox="0 0 24 24" accessible={false}>
                            {copied ? (
                                <Path
                                    d="M5 13l4 4L19 7"
                                    fill="none"
                                    stroke="#10B981"
                                    strokeWidth={2.2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            ) : (
                                <>
                                    <Rect
                                        x={9}
                                        y={9}
                                        width={13}
                                        height={13}
                                        rx={2}
                                        fill="none"
                                        stroke={iconColor}
                                        strokeWidth={1.8}
                                    />
                                    <Path
                                        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                                        fill="none"
                                        stroke={iconColor}
                                        strokeWidth={1.8}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </>
                            )}
                        </Svg>
                        <Text
                            style={[
                                styles.codeBlockCopy,
                                { color: copied ? '#10B981' : iconColor },
                            ]}
                        >
                            {copied ? 'Copied' : 'Copy'}
                        </Text>
                    </Pressable>
                    <Pressable
                        onPress={handleShare}
                        hitSlop={8}
                        accessibilityLabel="Share code"
                        style={styles.codeActionBtn}
                    >
                        <Svg width={13} height={13} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"
                                fill="none"
                                stroke={iconColor}
                                strokeWidth={1.8}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <Text style={[styles.codeBlockCopy, { color: iconColor }]}>
                            Share
                        </Text>
                    </Pressable>
                </View>
            </View>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.codeBlockScrollContent}
            >
                <Text
                    selectable
                    style={[
                        styles.codeBlockText,
                        { color: isDark ? '#E5E7EB' : '#111827' },
                    ]}
                >
                    {renderHighlightedCode(code, isDark)}
                </Text>
            </ScrollView>
        </View>
    );
});

const SUPERSCRIPT_MAP: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '\u2212': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    'n': 'ⁿ', 'i': 'ⁱ', '°': '°', 'o': '°',
};
const SUBSCRIPT_MAP: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '\u2212': '₋', '=': '₌', '(': '₍', ')': '₎',
    'a': 'ₐ', 'e': 'ₑ', 'o': 'ₒ', 'x': 'ₓ', 'n': 'ₙ',
};

function convertScriptGroup(raw: string, map: Record<string, string>, fallbackPrefix: '^' | '_'): string {
    const compact = raw.replace(/\s+/g, '');
    if (!compact) return '';
    if (fallbackPrefix === '^' && (compact === 'circ' || compact === '°' || compact === 'o')) {
        return '°';
    }
    if (compact.length <= 4 && [...compact].every((ch) => Boolean(map[ch]))) {
        return [...compact].map((ch) => map[ch]).join('');
    }
    return compact.length === 1 ? `${fallbackPrefix}${compact}` : `${fallbackPrefix}${compact}`;
}

function prettifyLatex(input: string): string {
    let out = input
        .replace(/\[\/?p\]/gi, '')
        .replace(/\\\\\s*/g, '\n')
        .replace(/\\_/g, '_')
        .replace(/\\-/g, '-')
        .replace(/\\left|\\right/g, '');
    for (let pass = 0; pass < 3; pass += 1) {
        out = out.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname|ce|pu)\{([^{}]*)\}/g, '$1');
    }
    out = out
        .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
        .replace(/\\circ\b|\\degree\b/g, '°')
        .replace(/\\times/g, '×')
        .replace(/\\cdot/g, '·')
        .replace(/\\bullet/g, '•')
        .replace(/\\div/g, '÷')
        .replace(/\\pm/g, '±')
        .replace(/\\mp/g, '∓')
        .replace(/\\leq|\\le\b/g, '≤')
        .replace(/\\geq|\\ge\b/g, '≥')
        .replace(/\\neq|\\ne\b/g, '≠')
        .replace(/\\approx/g, '≈')
        .replace(/\\sim\b/g, '∼')
        .replace(/\\equiv/g, '≡')
        .replace(/\\propto/g, '∝')
        .replace(/\\infty/g, '∞')
        .replace(/\\sum/g, '∑')
        .replace(/\\prod/g, '∏')
        .replace(/\\int/g, '∫')
        .replace(/\\partial/g, '∂')
        .replace(/\\nabla/g, '∇')
        .replace(/\\forall/g, '∀')
        .replace(/\\exists/g, '∃')
        .replace(/\\therefore/g, '∴')
        .replace(/\\because/g, '∵')
        .replace(/\\notin/g, '∉')
        .replace(/\\in\b/g, '∈')
        .replace(/\\subseteq/g, '⊆')
        .replace(/\\subset/g, '⊂')
        .replace(/\\cup/g, '∪')
        .replace(/\\cap/g, '∩')
        .replace(/\\emptyset/g, '∅')
        .replace(/\\dots|\\cdots|\\ldots/g, '…')
        .replace(/\\rightleftharpoons/g, '⇌')
        .replace(/\\leftrightarrow/g, '↔')
        .replace(/\\leftarrow/g, '←')
        .replace(/\\Rightarrow/g, '⇒')
        .replace(/\\Leftrightarrow/g, '⇔')
        .replace(/\\rightarrow|\\to\b/g, '→')
        .replace(/\\arrow|\barrow\b/gi, '→')
        .replace(/\\pi\b/g, 'π')
        .replace(/\\alpha\b/g, 'α')
        .replace(/\\beta\b/g, 'β')
        .replace(/\\gamma\b/g, 'γ')
        .replace(/\\theta\b/g, 'θ')
        .replace(/\\lambda\b/g, 'λ')
        .replace(/\\mu\b/g, 'μ')
        .replace(/\\sigma\b/g, 'σ')
        .replace(/\\omega\b/g, 'ω')
        .replace(/\\phi\b/g, 'φ')
        .replace(/\\Delta\b/g, 'Δ')
        .replace(/\\Sigma\b/g, 'Σ')
        .replace(/\\Omega\b/g, 'Ω')
        .replace(/\\tau\b|\btau\b/g, 'τ')
        .replace(/\\log\b/g, 'log')
        .replace(/\\ln\b/g, 'ln')
        .replace(/\\exp\b/g, 'exp')
        .replace(/\\sin\b/g, 'sin')
        .replace(/\\cos\b/g, 'cos')
        .replace(/\\tan\b/g, 'tan')
        .replace(/\^\{([^{}]*)\}/g, (_m, grp) => convertScriptGroup(grp, SUPERSCRIPT_MAP, '^'))
        .replace(/_\{([^{}]*)\}/g, (_m, grp) => convertScriptGroup(grp, SUBSCRIPT_MAP, '_'))
        .replace(/\^([0-9+\-\u2212ni°])/g, (_m, c) => SUPERSCRIPT_MAP[c] || `^${c}`)
        .replace(/_([0-9+\-\u2212aeoxn])/g, (_m, c) => SUBSCRIPT_MAP[c] || `_${c}`)
        .replace(/\\?\bfrac\{1\}\{2\}/g, '½')
        .replace(/\\?\bfrac\{1\}\{3\}/g, '⅓')
        .replace(/\\?\bfrac\{1\}\{4\}/g, '¼')
        .replace(/\\?\bfrac\{3\}\{4\}/g, '¾')
        .replace(/\\?\bfrac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
        .replace(/(^|[^_^\\])\{([A-Za-z0-9]{1,8})\}/g, '$1$2')
        .replace(/~/g, ' ')
        .replace(/\\(?:quad|qquad|,|;|:|!)/g, ' ')
        .replace(/\\/g, '');

    return out
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter((line, idx, arr) => line.length > 0 || (idx > 0 && idx < arr.length - 1))
        .join('\n')
        .trim();
}

function parseBalancedGroup(str: string, startIdx: number): { value: string; nextIdx: number } | null {
    if (str[startIdx] !== '{') return null;
    let depth = 0;
    for (let i = startIdx; i < str.length; i += 1) {
        if (str[i] === '{') depth += 1;
        else if (str[i] === '}') {
            depth -= 1;
            if (depth === 0) {
                return { value: str.slice(startIdx + 1, i), nextIdx: i + 1 };
            }
        }
    }
    return null;
}

function renderMathLine(rawLine: string, textColor: string, isDark: boolean, keyPrefix: string) {
    let cleaned = rawLine.replace(/\[\/?p\]/gi, '').trim();
    for (let pass = 0; pass < 3; pass += 1) {
        cleaned = cleaned.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname)\{([^{}]*)\}/g, '$1');
    }
    const fracIdx = cleaned.indexOf('\\frac{');
    if (fracIdx !== -1) {
        const numGroup = parseBalancedGroup(cleaned, fracIdx + 5);
        const denGroup = numGroup ? parseBalancedGroup(cleaned, numGroup.nextIdx) : null;
        if (numGroup && denGroup) {
            const prefix = prettifyLatex(cleaned.slice(0, fracIdx));
            const num = prettifyLatex(numGroup.value);
            const den = prettifyLatex(denGroup.value);
            const suffix = prettifyLatex(cleaned.slice(denGroup.nextIdx));
            return (
                <View key={keyPrefix} style={styles.mathFracRow}>
                    {prefix ? (
                        <Text selectable style={[styles.mathBlockText, { color: textColor }]}>
                            {`${prefix} `}
                        </Text>
                    ) : null}
                    <View style={styles.mathFracCol}>
                        <Text selectable style={[styles.mathFracPart, { color: textColor }]}>
                            {num}
                        </Text>
                        <View
                            style={[
                                styles.mathFracBar,
                                {
                                    backgroundColor: isDark
                                        ? 'rgba(255, 255, 255, 0.5)'
                                        : 'rgba(60, 60, 67, 0.45)',
                                },
                            ]}
                        />
                        <Text selectable style={[styles.mathFracPart, { color: textColor }]}>
                            {den}
                        </Text>
                    </View>
                    {suffix ? (
                        <Text selectable style={[styles.mathBlockText, { color: textColor }]}>
                            {` ${suffix}`}
                        </Text>
                    ) : null}
                </View>
            );
        }
    }
    return (
        <Text key={keyPrefix} selectable style={[styles.mathBlockText, { color: textColor }]}>
            {prettifyLatex(cleaned)}
        </Text>
    );
}

function renderMathExpression(raw: string, textColor: string, isDark: boolean) {
    const lines = raw
        .replace(/\[\/?p\]/gi, '')
        .split(/\\\\\s*|\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
    if (lines.length <= 1) {
        return renderMathLine(lines[0] ?? raw, textColor, isDark, 'ml-0');
    }
    return (
        <View style={styles.mathMultiLineWrap}>
            {lines.map((line, lIdx) => renderMathLine(line, textColor, isDark, `ml-${lIdx}`))}
        </View>
    );
}

const QUIZ_STATE_KEY = '@rivo_quiz_state_v1';

type CachedQuizState = {
    answers: Record<number, string>;
    activeIdx: number;
    showResults: boolean;
};

let quizStateCache: Record<string, CachedQuizState> | null = null;

async function getAllQuizStates(): Promise<Record<string, CachedQuizState>> {
    if (quizStateCache) return quizStateCache;
    try {
        const raw = await AsyncStorage.getItem(QUIZ_STATE_KEY);
        quizStateCache = raw ? (JSON.parse(raw) as Record<string, CachedQuizState>) : {};
    } catch {
        quizStateCache = {};
    }
    return quizStateCache;
}

async function saveQuizState(quizKey: string, state: CachedQuizState | null): Promise<void> {
    const all = await getAllQuizStates();
    if (state) {
        all[quizKey] = state;
    } else {
        delete all[quizKey];
    }
    quizStateCache = all;
    try {
        await AsyncStorage.setItem(QUIZ_STATE_KEY, JSON.stringify(all));
    } catch {
    }
}

function getQuizStateKey(messageId: string | undefined, question: string): string {
    return `${messageId ? `${messageId}:` : ''}${question.slice(0, 64).toLowerCase()}`;
}

async function getQuizProgressReply(messages: ChatMessage[]): Promise<string> {
    const states = await getAllQuizStates();
    for (const message of [...messages].reverse()) {
        if (message.role !== 'assistant' || message.streaming) continue;
        const questions = splitStreamingBlocks(message.text, false, Boolean(message.isQuiz))
            .filter((block) => block.type === 'quiz');
        if (questions.length === 0) continue;

        const answers = states[getQuizStateKey(message.id, questions[0].question)]?.answers ?? {};
        const answered = questions.filter((_, index) => Boolean(answers[index])).length;
        const correct = questions.filter((question, index) => question.answer && answers[index] === question.answer).length;
        if (answered === questions.length) {
            return `You finished the quiz with **${correct}/${questions.length} correct (${Math.round(correct / questions.length * 100)}%)**.`;
        }
        return `You’ve answered **${answered} of ${questions.length}** questions, with **${correct} correct** so far.`;
    }
    return 'There’s no quiz to track in this chat yet.';
}

const QuizBuildingCard = React.memo(function QuizBuildingCard({
    questionNumber,
    isDark,
}: {
    questionNumber: number;
    isDark: boolean;
}) {
    const pulse = useRef(new Animated.Value(0.45)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, {
                    toValue: 0.95,
                    duration: 700,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(pulse, {
                    toValue: 0.45,
                    duration: 700,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [pulse]);

    const cardBg = isDark ? '#1C1C1E' : '#FFFFFF';
    const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
    const groupedSurface = isDark ? '#2C2C2E' : '#F2F2F7';
    const muted = isDark ? '#8E8E93' : '#6E6E73';
    const barColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)';
    const hairlineColor = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.08)';

    return (
        <View style={[styles.quizCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={styles.quizTopRow}>
                <Text style={[styles.quizStepText, { color: muted }]}>
                    {`Creating Question ${questionNumber}…`}
                </Text>
            </View>
            <View style={[styles.quizThinTrack, { backgroundColor: barColor }]}>
                <Animated.View
                    style={[
                        styles.quizThinFill,
                        {
                            backgroundColor: isDark ? '#0A84FF' : '#007AFF',
                            width: '32%',
                            opacity: pulse,
                        },
                    ]}
                />
            </View>
            <Animated.View style={{ gap: 10, opacity: pulse }}>
                <View style={{ height: 18, width: '82%', borderRadius: 6, backgroundColor: barColor }} />
                <View style={[styles.quizGroupedList, { backgroundColor: groupedSurface }]}>
                    {[0, 1, 2, 3].map((idx) => (
                        <View key={idx}>
                            <View style={styles.quizGroupedRow}>
                                <View
                                    style={{
                                        height: 14,
                                        width: idx % 2 === 0 ? '62%' : '48%',
                                        borderRadius: 6,
                                        backgroundColor: barColor,
                                    }}
                                />
                                <Text style={[styles.quizGroupedIndicator, { color: muted }]}>
                                    {String.fromCharCode(65 + idx)}
                                </Text>
                            </View>
                            {idx < 3 ? (
                                <View style={[styles.quizHairline, { backgroundColor: hairlineColor }]} />
                            ) : null}
                        </View>
                    ))}
                </View>
            </Animated.View>
        </View>
    );
});

const QUIZ_CONFETTI = [
    { x: -28, y: -15, color: '#30D158' },
    { x: -17, y: -25, color: '#FFD60A' },
    { x: -5, y: -29, color: '#64D2FF' },
    { x: 15, y: -25, color: '#BF5AF2' },
    { x: 19, y: -13, color: '#30D158' },
    { x: -26, y: 11, color: '#FF9F0A' },
    { x: -9, y: 21, color: '#BF5AF2' },
    { x: 19, y: 17, color: '#64D2FF' },
];

const QuizDeckView = React.memo(function QuizDeckView({
    items,
    isDark,
    msgId,
    isBuilding,
}: {
    items: Array<Extract<FormattedBlock, { type: 'quiz' }>>;
    isDark: boolean;
    msgId?: string;
    isBuilding?: boolean;
}) {
    const quizKey = getQuizStateKey(msgId, items[0]?.question ?? '');
    const initialCached = quizStateCache?.[quizKey];
    const [activeIdx, setActiveIdx] = useState(initialCached?.activeIdx ?? 0);
    const [answers, setAnswers] = useState<Record<number, string>>(initialCached?.answers ?? {});
    const [showResults, setShowResults] = useState(Boolean(initialCached?.showResults));
    const [reduceMotion, setReduceMotion] = useState(true);
    const [celebratedIndex, setCelebratedIndex] = useState<number | null>(null);
    const readyAnim = useRef(new Animated.Value(isBuilding ? 0 : 1)).current;
    const celebrationAnim = useRef(new Animated.Value(0)).current;
    const revealAnim = useRef(new Animated.Value(1)).current;
    const slideAnim = useRef(new Animated.Value(0)).current;
    const fadeAnim = useRef(new Animated.Value(1)).current;
    const resultsAnim = useRef(new Animated.Value(initialCached?.showResults ? 1 : 0)).current;
    const slideDirRef = useRef(1);

    useEffect(() => {
        let mounted = true;
        if (!quizStateCache) {
            getAllQuizStates()
                .then((all) => {
                    const cached = all[quizKey];
                    if (!mounted || !cached) return;
                    setAnswers(cached.answers ?? {});
                    setActiveIdx(cached.activeIdx ?? 0);
                    setShowResults(Boolean(cached.showResults));
                    if (cached.showResults) {
                        resultsAnim.setValue(1);
                    }
                })
                .catch(() => { });
        }
        return () => {
            mounted = false;
        };
    }, [quizKey, resultsAnim]);

    const safeIdx = Math.min(activeIdx, Math.max(0, items.length - 1));
    const current = items[safeIdx];
    const selected = answers[safeIdx] ?? null;
    const isAnswered = selected !== null;
    const isCorrectSelection = Boolean(isAnswered && current?.answer && selected === current.answer);

    const correctCount = items.reduce((acc, q, i) => {
        if (q.answer && answers[i] === q.answer) return acc + 1;
        return acc;
    }, 0);
    const answeredCount = Object.keys(answers).length;
    const progressPct = items.length > 0 ? ((safeIdx + 1) / items.length) * 100 : 0;

    const textPrimary = isDark ? '#F5F5F7' : '#111111';
    const muted = isDark ? '#8E8E93' : '#6E6E73';
    const cardBg = isDark ? '#1C1C1E' : '#FFFFFF';
    const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
    const trackBg = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
    const appleBlue = isDark ? '#0A84FF' : '#007AFF';
    const appleGreen = isDark ? '#30D158' : '#34C759';
    const appleRed = isDark ? '#FF453A' : '#FF3B30';
    const groupedSurface = isDark ? '#2C2C2E' : '#F2F2F7';
    const hairlineColor = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.08)';

    useEffect(() => {
        let mounted = true;
        const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
        AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
            if (mounted) setReduceMotion(enabled);
        }).catch(() => {});
        return () => {
            mounted = false;
            subscription.remove();
            celebrationAnim.stopAnimation();
            revealAnim.stopAnimation();
        };
    }, [celebrationAnim, revealAnim]);

    useEffect(() => {
        if (showResults) {
            resultsAnim.setValue(reduceMotion ? 1 : 0);
            if (reduceMotion) return;
            Animated.spring(resultsAnim, {
                toValue: 1,
                tension: 90,
                friction: 10,
                useNativeDriver: true,
            }).start();
        }
    }, [showResults, resultsAnim, reduceMotion]);

    useEffect(() => {
        if (isBuilding || reduceMotion) {
            readyAnim.setValue(isBuilding ? 0 : 1);
            return;
        }
        const animation = Animated.timing(readyAnim, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
            isInteraction: false,
        });
        animation.start();
        return () => animation.stop();
    }, [isBuilding, readyAnim, reduceMotion]);

    const transitionToQuestion = (nextIdx: number) => {
        if (nextIdx === safeIdx || nextIdx < 0 || nextIdx >= items.length) return;
        setCelebratedIndex(null);
        celebrationAnim.stopAnimation();
        revealAnim.stopAnimation();
        revealAnim.setValue(1);
        if (reduceMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            setActiveIdx(nextIdx);
            return;
        }
        slideDirRef.current = nextIdx > safeIdx ? 1 : -1;
        Animated.parallel([
            Animated.timing(fadeAnim, {
                toValue: 0,
                duration: 110,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }),
            Animated.timing(slideAnim, {
                toValue: -18 * slideDirRef.current,
                duration: 110,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }),
        ]).start(() => {
            setActiveIdx(nextIdx);
            slideAnim.setValue(18 * slideDirRef.current);
            Animated.parallel([
                Animated.timing(fadeAnim, {
                    toValue: 1,
                    duration: 210,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: true,
                }),
                Animated.timing(slideAnim, {
                    toValue: 0,
                    duration: 210,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: true,
                }),
            ]).start();
        });
    };

    const handlePick = (label: string) => {
        if (isBuilding || selected !== null) return;
        const nextAnswers = { ...answers, [safeIdx]: label };
        revealAnim.setValue(reduceMotion ? 1 : 0);
        if (!reduceMotion) {
            Animated.timing(revealAnim, {
                toValue: 1,
                duration: 280,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
                isInteraction: false,
            }).start();
        }
        setAnswers(nextAnswers);
        saveQuizState(quizKey, {
            answers: nextAnswers,
            activeIdx: safeIdx,
            showResults,
        }).catch(() => { });
        if (current.answer && label === current.answer) {
            triggerHaptic('done');
            if (!reduceMotion) {
                celebrationAnim.setValue(0);
                setCelebratedIndex(safeIdx);
                Animated.timing(celebrationAnim, {
                    toValue: 1,
                    duration: 530,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: true,
                    isInteraction: false,
                }).start(({ finished }) => {
                    if (finished) setCelebratedIndex(null);
                });
            }
        } else {
            triggerHaptic('select');
        }
    };

    const handleRetake = () => {
        triggerHaptic('tap');
        setCelebratedIndex(null);
        celebrationAnim.stopAnimation();
        revealAnim.stopAnimation();
        revealAnim.setValue(1);
        setAnswers({});
        setActiveIdx(0);
        setShowResults(false);
        saveQuizState(quizKey, null).catch(() => { });
    };

    if (showResults) {
        const pct = items.length > 0 ? Math.round((correctCount / items.length) * 100) : 0;
        const badgeColor = pct >= 80 ? '#10B981' : pct >= 50 ? '#F59E0B' : '#EF4444';
        const message =
            pct >= 80
                ? 'Awesome work — you nailed this topic!'
                : pct >= 50
                    ? 'Good progress — review the missed ones and try again.'
                    : 'Keep practicing — every attempt locks it in.';
        return (
            <View style={[styles.quizCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Animated.View
                    style={[
                        styles.quizResultsWrap,
                        {
                            opacity: resultsAnim,
                            transform: [
                                {
                                    scale: resultsAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [0.92, 1],
                                    }),
                                },
                            ],
                        },
                    ]}
                >
                    <View style={[styles.quizScoreCircle, { borderColor: badgeColor }]}>
                        <Text style={[styles.quizScoreNum, { color: textPrimary }]}>
                            {`${correctCount}/${items.length}`}
                        </Text>
                        <Text style={[styles.quizScorePct, { color: badgeColor }]}>
                            {`${pct}%`}
                        </Text>
                    </View>
                    <Text style={[styles.quizResultsTitle, { color: textPrimary }]}>
                        Quiz Complete
                    </Text>
                    <Text style={[styles.quizResultsSub, { color: muted }]}>
                        {message}
                    </Text>
                    <Pressable
                        onPress={handleRetake}
                        disabled={isBuilding}
                    android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
                        style={styles.quizPrimaryBtn}
                    >
                        <Text style={styles.quizPrimaryBtnText}>Retake Quiz</Text>
                    </Pressable>
                </Animated.View>
            </View>
        );
    }

    return (
        <View style={[styles.quizCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={styles.quizTopRow}>
                <Text style={[styles.quizStepText, { color: muted }]}>
                    {isBuilding
                        ? `${safeIdx + 1} of ${items.length} · Creating Q${items.length + 1}…`
                        : `${safeIdx + 1} of ${items.length}`}
                </Text>
                {answeredCount > 0 ? (
                    <Text style={[styles.quizScoreInline, { color: appleGreen }]}>
                        {`${correctCount}/${answeredCount}`}
                    </Text>
                ) : null}
            </View>

            <View style={[styles.quizThinTrack, { backgroundColor: trackBg }]}>
                <View
                    style={[
                        styles.quizThinFill,
                        {
                            backgroundColor: appleBlue,
                            width: `${Math.max(4, progressPct)}%`,
                        },
                    ]}
                />
            </View>

            <Animated.View
                style={{
                    gap: 14,
                    opacity: fadeAnim,
                    transform: [{ translateX: slideAnim }],
                }}
            >
                <Text style={[styles.quizQuestionText, { color: textPrimary }]}>
                    {renderInlineMarkdown(current.question, textPrimary, isDark, `qz-q-${safeIdx}`)}
                </Text>

                <Animated.View style={[
                    styles.quizGroupedList,
                    {
                        backgroundColor: groupedSurface,
                        opacity: readyAnim.interpolate({ inputRange: [0, 1], outputRange: [0.38, 1] }),
                    },
                ]}>
                    {current.options.map((opt, optIdx) => {
                        const isPicked = selected === opt.label;
                        const isRight = current.answer === opt.label;
                        const showRight = isAnswered && isRight;
                        const showWrong = isAnswered && isPicked && !isRight && Boolean(current.answer);
                        const rowTint = showRight
                            ? isDark
                                ? 'rgba(48, 209, 88, 0.14)'
                                : 'rgba(52, 199, 89, 0.1)'
                            : showWrong
                                ? isDark
                                    ? 'rgba(255, 69, 58, 0.14)'
                                    : 'rgba(255, 59, 48, 0.08)'
                                : 'transparent';
                        const indicatorColor = showRight
                            ? appleGreen
                            : showWrong
                                ? appleRed
                                : muted;

                        return (
                            <View key={`${safeIdx}-${opt.label}-${optIdx}`}>
                                <Pressable
                                    onPress={() => handlePick(opt.label)}
                                    disabled={isBuilding || isAnswered}
                                    android_ripple={{
                                        color: isDark
                                            ? 'rgba(255, 255, 255, 0.07)'
                                            : 'rgba(15, 23, 42, 0.05)',
                                    }}
                                    style={[styles.quizGroupedRow, { backgroundColor: rowTint }]}
                                >
                                    <Text
                                        style={[
                                            styles.quizOptionText,
                                            {
                                                color: showRight
                                                    ? appleGreen
                                                    : showWrong
                                                        ? appleRed
                                                        : textPrimary,
                                                fontWeight: showRight || showWrong ? '600' : '400',
                                            },
                                        ]}
                                    >
                                        {renderInlineMarkdown(opt.text, textPrimary, isDark, `qz-${safeIdx}-${opt.label}`)}
                                    </Text>
                                    {showRight ? (
                                        <View style={styles.quizAnswerMark}>
                                            <Animated.View style={celebratedIndex === safeIdx && !reduceMotion ? {
                                                transform: [{
                                                    scale: celebrationAnim.interpolate({
                                                        inputRange: [0, 0.58, 1],
                                                        outputRange: [0.45, 1.2, 1],
                                                    }),
                                                }],
                                            } : undefined}>
                                                <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                                    <Path d="M5 12l4 4L19 6" fill="none" stroke={appleGreen} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
                                                </Svg>
                                            </Animated.View>
                                            {celebratedIndex === safeIdx && !reduceMotion ? (
                                                <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
                                                    {QUIZ_CONFETTI.map(({ x, y, color }, index) => (
                                                        <Animated.View key={color + index} style={[
                                                            styles.quizConfetti,
                                                            {
                                                                backgroundColor: color,
                                                                opacity: celebrationAnim.interpolate({
                                                                    inputRange: [0, 0.15, 0.7, 1],
                                                                    outputRange: [0, 1, 1, 0],
                                                                }),
                                                                transform: [
                                                                    { translateX: Animated.multiply(celebrationAnim, x) },
                                                                    { translateY: Animated.multiply(celebrationAnim, y) },
                                                                    { rotate: index % 2 === 0 ? '35deg' : '-35deg' },
                                                                ],
                                                            },
                                                        ]} />
                                                    ))}
                                                </View>
                                            ) : null}
                                        </View>
                                    ) : (
                                        <Text style={[styles.quizGroupedIndicator, { color: indicatorColor }]}>
                                            {showWrong ? '✕' : opt.label}
                                        </Text>
                                    )}
                                </Pressable>
                                {optIdx < current.options.length - 1 ? (
                                    <View style={[styles.quizHairline, { backgroundColor: hairlineColor }]} />
                                ) : null}
                            </View>
                        );
                    })}
                </Animated.View>

            {isAnswered && (current.explanation || current.answer) ? (
                <Animated.View
                    style={[
                        styles.quizFeedbackBox,
                        {
                            backgroundColor: isCorrectSelection
                                ? isDark
                                    ? 'rgba(48, 209, 88, 0.12)'
                                    : 'rgba(52, 199, 89, 0.08)'
                                : groupedSurface,
                            opacity: reduceMotion ? 1 : revealAnim,
                            transform: [
                                {
                                    translateY: reduceMotion ? 0 : revealAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [6, 0],
                                    }),
                                },
                                {
                                    scale: reduceMotion ? 1 : revealAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [0.98, 1],
                                    }),
                                },
                            ],
                        },
                    ]}
                >
                    {current.answer ? (
                        <Text
                            style={[
                                styles.quizFeedbackTitle,
                                { color: isCorrectSelection ? appleGreen : appleRed },
                            ]}
                        >
                            {isCorrectSelection
                                ? 'Correct'
                                : `Answer: ${current.answer}`}
                        </Text>
                    ) : null}
                    {current.explanation ? (
                        <Text style={[styles.quizExplanationText, { color: isDark ? '#D1D1D6' : '#3A3A3C' }]}>
                            {current.explanation}
                        </Text>
                    ) : null}
                </Animated.View>
            ) : null}
            </Animated.View>

            <Animated.View
                pointerEvents={isBuilding ? 'none' : 'auto'}
                accessibilityElementsHidden={isBuilding}
                importantForAccessibility={isBuilding ? 'no-hide-descendants' : 'auto'}
                style={[styles.quizNavRow, { opacity: readyAnim }]}
            >
                <Pressable
                    onPress={() => {
                        if (safeIdx > 0) {
                            triggerHaptic('tap');
                            transitionToQuestion(safeIdx - 1);
                        }
                    }}
                    disabled={isBuilding || safeIdx === 0}
                    style={[
                        styles.quizSecondaryBtn,
                        {
                            borderColor: cardBorder,
                            opacity: safeIdx === 0 ? 0.35 : 1,
                        },
                    ]}
                >
                    <Text style={[styles.quizSecondaryBtnText, { color: textPrimary }]}>
                        Back
                    </Text>
                </Pressable>
                <Pressable
                    onPress={() => {
                        triggerHaptic('tap');
                        if (safeIdx < items.length - 1) {
                            const nextIdx = safeIdx + 1;
                            saveQuizState(quizKey, {
                                answers,
                                activeIdx: nextIdx,
                                showResults: false,
                            }).catch(() => { });
                            transitionToQuestion(nextIdx);
                        } else {
                            saveQuizState(quizKey, {
                                answers,
                                activeIdx: safeIdx,
                                showResults: true,
                            }).catch(() => { });
                            setShowResults(true);
                        }
                    }}
                    android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
                    style={styles.quizPrimaryBtn}
                >
                    <Text style={styles.quizPrimaryBtnText}>
                        {safeIdx < items.length - 1 ? 'Next' : 'Finish'}
                    </Text>
                </Pressable>
            </Animated.View>
        </View>
    );
});

function renderFormattedText(
    text: string,
    textColor: string,
    isDark: boolean,
    msgId?: string,
    isStreaming = false,
    isQuizTurn = false,
) {
    const blocks = splitStreamingBlocks(text, isStreaming, isQuizTurn);
    const quizItems = blocks.filter(
        (b): b is Extract<FormattedBlock, { type: 'quiz' }> => b.type === 'quiz',
    );
    const isQuizBuilding = blocks.some((b) => b.type === 'quiz_building');
    if (isQuizTurn) {
        if (quizItems.length > 0) {
            return (
                <QuizDeckView key="quiz-deck" items={quizItems} isDark={isDark} msgId={msgId} isBuilding={isStreaming} />
            );
        }
        if (isStreaming) {
            return <QuizBuildingCard questionNumber={1} isDark={isDark} />;
        }
        return (
            <Text style={[styles.assistantText, { color: textColor }]}>
                The model didn’t produce a complete quiz. Ask it to try again.
            </Text>
        );
    }

    let renderedDeck = false;
    return blocks.map((block, idx) => {
        if (block.type === 'quiz') {
            if (renderedDeck) return null;
            renderedDeck = true;
            return (
                <QuizDeckView
                    key={`quiz-deck-${idx}`}
                    items={quizItems}
                    isDark={isDark}
                    msgId={msgId}
                    isBuilding={isQuizBuilding}
                />
            );
        }
        if (block.type === 'quiz_building') {
            if (quizItems.length > 0) return null;
            return (
                <QuizBuildingCard
                    key={`quiz-skel-${idx}`}
                    questionNumber={block.index}
                    isDark={isDark}
                />
            );
        }
        if (block.type === 'math') {
            return (
                <ScrollView
                    key={`math-${idx}`}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.mathBlockScrollContent}
                    style={[
                        styles.mathBlock,
                        {
                            backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7',
                            borderColor: isDark
                                ? 'rgba(255, 255, 255, 0.1)'
                                : 'rgba(60, 60, 67, 0.12)',
                        },
                    ]}
                >
                    {renderMathExpression(block.content, textColor, isDark)}
                </ScrollView>
            );
        }

        if (block.type === 'table') {
            const colCount = Math.max(
                block.headers.length,
                ...block.rows.map((r) => r.length),
            );
            const colWidths = Array.from({ length: colCount }, (_, cIdx) => {
                const headerLen = (block.headers[cIdx] ?? '').length;
                const maxCellLen = block.rows.reduce(
                    (max, r) => Math.max(max, (r[cIdx] ?? '').length),
                    headerLen,
                );
                return Math.min(220, Math.max(92, maxCellLen * 8.2 + 24));
            });
            const borderColor = isDark
                ? 'rgba(255, 255, 255, 0.12)'
                : 'rgba(60, 60, 67, 0.14)';
            return (
                <View
                    key={`tbl-${idx}`}
                    style={[
                        styles.mdTableWrap,
                        {
                            borderColor,
                            backgroundColor: isDark ? '#161618' : '#FFFFFF',
                        },
                    ]}
                >
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View>
                            <View
                                style={[
                                    styles.mdTableRow,
                                    {
                                        borderBottomWidth: StyleSheet.hairlineWidth,
                                        borderBottomColor: borderColor,
                                        backgroundColor: isDark
                                            ? '#1C1C1E'
                                            : '#F2F2F7',
                                    },
                                ]}
                            >
                                {Array.from({ length: colCount }, (_, cIdx) => (
                                    <View
                                        key={`th-${idx}-${cIdx}`}
                                        style={[
                                            styles.mdTableCellBox,
                                            { width: colWidths[cIdx] },
                                            cIdx < colCount - 1 && {
                                                borderRightWidth: StyleSheet.hairlineWidth,
                                                borderRightColor: borderColor,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.mdTableHeaderText,
                                                { color: textColor },
                                            ]}
                                        >
                                            {renderInlineMarkdown(
                                                block.headers[cIdx] ?? '',
                                                textColor,
                                                isDark,
                                                `th-${idx}-${cIdx}`,
                                            )}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                            {block.rows.map((row, rIdx) => {
                                const isLast = rIdx === block.rows.length - 1;
                                const isStripe = rIdx % 2 === 1;
                                return (
                                    <View
                                        key={`tr-${idx}-${rIdx}`}
                                        style={[
                                            styles.mdTableRow,
                                            !isLast && {
                                                borderBottomWidth: StyleSheet.hairlineWidth,
                                                borderBottomColor: borderColor,
                                            },
                                            isStripe && {
                                                backgroundColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.03)'
                                                    : 'rgba(15, 23, 42, 0.025)',
                                            },
                                        ]}
                                    >
                                        {Array.from({ length: colCount }, (_, cIdx) => (
                                            <View
                                                key={`td-${idx}-${rIdx}-${cIdx}`}
                                                style={[
                                                    styles.mdTableCellBox,
                                                    { width: colWidths[cIdx] },
                                                    cIdx < colCount - 1 && {
                                                        borderRightWidth: StyleSheet.hairlineWidth,
                                                        borderRightColor: borderColor,
                                                    },
                                                ]}
                                            >
                                                <Text
                                                    selectable
                                                    style={[
                                                        styles.mdTableCellText,
                                                        { color: textColor },
                                                    ]}
                                                >
                                                    {renderInlineMarkdown(
                                                        row[cIdx] ?? '',
                                                        textColor,
                                                        isDark,
                                                        `td-${idx}-${rIdx}-${cIdx}`,
                                                    )}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                );
                            })}
                        </View>
                    </ScrollView>
                </View>
            );
        }

        if (block.type === 'code') {
            return (
                <CodeBlockView
                    key={`code-${idx}`}
                    code={block.content.trimEnd()}
                    lang={block.lang || 'code'}
                    isDark={isDark}
                />
            );
        }

        const lines = block.content.split('\n');
        return (
            <View key={`txt-${idx}`} style={styles.mdBlock}>
                {lines.map((line, lIdx) => {
                    const trimmed = line.trim();
                    if (!trimmed) {
                        return <View key={`sp-${idx}-${lIdx}`} style={styles.mdSpacer} />;
                    }
                    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
                        return (
                            <View
                                key={`hr-${idx}-${lIdx}`}
                                style={[
                                    styles.mdRule,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.12)'
                                            : 'rgba(15, 23, 42, 0.12)',
                                    },
                                ]}
                            />
                        );
                    }
                    const checkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
                    if (checkMatch) {
                        const checked = checkMatch[1].toLowerCase() === 'x';
                        return (
                            <View key={`ck-${idx}-${lIdx}`} style={styles.mdListRow}>
                                <View
                                    style={[
                                        styles.mdCheckbox,
                                        {
                                            borderColor: checked
                                                ? '#0088FF'
                                                : isDark
                                                    ? 'rgba(255, 255, 255, 0.35)'
                                                    : 'rgba(15, 23, 42, 0.35)',
                                            backgroundColor: checked ? '#0088FF' : 'transparent',
                                        },
                                    ]}
                                >
                                    {checked ? (
                                        <Text style={styles.mdCheckboxTick}>✓</Text>
                                    ) : null}
                                </View>
                                <Text
                                    selectable
                                    style={[
                                        styles.assistantText,
                                        styles.mdListText,
                                        {
                                            color: textColor,
                                            textDecorationLine: checked ? 'line-through' : 'none',
                                            opacity: checked ? 0.65 : 1,
                                        },
                                    ]}
                                >
                                    {renderInlineMarkdown(checkMatch[2], textColor, isDark, `ck-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    const qaMatch = line.match(/^\s*(?:\*\*)?(Q|A)(?:\*\*)?:\s+(.+)$/);
                    if (qaMatch) {
                        const isQ = qaMatch[1] === 'Q';
                        return (
                            <View key={`qa-${idx}-${lIdx}`} style={styles.qaRow}>
                                <View
                                    style={[
                                        styles.qaBadge,
                                        {
                                            backgroundColor: isQ
                                                ? 'rgba(0, 136, 255, 0.16)'
                                                : 'rgba(16, 185, 129, 0.16)',
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.qaBadgeText,
                                            { color: isQ ? '#0088FF' : '#10B981' },
                                        ]}
                                    >
                                        {qaMatch[1]}
                                    </Text>
                                </View>
                                <Text
                                    selectable
                                    style={[styles.assistantText, styles.mdListText, { color: textColor }]}
                                >
                                    {renderInlineMarkdown(qaMatch[2], textColor, isDark, `qa-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    const boldCalloutMatch = line.match(/^\s*\*\*(Note|Tip|Important|Warning|Remember|Key Takeaway|Example):\*\*\s+(.+)$/i);
                    if (boldCalloutMatch) {
                        const label = boldCalloutMatch[1].toUpperCase();
                        const accent =
                            label === 'WARNING'
                                ? isDark ? '#FF9F0A' : '#874500'
                                : label === 'TIP' || label === 'KEY TAKEAWAY'
                                    ? isDark ? '#30D158' : '#167342'
                                    : label === 'IMPORTANT' || label === 'REMEMBER'
                                        ? isDark ? '#BF5AF2' : '#7732A6'
                                        : isDark ? '#0A84FF' : '#175BA8';
                        return (
                            <View
                                key={`bco-${idx}-${lIdx}`}
                                style={[
                                    styles.mdCallout,
                                    {
                                        borderColor: accent + '40',
                                        backgroundColor: accent + (isDark ? '14' : '0D'),
                                    },
                                ]}
                            >
                                <View style={[styles.mdCalloutBadge, { backgroundColor: accent + '20' }]}>
                                    <Text style={[styles.mdCalloutLabel, { color: accent }]}>{label}</Text>
                                </View>
                                <Text selectable style={[styles.assistantText, { color: textColor }]}>
                                    {renderInlineMarkdown(boldCalloutMatch[2], textColor, isDark, `bco-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
                    if (headingMatch) {
                        const level = headingMatch[1].length;
                        const headingMetrics =
                            level === 1
                                ? { fontSize: 21, lineHeight: 28, marginTop: 10, marginBottom: 3, fontWeight: '700' as const, letterSpacing: -0.35 }
                                : level === 2
                                  ? { fontSize: 18.5, lineHeight: 25.5, marginTop: 8, marginBottom: 2, fontWeight: '700' as const, letterSpacing: -0.25 }
                                  : level === 3
                                    ? { fontSize: 17, lineHeight: 24, marginTop: 6, marginBottom: 2, fontWeight: INLINE_BOLD_WEIGHT, letterSpacing: -0.15 }
                                    : { fontSize: 16, lineHeight: 23, marginTop: 4, marginBottom: 1, fontWeight: INLINE_BOLD_WEIGHT, letterSpacing: -0.1 };
                        return (
                            <Text
                                key={`h-${idx}-${lIdx}`}
                                selectable
                                style={[
                                    styles.mdHeading,
                                    headingMetrics,
                                    { color: textColor },
                                ]}
                            >
                                {renderInlineMarkdown(headingMatch[2], textColor, isDark, `h-${idx}-${lIdx}`)}
                            </Text>
                        );
                    }
                    const bulletMatch = line.match(/^(\s*)[-*•]\s+(.+)$/);
                    if (bulletMatch) {
                        const indentLevel = Math.min(3, Math.floor(bulletMatch[1].length / 2));
                        const bulletInk = isDark ? 'rgba(245, 245, 247, 0.72)' : 'rgba(17, 24, 39, 0.62)';
                        return (
                            <View
                                key={`bl-${idx}-${lIdx}`}
                                style={[
                                    styles.mdListRow,
                                    { paddingLeft: 2 + indentLevel * 16 },
                                ]}
                            >
                                <Text style={[styles.mdBullet, { color: bulletInk }]}>
                                    {indentLevel === 0 ? '•' : indentLevel === 1 ? '◦' : '▪'}
                                </Text>
                                <Text selectable style={[styles.assistantText, styles.mdListText, { color: textColor }]}>
                                    {renderInlineMarkdown(bulletMatch[2], textColor, isDark, `bl-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    const numMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
                    if (numMatch) {
                        return (
                            <View key={`nm-${idx}-${lIdx}`} style={styles.mdListRow}>
                                <Text style={[styles.mdOrderedNum, { color: textColor }]}>{numMatch[1]}</Text>
                                <Text selectable style={[styles.assistantText, styles.mdListText, { color: textColor }]}>
                                    {renderInlineMarkdown(numMatch[2], textColor, isDark, `nm-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    const calloutMatch = line.match(/^>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
                    if (calloutMatch) {
                        const kind = calloutMatch[1].toUpperCase();
                        const accent =
                            kind === 'WARNING' || kind === 'CAUTION'
                                ? isDark ? '#FF9F0A' : '#874500'
                                : kind === 'TIP'
                                    ? isDark ? '#30D158' : '#167342'
                                    : kind === 'IMPORTANT'
                                        ? isDark ? '#BF5AF2' : '#7732A6'
                                        : isDark ? '#0A84FF' : '#175BA8';
                        return (
                            <View
                                key={`co-${idx}-${lIdx}`}
                                style={[
                                    styles.mdCallout,
                                    {
                                        borderColor: accent + '40',
                                        backgroundColor: accent + (isDark ? '14' : '0D'),
                                    },
                                ]}
                            >
                                <View style={[styles.mdCalloutBadge, { backgroundColor: accent + '20' }]}>
                                    <Text style={[styles.mdCalloutLabel, { color: accent }]}>{kind}</Text>
                                </View>
                                {calloutMatch[2] ? (
                                    <Text selectable style={[styles.assistantText, { color: textColor }]}>
                                        {renderInlineMarkdown(calloutMatch[2], textColor, isDark, `co-${idx}-${lIdx}`)}
                                    </Text>
                                ) : null}
                            </View>
                        );
                    }
                    const quoteMatch = line.match(/^>\s?(.*)$/);
                    if (quoteMatch) {
                        return (
                            <View
                                key={`qt-${idx}-${lIdx}`}
                                style={[
                                    styles.mdQuote,
                                    {
                                        borderLeftColor: isDark
                                            ? 'rgba(142, 142, 147, 0.5)'
                                            : 'rgba(60, 60, 67, 0.28)',
                                    },
                                ]}
                            >
                                <Text selectable style={[styles.assistantText, { color: textColor }]}>
                                    {renderInlineMarkdown(quoteMatch[1], textColor, isDark, `qt-${idx}-${lIdx}`)}
                                </Text>
                            </View>
                        );
                    }
                    return (
                        <Text
                            key={`p-${idx}-${lIdx}`}
                            selectable
                            style={[styles.assistantText, { color: textColor }]}
                        >
                            {renderInlineMarkdown(line, textColor, isDark, `p-${idx}-${lIdx}`)}
                        </Text>
                    );
                })}
            </View>
        );
    });
}

const ContextCompactedBanner = React.memo(function ContextCompactedBanner({
    summary,
    isDark,
    mutedColor,
}: {
    summary: string;
    isDark: boolean;
    mutedColor: string;
}) {
    const [expanded, setExpanded] = useState(false);
    const [contentHeight, setContentHeight] = useState(0);
    const progress = useRef(new Animated.Value(0)).current;
    const cleanSummary = summary.replace(/^>\s*\[!NOTE\]\s*Context (?:auto-)?compacted\s*\n?/i, '').trim();
    const surfaceBg = isDark ? '#1C1C1E' : '#F2F2F7';
    const borderCol = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(60, 60, 67, 0.12)';

    useEffect(() => {
        Animated.timing(progress, {
            toValue: expanded ? 1 : 0,
            duration: expanded ? 260 : 210,
            easing: expanded ? Easing.bezier(0.22, 1, 0.36, 1) : Easing.bezier(0.4, 0, 0.2, 1),
            useNativeDriver: false,
        }).start();
    }, [expanded, progress]);

    const chevronRotate = progress.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '180deg'],
    });
    const animatedHeight = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, contentHeight || 1],
    });
    const animatedOpacity = progress.interpolate({
        inputRange: [0, 0.25, 1],
        outputRange: [0, 0, 1],
    });
    const animatedTranslateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [-6, 0],
    });

    return (
        <View style={styles.compactWrap}>
            <Pressable
                onPress={() => {
                    triggerHaptic('tap');
                    setExpanded((prev) => !prev);
                }}
                style={[styles.compactCard, { backgroundColor: surfaceBg, borderColor: borderCol }]}
            >
                <View style={styles.compactCardHeader}>
                    <View style={styles.compactLabelRow}>
                        <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                                fill="none"
                                stroke={mutedColor}
                                strokeWidth={1.75}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                            <Path
                                d="M14 2v6h6M8 13h8M8 17h5"
                                fill="none"
                                stroke={mutedColor}
                                strokeWidth={1.75}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <Text style={[styles.compactPillText, { color: mutedColor }]}>
                            Earlier context summarized
                        </Text>
                    </View>
                    <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                        <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M6 9l6 6 6-6"
                                fill="none"
                                stroke={mutedColor}
                                strokeWidth={1.9}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                    </Animated.View>
                </View>
                {cleanSummary ? (
                    <>
                        <Animated.View
                            style={{
                                height: contentHeight > 0 ? animatedHeight : expanded ? undefined : 0,
                                opacity: animatedOpacity,
                                overflow: 'hidden',
                            }}
                        >
                            <Animated.View
                                style={[
                                    styles.compactSummaryInner,
                                    { transform: [{ translateY: animatedTranslateY }] },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.compactSummaryText,
                                        { color: isDark ? '#CBD5E1' : '#475569' },
                                    ]}
                                >
                                    {cleanSummary}
                                </Text>
                            </Animated.View>
                        </Animated.View>
                        <View
                            pointerEvents="none"
                            style={styles.compactMeasureHidden}
                            onLayout={(e) => {
                                const h = Math.ceil(e.nativeEvent.layout.height);
                                if (h > 0 && Math.abs(h - contentHeight) > 1) {
                                    setContentHeight(h);
                                }
                            }}
                        >
                            <View style={styles.compactSummaryInner}>
                                <Text style={styles.compactSummaryText}>{cleanSummary}</Text>
                            </View>
                        </View>
                    </>
                ) : null}
            </Pressable>
        </View>
    );
});

const CollapsibleUserBubble = React.memo(function CollapsibleUserBubble({
    text,
    isDark,
    textPrimary,
    mutedColor,
}: {
    text: string;
    isDark: boolean;
    textPrimary: string;
    mutedColor: string;
}) {
    const isLong = text.length > 125 || text.split('\n').length >= 4;
    const [expanded, setExpanded] = useState(false);
    const [animating, setAnimating] = useState(false);
    const [collapsedH, setCollapsedH] = useState(0);
    const [fullH, setFullH] = useState(0);
    const expandAnim = useRef(new Animated.Value(0)).current;
    const hasMeasured = collapsedH > 0 && fullH > collapsedH;

    const toggleExpand = () => {
        if (!isLong) return;
        triggerHaptic('tap');
        const next = !expanded;
        setExpanded(next);
        if (!hasMeasured) {
            expandAnim.setValue(next ? 1 : 0);
            return;
        }
        setAnimating(true);
        Animated.timing(expandAnim, {
            toValue: next ? 1 : 0,
            duration: 280,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: false,
        }).start(({ finished }) => {
            if (finished) setAnimating(false);
        });
    };

    const chevronRotate = expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '180deg'],
    });
    const animatedHeight = hasMeasured
        ? expandAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [collapsedH, fullH],
          })
        : undefined;

    const bubbleBg = isDark ? '#2A2B2E' : '#F2F3F5';

    if (!isLong) {
        return (
            <View
                style={[
                    styles.bubble,
                    styles.userBubble,
                    { backgroundColor: bubbleBg },
                ]}
            >
                <Text
                    selectable
                    style={[styles.bubbleText, { color: textPrimary }]}
                >
                    {text}
                </Text>
            </View>
        );
    }

    const showFullText = expanded || animating;

    return (
        <Pressable
            onPress={toggleExpand}
            style={[
                styles.bubble,
                styles.userBubble,
                styles.userBubbleCollapsible,
                { backgroundColor: bubbleBg },
            ]}
        >
            <View style={styles.userBubbleCollapsibleText}>
                <Animated.View
                    style={
                        hasMeasured && showFullText
                            ? { height: animatedHeight, overflow: 'hidden' }
                            : { overflow: 'hidden' }
                    }
                >
                    {showFullText ? (
                        <Text
                            selectable={expanded && !animating}
                            style={[styles.bubbleText, { color: textPrimary }]}
                        >
                            {text}
                        </Text>
                    ) : (
                        <Text
                            numberOfLines={3}
                            ellipsizeMode="tail"
                            onLayout={(e) => {
                                const h = Math.ceil(e.nativeEvent.layout.height);
                                if (h > 0 && Math.abs(h - collapsedH) > 1) setCollapsedH(h);
                            }}
                            style={[styles.bubbleText, { color: textPrimary }]}
                        >
                            {text}
                        </Text>
                    )}
                </Animated.View>
                <Text
                    pointerEvents="none"
                    onLayout={(e) => {
                        const h = Math.ceil(e.nativeEvent.layout.height);
                        if (h > 0 && Math.abs(h - fullH) > 1) setFullH(h);
                    }}
                    style={[
                        styles.bubbleText,
                        styles.userBubbleMeasure,
                    ]}
                >
                    {text}
                </Text>
            </View>
            <Animated.View
                style={[
                    styles.userBubbleChevron,
                    { transform: [{ rotate: chevronRotate }] },
                ]}
            >
                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                    <Path
                        d="M6 9l6 6 6-6"
                        fill="none"
                        stroke={mutedColor}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </Svg>
            </Animated.View>
        </Pressable>
    );
});

const RIVO_DOT_ROWS = 20;
const RIVO_DOT_COLS = 20;
const RIVO_DOT_SPACING = 100 / RIVO_DOT_COLS;
const RIVO_DOT_POINTS: Array<{ x: number; y: number; rowFrac: number; baseAlpha: number; colorIdx: number }> = [];
for (let r = 0; r < RIVO_DOT_ROWS; r += 1) {
    const offset = r % 2 === 1 ? RIVO_DOT_SPACING * 0.5 : 0;
    for (let c = 0; c < RIVO_DOT_COLS; c += 1) {
        const cx = (c + 0.5) * RIVO_DOT_SPACING + (offset > 0 && c < RIVO_DOT_COLS - 1 ? offset * 0.45 : 0);
        const cy = (r + 0.5) * RIVO_DOT_SPACING;
        if (cx > 98 || cy > 98) continue;
        const diag = (cx + cy) / 200;
        const wave = Math.sin((cx * 0.09) + (cy * 0.07)) * 0.5 + 0.5;
        const colorIdx = diag < 0.36 ? 0 : diag < 0.68 ? 1 : 2;
        RIVO_DOT_POINTS.push({
            x: cx,
            y: cy,
            rowFrac: r / Math.max(1, RIVO_DOT_ROWS - 1),
            baseAlpha: 0.14 + wave * 0.34,
            colorIdx,
        });
    }
}

const ImageGenCard = React.memo(function ImageGenCard({
    imageGen,
    generatedImage,
    streaming,
    isDark,
    mutedColor,
}: {
    imageGen?: ChatMessage['imageGen'];
    generatedImage?: string;
    streaming?: boolean;
    isDark: boolean;
    textPrimary: string;
    mutedColor: string;
}) {
    const auroraAnim = useRef(new Animated.Value(0)).current;
    const revealAnim = useRef(new Animated.Value(generatedImage ? 1 : 0)).current;
    const [revealBlur, setRevealBlur] = useState(generatedImage ? 0 : 14);
    const [savedToGallery, setSavedToGallery] = useState(false);
    const [savingToGallery, setSavingToGallery] = useState(false);
    const isWorking = Boolean(streaming) && !generatedImage;

    useEffect(() => {
        if (!isWorking) {
            auroraAnim.setValue(0);
            return undefined;
        }
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(auroraAnim, {
                    toValue: 1,
                    duration: 1800,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(auroraAnim, {
                    toValue: 0,
                    duration: 1800,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [isWorking, auroraAnim]);

    useEffect(() => {
        if (!generatedImage) return undefined;
        revealAnim.setValue(0);
        setRevealBlur(14);
        Animated.timing(revealAnim, {
            toValue: 1,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
        const t1 = setTimeout(() => setRevealBlur(8), 90);
        const t2 = setTimeout(() => setRevealBlur(3), 210);
        const t3 = setTimeout(() => setRevealBlur(0), 340);
        return () => {
            clearTimeout(t1);
            clearTimeout(t2);
            clearTimeout(t3);
        };
    }, [generatedImage, revealAnim]);

    const auroraOpacity = auroraAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.58, 1],
    });
    const revealScale = revealAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.985, 1],
    });

    const handleSaveToGallery = () => {
        if (!generatedImage || savingToGallery || savedToGallery) return;
        triggerHaptic('tap');
        const mediaLib = NativeModules.RivoMediaLibrary as
            | { saveToGallery?: (uri: string) => Promise<string> }
            | undefined;
        if (!mediaLib?.saveToGallery) return;
        setSavingToGallery(true);
        mediaLib
            .saveToGallery(generatedImage)
            .then(() => {
                setSavedToGallery(true);
                triggerHaptic('done');
            })
            .catch(() => { })
            .finally(() => setSavingToGallery(false));
    };

    const handleOpenInGallery = () => {
        if (!generatedImage) return;
        triggerHaptic('tap');
        const mediaLib = NativeModules.RivoMediaLibrary as
            | { openInGallery?: (uri: string) => Promise<string> }
            | undefined;
        if (mediaLib?.openInGallery) {
            mediaLib.openInGallery(generatedImage).catch(() => {
                Share.share({ url: generatedImage, message: generatedImage }).catch(() => { });
            });
            return;
        }
        Share.share({ url: generatedImage, message: generatedImage }).catch(() => { });
    };

    const handleShareImage = () => {
        if (!generatedImage) return;
        triggerHaptic('tap');
        const mediaLib = NativeModules.RivoMediaLibrary as
            | { shareImage?: (uri: string) => Promise<string> }
            | undefined;
        if (mediaLib?.shareImage) {
            mediaLib.shareImage(generatedImage).catch(() => {
                Share.share({ url: generatedImage }).catch(() => { });
            });
            return;
        }
        Share.share({ url: generatedImage }).catch(() => { });
    };

    const cardBorder = isDark
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.1)';
    const overlayPillBg = isDark
        ? 'rgba(20, 20, 22, 0.78)'
        : 'rgba(255, 255, 255, 0.86)';
    const overlayPillFg = isDark ? '#F8FAFC' : '#0F172A';
    const overlayPillBorder = isDark
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.12)';

    if (generatedImage) {
        return (
            <View style={styles.imageGenDoneWrap}>
                <Animated.View
                    style={{
                        opacity: revealAnim,
                        transform: [{ scale: revealScale }],
                    }}
                >
                    <Pressable
                        onPress={handleOpenInGallery}
                        style={[
                            styles.imageGenResultFrame,
                            {
                                backgroundColor: isDark ? '#111113' : '#E2E8F0',
                                borderColor: cardBorder,
                            },
                        ]}
                    >
                        <Image
                            source={{ uri: generatedImage }}
                            style={styles.imageGenResultImg}
                            resizeMode="cover"
                            blurRadius={revealBlur}
                        />
                        <Pressable
                            onPress={handleSaveToGallery}
                            style={[
                                styles.imageGenOverlayEdit,
                                {
                                    backgroundColor: overlayPillBg,
                                    borderColor: overlayPillBorder,
                                },
                            ]}
                            hitSlop={6}
                        >
                            <Text style={[styles.imageGenOverlayEditText, { color: overlayPillFg }]}>
                                {savedToGallery ? 'Saved' : savingToGallery ? 'Saving…' : 'Save'}
                            </Text>
                        </Pressable>
                        <Pressable
                            onPress={handleShareImage}
                            style={[
                                styles.imageGenOverlayShare,
                                {
                                    backgroundColor: overlayPillBg,
                                    borderColor: overlayPillBorder,
                                },
                            ]}
                            hitSlop={6}
                        >
                            <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"
                                    fill="none"
                                    stroke={overlayPillFg}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </Pressable>
                    </Pressable>
                </Animated.View>
                <Text style={[styles.imageGenHint, { color: mutedColor }]}>
                    {`${imageGen?.totalSteps ?? IMAGEGEN_DEFAULT_STEPS} steps · Realistic Vision V6 Q8 · Tap to open in Gallery`}
                </Text>
            </View>
        );
    }

    if (!imageGen) return null;

    if (isWorking) {
        const pct = Math.max(
            0,
            Math.min(
                100,
                imageGen.progress ||
                    Math.round((imageGen.step / Math.max(1, imageGen.totalSteps)) * 100),
            ),
        );
        const liveBlur = Math.max(2, Math.round((1 - pct / 100) * 24));
        const ringRadius = 7;
        const ringCircumference = 2 * Math.PI * ringRadius;
        const ringOffset = ringCircumference * (1 - pct / 100);

        return (
            <View style={styles.imageGenDoneWrap}>
                <View
                    style={[
                        styles.imageGenDotCard,
                        {
                            backgroundColor: isDark ? '#111113' : '#F4F4F6',
                            borderColor: isDark
                                ? 'rgba(255, 255, 255, 0.09)'
                                : 'rgba(15, 23, 42, 0.09)',
                        },
                    ]}
                >
                    {imageGen.previewUri ? (
                        <Image
                            source={{ uri: imageGen.previewUri }}
                            style={styles.imageGenResultImg}
                            resizeMode="cover"
                            blurRadius={liveBlur}
                        />
                    ) : (
                        <Animated.View
                            style={[
                                styles.imageGenAuroraWrap,
                                { opacity: auroraOpacity },
                            ]}
                        >
                            <Svg width="100%" height="100%" viewBox="0 0 100 100" accessible={false}>
                                {RIVO_DOT_POINTS.map((pt, idx) => {
                                    const palette = isDark
                                        ? ['#38BDF8', '#818CF8', '#C084FC']
                                        : ['#0284C7', '#4F46E5', '#9333EA'];
                                    const filled = pt.rowFrac <= pct / 100;
                                    const radius = filled ? 0.68 : 0.44;
                                    const fillOpacity = filled
                                        ? Math.min(0.92, pt.baseAlpha + 0.42)
                                        : pt.baseAlpha;
                                    return (
                                        <Circle
                                            key={idx}
                                            cx={pt.x}
                                            cy={pt.y}
                                            r={radius}
                                            fill={palette[pt.colorIdx]}
                                            fillOpacity={fillOpacity}
                                        />
                                    );
                                })}
                            </Svg>
                        </Animated.View>
                    )}

                    <View
                        style={[
                            styles.imageGenStepBadge,
                            {
                                backgroundColor: overlayPillBg,
                                borderColor: overlayPillBorder,
                            },
                        ]}
                    >
                        <Text style={[styles.imageGenStepBadgeText, { color: overlayPillFg }]}>
                            {`Step ${imageGen.step}/${imageGen.totalSteps}`}
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.imageGenPctPill,
                            {
                                backgroundColor: overlayPillBg,
                                borderColor: overlayPillBorder,
                            },
                        ]}
                    >
                        <Svg width={18} height={18} viewBox="0 0 18 18" accessible={false}>
                            <Circle
                                cx={9}
                                cy={9}
                                r={ringRadius}
                                fill="none"
                                stroke={isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)'}
                                strokeWidth={2}
                            />
                            <Circle
                                cx={9}
                                cy={9}
                                r={ringRadius}
                                fill="none"
                                stroke={isDark ? '#60A5FA' : '#2563EB'}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeDasharray={`${ringCircumference} ${ringCircumference}`}
                                strokeDashoffset={ringOffset}
                                transform="rotate(-90 9 9)"
                            />
                        </Svg>
                        <Text
                            style={[
                                styles.imageGenPctText,
                                { color: isDark ? '#93C5FD' : '#1D4ED8' },
                            ]}
                        >
                            {`${pct}%`}
                        </Text>
                    </View>
                </View>
                <Text style={[styles.imageGenHint, { color: mutedColor }]}>
                    {`~${formatEta(imageGen.etaSec)} left`}
                </Text>
            </View>
        );
    }

    return null;
});

function useSmoothedStreamText(targetText: string, isStreaming?: boolean): string {
    const [visibleLen, setVisibleLen] = useState(
        isStreaming ? 0 : targetText.length,
    );
    const targetRef = useRef(targetText);
    const visibleRef = useRef(isStreaming ? 0 : targetText.length);
    const isStreamingRef = useRef(Boolean(isStreaming));
    const wasStreamingRef = useRef(Boolean(isStreaming));
    const budgetRef = useRef(0);
    const lastFrameRef = useRef(0);

    targetRef.current = targetText;
    isStreamingRef.current = Boolean(isStreaming);
    if (isStreaming) {
        wasStreamingRef.current = true;
    }

    useEffect(() => {
        if (!isStreaming && !wasStreamingRef.current) {
            visibleRef.current = targetText.length;
            budgetRef.current = 0;
            setVisibleLen(targetText.length);
            return;
        }
        if (targetText.length < visibleRef.current) {
            visibleRef.current = targetText.length;
            budgetRef.current = 0;
            setVisibleLen(targetText.length);
        }
    }, [isStreaming, targetText]);

    const shouldAnimate = Boolean(
        isStreaming || (wasStreamingRef.current && visibleLen < targetText.length),
    );

    useEffect(() => {
        if (!shouldAnimate) {
            lastFrameRef.current = 0;
            budgetRef.current = 0;
            return undefined;
        }
        let rafId: number | null = null;
        const tick = (now: number) => {
            const full = targetRef.current;
            const cur = visibleRef.current;
            const dtMs =
                lastFrameRef.current > 0
                    ? Math.min(48, Math.max(8, now - lastFrameRef.current))
                    : 16;
            lastFrameRef.current = now;

            if (cur < full.length) {
                const backlog = full.length - cur;
                const draining = !isStreamingRef.current;
                const charsPerSec = draining
                    ? Math.min(1100, Math.max(260, backlog * 7))
                    : Math.min(480, Math.max(85, 90 + backlog * 2.4));
                budgetRef.current += (charsPerSec * dtMs) / 1000;

                if (budgetRef.current >= 1) {
                    const whole = Math.floor(budgetRef.current);
                    budgetRef.current -= whole;
                    let nextLen = Math.min(full.length, cur + whole);

                    if (nextLen < full.length) {
                        const prevChar = full[nextLen - 1];
                        const nextChar = full[nextLen];
                        if ((prevChar === '*' && nextChar === '*') || (prevChar === '`' && nextChar === '`')) {
                            nextLen = Math.min(full.length, nextLen + 1);
                        } else if (backlog > 10 && full[nextLen] === ' ') {
                            nextLen += 1;
                        }
                    }

                    visibleRef.current = nextLen;
                    setVisibleLen(nextLen);
                }
            }

            if (isStreamingRef.current || visibleRef.current < targetRef.current.length) {
                rafId = requestAnimationFrame(tick);
            } else {
                wasStreamingRef.current = false;
                lastFrameRef.current = 0;
                budgetRef.current = 0;
                rafId = null;
            }
        };
        rafId = requestAnimationFrame(tick);
        return () => {
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [shouldAnimate]);

    if ((!isStreaming && !wasStreamingRef.current) || visibleLen >= targetText.length) {
        return targetText;
    }
    return targetText.slice(0, visibleLen);
}

const EMPTY_HERO_PHRASES = [
    'generates HD images',
    'reads PDFs and photos',
    'thinks step by step',
    'quizzes you on any topic',
    'writes and debugs code',
    'answers privately offline',
];

const QUIZ_FALLBACK_TOPICS = [
    'black holes',
    'Python basics',
    'human anatomy',
    'world history',
    'organic chemistry',
    'JavaScript closures',
];

const IMAGE_FALLBACK_PROMPTS = [
    'Generate an HD photo of a snowy cabin',
    'Generate a neon cyberpunk street at night',
    'Generate a minimalist mountain sunrise',
    'Generate a futuristic space station orbit',
    'Generate a golden retriever at sunset',
    'Generate a watercolor botanical garden',
];

const EXPLAIN_SUGGESTIONS = [
    'Explain mitosis vs meiosis with examples',
    'Compare REST API vs GraphQL simply',
    'Explain how HTTPS encryption works',
    'How do lithium-ion batteries work?',
    'Explain Newton’s laws with real examples',
    'Compare SQL vs NoSQL databases simply',
];

const CODING_SUGGESTIONS = [
    'Write a clean TypeScript debounce helper',
    'Explain async/await vs Promises clearly',
    'Write a binary search function in Python',
    'How do React hooks avoid stale closures?',
    'Design a clean rate limiter in TypeScript',
    'Explain Big-O notation with examples',
];

const PRODUCTIVITY_SUGGESTIONS = [
    'Draft a crisp 3-bullet project update',
    'Give me a 20-minute focus study plan',
    'Summarize key habits for deep work',
    'Help me brainstorm 5 app feature ideas',
    'Write a polite follow-up email template',
    'Create a quick daily revision checklist',
];

function buildDynamicChatSuggestions(
    interests: string[] | undefined,
    seed: number,
): string[] {
    const cleanInterests = (interests || [])
        .map((s) => s.trim())
        .filter(Boolean);
    const pick = <T,>(arr: T[], offset: number): T =>
        arr[Math.abs(seed + offset * 7) % arr.length];

    const quizTopic =
        cleanInterests.length > 0
            ? cleanInterests[Math.abs(seed) % cleanInterests.length]
            : pick(QUIZ_FALLBACK_TOPICS, 1);

    const imagePrompt =
        cleanInterests.length > 1
            ? `Generate an HD photo of ${cleanInterests[Math.abs(seed + 1) % cleanInterests.length]}`
            : cleanInterests.length === 1 && seed % 2 === 0
              ? `Generate an HD photo of ${cleanInterests[0]}`
              : pick(IMAGE_FALLBACK_PROMPTS, 2);

    const interestConcept =
        cleanInterests.length > 0 && seed % 3 === 0
            ? `Explain key concepts in ${cleanInterests[Math.abs(seed + 2) % cleanInterests.length]}`
            : pick(EXPLAIN_SUGGESTIONS, 3);

    return [
        `Quiz me with 4 MCQs on ${quizTopic}`,
        imagePrompt,
        interestConcept,
        pick(CODING_SUGGESTIONS, 4),
        pick(PRODUCTIVITY_SUGGESTIONS, 5),
    ];
}

const EmptyChatHero = React.memo(function EmptyChatHero({
    textPrimary,
    accentColor,
    logoScale,
}: {
    textPrimary: string;
    accentColor: string;
    logoScale: Animated.AnimatedInterpolation<string | number> | Animated.Value;
}) {
    const [phraseIdx, setPhraseIdx] = useState(0);
    const phraseAnim = useRef(new Animated.Value(1)).current;
    const breatheAnim = useRef(new Animated.Value(0)).current;
    const supportsBlur = Platform.OS === 'android' && Number(Platform.Version) >= 31;

    useEffect(() => {
        const breatheLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(breatheAnim, {
                    toValue: 1,
                    duration: 1800,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(breatheAnim, {
                    toValue: 0,
                    duration: 1800,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        breatheLoop.start();
        return () => breatheLoop.stop();
    }, [breatheAnim]);

    useEffect(() => {
        const timer = setInterval(() => {
            Animated.timing(phraseAnim, {
                toValue: 0,
                duration: 210,
                easing: Easing.in(Easing.quad),
                useNativeDriver: false,
            }).start(({ finished }) => {
                if (!finished) return;
                setPhraseIdx((prev) => (prev + 1) % EMPTY_HERO_PHRASES.length);
                Animated.timing(phraseAnim, {
                    toValue: 1,
                    duration: 260,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: false,
                }).start();
            });
        }, 2800);
        return () => clearInterval(timer);
    }, [phraseAnim]);

    const breatheScale = breatheAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.96, 1.04],
    });

    return (
        <View style={styles.emptyHeroInner}>
            <Animated.View style={{ transform: [{ scale: logoScale }] }}>
                <Animated.Image
                    source={RIVO_THINKING_LOGO}
                    accessibilityLabel="Rivo AI"
                    style={[styles.centerHeroLogo, { transform: [{ scale: breatheScale }] }]}
                    resizeMode="contain"
                />
            </Animated.View>
            <View style={styles.emptyHeroTextBlock}>
                <Text style={[styles.emptyHeroHeadline, { color: textPrimary }]}>
                    {'Rivo AI, your offline\nassistant that'}
                </Text>
                <Animated.Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                        styles.emptyHeroPhrase,
                        {
                            color: accentColor,
                            opacity: phraseAnim,
                            transform: [
                                {
                                    translateY: phraseAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [6, 0],
                                    }),
                                },
                            ],
                            ...(supportsBlur
                                ? {
                                      filter: [
                                          {
                                              blur: phraseAnim.interpolate({
                                                  inputRange: [0, 1],
                                                  outputRange: [5, 0],
                                              }),
                                          },
                                      ],
                                  }
                                : null),
                        },
                    ]}
                >
                    {EMPTY_HERO_PHRASES[phraseIdx]}
                </Animated.Text>
            </View>
        </View>
    );
});

function SpeakingWaveform({ color }: { color: string }) {
    const reduceMotion = useReduceMotion();
    const pulse = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (reduceMotion) return;
        const animation = Animated.loop(Animated.sequence([
            Animated.timing(pulse, {
                toValue: 1,
                duration: 360,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
                isInteraction: false,
            }),
            Animated.timing(pulse, {
                toValue: 0,
                duration: 360,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
                isInteraction: false,
            }),
        ]));
        animation.start();
        return () => animation.stop();
    }, [pulse, reduceMotion]);

    return (
        <View style={styles.speakingWaveform} accessible={false}>
            {[0.6, 1, 0.75].map((height, index) => (
                <Animated.View key={height} style={[
                    styles.speakingWaveformBar,
                    {
                        backgroundColor: color,
                        transform: [{
                            scaleY: reduceMotion ? height : pulse.interpolate({
                                inputRange: [0, 1],
                                outputRange: index === 1 ? [height, 0.35] : [0.35, height],
                            }),
                        }],
                    },
                ]} />
            ))}
        </View>
    );
}

const AssistantMessageView = React.memo(function AssistantMessageView({
    msg,
    isDark,
    textPrimary,
    mutedColor,
    accentBlue,
    onFeedback,
    onSpeak,
    isSpeaking,
    isPlayingSpeech,
}: {
    msg: ChatMessage;
    isDark: boolean;
    textPrimary: string;
    mutedColor: string;
    accentBlue: string;
    onFeedback: (id: string, vote: 'up' | 'down') => void;
    onSpeak: (message: ChatMessage) => void;
    isSpeaking: boolean;
    isPlayingSpeech: boolean;
}) {
    const [showThinking, setShowThinking] = useState(false);
    const userToggledThinkingRef = useRef(false);
    const thoughtScrollRef = useRef<ScrollView>(null);
    const hasThinking = Boolean(msg.thinking && msg.thinking.trim().length > 0);
    const isActivelyThinking = Boolean(
        msg.streaming && hasThinking && (msg.phase === 'thinking' || (!msg.text && !msg.imageGen && !msg.toolUsed)),
    );
    const showShimmer = Boolean(
        msg.streaming && !isActivelyThinking && (!msg.text || msg.phase === 'loading' || msg.phase === 'processing' || msg.phase === 'thinking'),
    );
    const isQuizMessage = Boolean(
        msg.isQuiz ||
            /:::quiz\b/i.test(msg.text || '') ||
            /^(?:\s*(?:\*{0,2}(?:Q1?|Question\s*1)\s*[:.)]\*{0,2}\s+))/i.test(msg.text || ''),
    );
    const smoothedTextRaw = useSmoothedStreamText(
        isQuizMessage ? '' : msg.text,
        isQuizMessage ? false : msg.streaming,
    );
    const smoothedText = isQuizMessage ? msg.text : smoothedTextRaw;
    const smoothedThinking = useSmoothedStreamText(msg.thinking?.trim() || '', isActivelyThinking);
    const streamRevealedDone = Boolean(!msg.streaming && smoothedText.length >= (msg.text?.length ?? 0));
    const showFooterActions = Boolean((streamRevealedDone && msg.text) || (!msg.streaming && msg.interrupted));
    const actionsFadeAnim = useRef(new Animated.Value(!msg.streaming ? 1 : 0)).current;
    const thinkPulse = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (showFooterActions) {
            Animated.timing(actionsFadeAnim, {
                toValue: 1,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        } else {
            actionsFadeAnim.setValue(0);
        }
    }, [showFooterActions, actionsFadeAnim]);

    useEffect(() => {
        if (userToggledThinkingRef.current) return;
        if (isActivelyThinking) {
            setShowThinking(true);
        } else if (msg.text && msg.text.length > 0) {
            setShowThinking(false);
        }
    }, [isActivelyThinking, msg.text]);

    useEffect(() => {
        if (!showShimmer) {
            thinkPulse.setValue(0);
            return undefined;
        }
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(thinkPulse, {
                    toValue: 1,
                    duration: 750,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(thinkPulse, {
                    toValue: 0,
                    duration: 750,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [showShimmer, thinkPulse]);

    const thinkScale = thinkPulse.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.09],
    });

    return (
        <View style={styles.assistantRow}>
            <View style={styles.assistantHeader}>
                <Image
                    source={msg.streaming ? RIVO_THINKING_LOGO : RIVO_LOGO}
                    style={msg.streaming ? styles.assistantLogoThinking : styles.assistantLogo}
                    resizeMode="contain"
                />
                {msg.toolUsed ? (
                    <View
                        style={[
                            styles.toolUsedPill,
                            {
                                backgroundColor: isDark
                                    ? 'rgba(255, 255, 255, 0.06)'
                                    : 'rgba(15, 23, 42, 0.045)',
                                borderColor: isDark
                                    ? 'rgba(255, 255, 255, 0.12)'
                                    : 'rgba(15, 23, 42, 0.1)',
                            },
                        ]}
                    >
                        {msg.toolUsed.kind === 'image' || msg.toolUsed.kind === 'imagegen' ? (
                            <Image
                                source={HF_LOGO}
                                style={styles.toolUsedIcon}
                                resizeMode="contain"
                            />
                        ) : (
                            <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M6.5 2.5h7.8L19.5 7.7v11.8a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z"
                                    fill="#0B84FF"
                                />
                                <Path
                                    d="M14.3 2.5v5.2h5.2z"
                                    fill="#90CBFF"
                                />
                            </Svg>
                        )}
                        <Text style={[styles.toolUsedText, { color: textPrimary }]}>
                            {msg.toolUsed.name}
                        </Text>
                    </View>
                ) : null}
            </View>

            {(showShimmer || (msg.streaming && msg.toolUsed && Boolean(msg.statusText))) ? (
                <View style={styles.assistantStatusLine}>
                    <ShimmerText
                        text={msg.statusText || 'Thinking...'}
                        color={mutedColor}
                        highlightColor={textPrimary}
                    />
                </View>
            ) : null}

            {hasThinking ? (
                <View
                    style={[
                        styles.thoughtAccordionContainer,
                        !showThinking && styles.thoughtAccordionCollapsed,
                        {
                            backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7',
                            borderColor: isDark
                                ? 'rgba(255, 255, 255, 0.1)'
                                : 'rgba(60, 60, 67, 0.12)',
                        },
                    ]}
                >
                    <Pressable
                        onPress={() => {
                            userToggledThinkingRef.current = true;
                            triggerHaptic('tap');
                            setShowThinking((prev) => !prev);
                        }}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.thoughtAccordionHeader}
                    >
                        <View style={styles.thoughtAccordionHeaderLeft}>
                            <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.7.5 1 1.3 1 2.1V17h6v-.2c0-.8.3-1.6 1-2.1A7 7 0 0 0 12 2z"
                                    fill="none"
                                    stroke={isActivelyThinking ? textPrimary : mutedColor}
                                    strokeWidth={isActivelyThinking ? 2.1 : 1.9}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                            {isActivelyThinking ? (
                                <ShimmerText
                                    text="Thinking..."
                                    color={mutedColor}
                                    highlightColor={textPrimary}
                                />
                            ) : (
                                <Text style={[styles.thoughtAccordionLabel, { color: mutedColor }]}>
                                    {msg.thoughtMs
                                        ? `Thought for ${(msg.thoughtMs / 1000).toFixed(1).replace(/\.0$/, '')}s`
                                        : 'Thought for a moment'}
                                </Text>
                            )}
                        </View>
                        <Svg
                            width={14}
                            height={14}
                            viewBox="0 0 24 24"
                            accessible={false}
                            style={{
                                transform: [{ rotate: showThinking ? '180deg' : '0deg' }],
                            }}
                        >
                            <Path
                                d="M6 9l6 6 6-6"
                                fill="none"
                                stroke={isActivelyThinking ? textPrimary : mutedColor}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                    </Pressable>
                    {showThinking ? (
                        <View
                            style={[
                                styles.thoughtAccordionBody,
                                {
                                    borderTopColor: isDark
                                        ? 'rgba(255, 255, 255, 0.06)'
                                        : 'rgba(15, 23, 42, 0.07)',
                                    backgroundColor: isDark
                                        ? 'rgba(0, 0, 0, 0.25)'
                                        : 'rgba(15, 23, 42, 0.025)',
                                },
                            ]}
                        >
                            <ScrollView
                                ref={thoughtScrollRef}
                                nestedScrollEnabled
                                showsVerticalScrollIndicator
                                style={styles.thoughtAccordionScroll}
                                contentContainerStyle={styles.thoughtAccordionScrollContent}
                                onContentSizeChange={() => {
                                    if (isActivelyThinking) {
                                        thoughtScrollRef.current?.scrollToEnd({ animated: false });
                                    }
                                }}
                            >
                                <Text
                                    selectable
                                    style={[
                                        styles.thoughtAccordionText,
                                        { color: isDark ? '#A1A1A6' : '#475569' },
                                    ]}
                                >
                                    {smoothedThinking}
                                </Text>
                            </ScrollView>
                        </View>
                    ) : null}
                </View>
            ) : null}

            {(msg.imageGen || msg.generatedImage) ? (
                <ImageGenCard
                    imageGen={msg.imageGen}
                    generatedImage={msg.generatedImage}
                    streaming={msg.streaming}
                    isDark={isDark}
                    textPrimary={textPrimary}
                    mutedColor={mutedColor}
                />
            ) : null}

            {smoothedText ? (
                <View style={styles.assistantBody}>
                    {renderFormattedText(
                        smoothedText,
                        textPrimary,
                        isDark,
                        msg.id,
                        Boolean(msg.streaming),
                        isQuizMessage,
                    )}
                </View>
            ) : msg.streaming && isQuizMessage ? (
                <View style={styles.assistantBody}>
                    <QuizBuildingCard questionNumber={1} isDark={isDark} />
                </View>
            ) : null}

            {showFooterActions ? (
                <Animated.View style={[styles.assistantActions, { opacity: actionsFadeAnim }]}>
                    {msg.text ? (
                        <>
                            <Pressable
                                onPress={() => {
                                    triggerHaptic('tap');
                                    copyToClipboard(msg.text);
                                }}
                                hitSlop={8}
                                accessibilityLabel="Copy response"
                                style={styles.assistantActionBtn}
                            >
                                <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                    <Rect
                                        x={9}
                                        y={9}
                                        width={13}
                                        height={13}
                                        rx={2}
                                        fill="none"
                                        stroke={mutedColor}
                                        strokeWidth={1.7}
                                    />
                                    <Path
                                        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                                        fill="none"
                                        stroke={mutedColor}
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                            <Pressable
                                onPress={() => {
                                    triggerHaptic('tap');
                                    Share.share({ message: msg.text }).catch(() => { });
                                }}
                                hitSlop={8}
                                accessibilityLabel="Share response"
                                style={styles.assistantActionBtn}
                            >
                                <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"
                                        fill="none"
                                        stroke={mutedColor}
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                            {rivoSpeech && !isQuizMessage ? (
                                <Pressable
                                    onPress={() => onSpeak(msg)}
                                    hitSlop={8}
                                    accessibilityRole="button"
                                    accessibilityLabel={isSpeaking ? 'Stop reading response' : 'Read response aloud'}
                                    style={styles.assistantActionBtn}
                                >
                                    {isPlayingSpeech ? (
                                        <SpeakingWaveform color={accentBlue} />
                                    ) : (
                                        <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                            {isSpeaking ? (
                                                <Rect x={6} y={6} width={12} height={12} rx={2} fill={accentBlue} />
                                            ) : (
                                                <Path
                                                    d="M3 9v6h4l5 4V5L7 9H3zm13-1a5.5 5.5 0 0 1 0 8m3-11a9.5 9.5 0 0 1 0 14"
                                                    fill="none"
                                                    stroke={mutedColor}
                                                    strokeWidth={1.7}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            )}
                                        </Svg>
                                    )}
                                </Pressable>
                            ) : null}
                        </>
                    ) : null}
                    {msg.interrupted ? (
                        <Text style={[styles.interruptedText, { color: '#F59E0B' }]}>
                            Chat interrupted
                        </Text>
                    ) : null}
                    {msg.elapsedMs ? (
                        <Text style={[styles.elapsedText, { color: mutedColor }]}>
                            {`${(msg.elapsedMs / 1000).toFixed(1)}s`}
                        </Text>
                    ) : null}
                    {(() => {
                        const tok =
                            msg.tokensUsed && msg.tokensUsed > 0
                                ? msg.tokensUsed
                                : !msg.streaming && (msg.text || msg.thinking)
                                    ? estimateTokens(msg.text || '') + estimateTokens(msg.thinking || '')
                                    : 0;
                        if (!tok) return null;
                        return (
                            <Text style={[styles.elapsedText, { color: mutedColor }]}>
                                {`${formatTokenCount(tok)} tok`}
                            </Text>
                        );
                    })()}
                </Animated.View>
            ) : null}
        </View>
    );
});

type ChatMode = 'Instant' | 'Thinking';

interface SelectableChatModel {
    summary?: string;
    id: string;
    name: string;
    params?: string;
    logo: ImageSourcePropType;
}

const CHAT_STORAGE_KEY = 'rivo_downloaded_chat_models_v2';
const CHAT_ACTIVE_KEY = 'rivo_selected_chat_model';
const CHAT_CUSTOM_KEY = '@rivo_imported_chat_models_v1';
const SAVED_CHATS_KEY = '@rivo_saved_chats_v1';
const HF_LOGO = require('../assets/hugging-face.png');
const DROPDOWN_ROW_HEIGHT = 68;

interface SavedChatSession {
    id: string;
    title: string;
    titleLocked?: boolean;
    updatedAt: number;
    messages: ChatMessage[];
    pinned?: boolean;
}

function formatChatMenuDate(timestamp: number): string {
    const d = new Date(timestamp);
    const datePart = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
    const timePart = formatTime12h(timestamp);
    return `${datePart}, ${timePart}`;
}

function deriveChatTitle(msgs: ChatMessage[]): string {
    const cleanText = (s: string) =>
        s
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/[#*_`~>|[\]()]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

    const firstReply = msgs.find((m) => m.role === 'assistant' && !m.streaming && m.text.trim().length > 0);
    if (firstReply) {
        const heading = firstReply.text.match(/^#{1,3}\s+([^\n]+)/m)?.[1];
        const source = cleanText(heading || firstReply.text.split(/[.!?\n]/)[0] || '');
        const words = source
            .split(' ')
            .filter((w) => w.length > 1 && !/^(the|and|for|with|that|this|here|sure|yes|hello|hi|hey|i|am|is|are|a|an|to|of|in|on)$/i.test(w))
            .slice(0, 4);
        if (words.length >= 2) {
            return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        }
    }

    return 'New chat';
}

function TactilePillButton({
    onPress,
    disabled,
    accessibilityLabel,
    isDark,
    radius,
    rippleColor,
    fullWidth,
    horizontalPadding = 0,
    style,
    children,
}: {
    onPress: () => void;
    disabled?: boolean;
    accessibilityLabel: string;
    isDark: boolean;
    radius: number;
    rippleColor?: string;
    fullWidth?: boolean;
    horizontalPadding?: number;
    style?: StyleProp<ViewStyle>;
    children: React.ReactNode;
}) {
    const pressScale = useRef(new Animated.Value(1)).current;
    const pressOverlay = useRef(new Animated.Value(0)).current;

    const animatePress = (down: boolean) => {
        Animated.parallel([
            Animated.spring(pressScale, {
                toValue: down ? 0.96 : 1,
                speed: 40,
                bounciness: 0,
                useNativeDriver: true,
            }),
            Animated.timing(pressOverlay, {
                toValue: down ? 1 : 0,
                duration: down ? 90 : 160,
                useNativeDriver: true,
            }),
        ]).start();
    };

    const defaultRipple = isDark
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)';

    return (
        <Animated.View
            style={{
                transform: [{ scale: pressScale }],
                alignSelf: fullWidth ? 'stretch' : 'flex-start',
            }}
        >
            <View style={[style, { borderRadius: radius, overflow: 'hidden' }]}>
                <Pressable
                    onPress={() => {
                        triggerHaptic('tap');
                        onPress();
                    }}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={accessibilityLabel}
                    onPressIn={() => animatePress(true)}
                    onPressOut={() => animatePress(false)}
                    android_ripple={{ color: rippleColor ?? defaultRipple }}
                    style={[styles.pillPressableFill, horizontalPadding > 0 && { paddingHorizontal: horizontalPadding }]}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[
                            StyleSheet.absoluteFill,
                            {
                                backgroundColor: Platform.OS === 'android'
                                    ? 'transparent'
                                    : isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                opacity: pressOverlay,
                            },
                        ]}
                    />
                    {children}
                </Pressable>
            </View>
        </Animated.View>
    );
}

export default function ChatPage({
    user,
    profile,
    isActive = true,
    onSignOut,
}: ChatPageProps) {
    const insets = useSafeAreaInsets();
    const systemIsDark = useColorScheme() === 'dark';
    const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
    const isDark =
        appSettings.appearance === 'dark'
            ? true
            : appSettings.appearance === 'light'
                ? false
                : systemIsDark;

    const [input, setInput] = useState('');
    const [mode, setMode] = useState<ChatMode>('Instant');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [savedChats, setSavedChats] = useState<SavedChatSession[]>([]);
    const [activeChatId, setActiveChatId] = useState<string | null>(null);
    const [speakingId, setSpeakingId] = useState<string | null>(null);
    const [isPlayingSpeech, setIsPlayingSpeech] = useState(false);
    const speechRequest = useRef({ serial: 0, messageId: null as string | null });
    const [voiceListening, setVoiceListening] = useState(false);
    const [voiceBarMounted, setVoiceBarMounted] = useState(false);
    const [voiceSeconds, setVoiceSeconds] = useState(0);
    const voiceListeningRef = useRef(false);
    const voiceCancelledRef = useRef(false);
    const voiceTranscriptRef = useRef('');
    const voiceAnim = useRef(new Animated.Value(0)).current;
    const latestRmsRef = useRef(0.15);
    const lastRmsAtRef = useRef(0);
    const composerWhisperRef = useRef(false);
    const composerWhisperPathRef = useRef('');
    const eqLevelsRef = useRef<number[]>(Array.from({ length: 22 }, () => 0.16));
    const eqBars = useRef(Array.from({ length: 22 }, () => new Animated.Value(0.16))).current;

    const rivoVoiceInput = useMemo(
        () =>
            Platform.OS === 'android'
                ? (NativeModules.RivoVoiceInput as {
                    startListening: () => Promise<boolean>;
                    stopListening: () => Promise<boolean>;
                    cancelListening: () => Promise<boolean>;
                    startCallListening?: () => Promise<boolean>;
                    pauseCallListening?: () => Promise<boolean>;
                    stopCallListening?: () => Promise<boolean>;
                    setCallSilentMode?: (enabled: boolean) => void;
                } | undefined)
                : undefined,
        [],
    );

    const animateVoiceBar = useCallback((open: boolean) => {
        LayoutAnimation.configureNext(
            LayoutAnimation.create(
                open ? 220 : 200,
                LayoutAnimation.Types.easeInEaseOut,
                LayoutAnimation.Properties.opacity,
            ),
        );
        if (open) {
            setVoiceBarMounted(true);
        }
        Animated.timing(voiceAnim, {
            toValue: open ? 1 : 0,
            duration: open ? 220 : 200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start(({ finished }) => {
            if (finished && !open) {
                setVoiceBarMounted(false);
            }
        });
    }, [voiceAnim]);

    const finishVoiceListening = useCallback((commitTranscript: boolean) => {
        if (!voiceListeningRef.current) return;
        voiceListeningRef.current = false;
        setVoiceListening(false);
        animateVoiceBar(false);
        const spoken = voiceTranscriptRef.current.trim();
        voiceTranscriptRef.current = '';
        if (commitTranscript && spoken) {
            setInput((prev) => {
                const base = prev.trim();
                return base ? `${base} ${spoken}` : spoken;
            });
            setTimeout(() => inputRef.current?.focus(), 160);
        }
    }, [animateVoiceBar]);

    const startVoiceListening = useCallback(async () => {
        if (voiceListeningRef.current) return;
        if (!rivoVoiceInput && !rivoAudioVad) {
            Alert.alert('Voice input', 'Update the Android build to use live speech input.');
            return;
        }
        try {
            const granted = await PermissionsAndroid.request(
                PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
                {
                    title: 'Microphone access',
                    message: 'Allow Rivo AI to listen to your voice for dictation.',
                    buttonPositive: 'Allow',
                    buttonNegative: 'Not now',
                },
            );
            if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
                return;
            }
            Keyboard.dismiss();
            triggerHaptic('tap');
            voiceCancelledRef.current = false;
            voiceTranscriptRef.current = '';
            eqLevelsRef.current = Array.from({ length: 22 }, () => 0.16);
            eqBars.forEach((b) => b.setValue(0.16));
            setVoiceSeconds(0);
            voiceListeningRef.current = true;
            setVoiceListening(true);
            animateVoiceBar(true);

            if (rivoAudioVad?.beginManualCapture) {
                const stt = await checkSttModelDownloaded();
                if (stt.exists && stt.filePath) {
                    composerWhisperRef.current = true;
                    composerWhisperPathRef.current = stt.filePath;
                    await rivoAudioVad.beginManualCapture();
                    ensureWhisperReady(stt.filePath).catch(() => { });
                    return;
                }
            }
            composerWhisperRef.current = false;
            await rivoVoiceInput?.startListening();
        } catch (err) {
            composerWhisperRef.current = false;
            voiceListeningRef.current = false;
            setVoiceListening(false);
            animateVoiceBar(false);
            Alert.alert(
                'Voice input',
                err instanceof Error ? err.message : 'Unable to start speech recognition.',
            );
        }
    }, [animateVoiceBar, eqBars, rivoVoiceInput]);

    const stopVoiceListening = useCallback(() => {
        if (!voiceListeningRef.current) return;
        triggerHaptic('tap');
        voiceCancelledRef.current = false;
        if (composerWhisperRef.current && rivoAudioVad?.endManualCapture) {
            const modelPath = composerWhisperPathRef.current;
            composerWhisperRef.current = false;
            rivoAudioVad
                .endManualCapture()
                .then(async (res) => {
                    await rivoAudioVad?.stop().catch(() => { });
                    if (res?.path && modelPath && !voiceCancelledRef.current) {
                        try {
                            const text = await transcribeUtteranceFile(res.path, modelPath);
                            if (text && !voiceCancelledRef.current) {
                                voiceTranscriptRef.current = text;
                            }
                        } catch {
                        }
                    }
                    if (voiceListeningRef.current) {
                        finishVoiceListening(!voiceCancelledRef.current);
                    }
                })
                .catch(() => {
                    rivoAudioVad?.stop().catch(() => { });
                    if (voiceListeningRef.current) {
                        finishVoiceListening(false);
                    }
                });
            return;
        }
        rivoVoiceInput?.stopListening().catch(() => { });
        setTimeout(() => {
            if (voiceListeningRef.current) {
                finishVoiceListening(true);
            }
        }, 450);
    }, [finishVoiceListening, rivoVoiceInput]);

    const cancelVoiceListening = useCallback(() => {
        if (!voiceListeningRef.current) return;
        triggerHaptic('tap');
        voiceCancelledRef.current = true;
        voiceTranscriptRef.current = '';
        if (composerWhisperRef.current) {
            composerWhisperRef.current = false;
            rivoAudioVad?.cancelManualCapture?.().catch(() => { });
            rivoAudioVad?.stop().catch(() => { });
        } else {
            rivoVoiceInput?.cancelListening().catch(() => { });
        }
        finishVoiceListening(false);
    }, [finishVoiceListening, rivoVoiceInput]);

    useEffect(() => {
        if (!voiceListening) return undefined;
        const timer = setInterval(() => {
            setVoiceSeconds((s) => s + 1);
        }, 1000);
        const idleDecayTimer = setInterval(() => {
            if (!voiceListeningRef.current) return;
            if (Date.now() - lastRmsAtRef.current < 160) return;
            const next = [...eqLevelsRef.current.slice(1), 0.14];
            eqLevelsRef.current = next;
            next.forEach((val, idx) => {
                Animated.timing(eqBars[idx], {
                    toValue: val,
                    duration: 80,
                    useNativeDriver: true,
                }).start();
            });
        }, 90);
        const rmsSub = DeviceEventEmitter.addListener('rivoVoiceRms', (payload?: { rms?: number }) => {
            if (!voiceListeningRef.current) return;
            lastRmsAtRef.current = Date.now();
            const raw = typeof payload?.rms === 'number' ? payload.rms : 0.15;
            const level = Math.min(1, Math.max(0.14, raw));
            latestRmsRef.current = level;
            const next = [...eqLevelsRef.current.slice(1), level];
            eqLevelsRef.current = next;
            next.forEach((val, idx) => {
                Animated.timing(eqBars[idx], {
                    toValue: val,
                    duration: 55,
                    useNativeDriver: true,
                }).start();
            });
        });
        const resSub = DeviceEventEmitter.addListener(
            'rivoVoiceResult',
            (payload?: { text?: string; isFinal?: boolean }) => {
                if (composerWhisperRef.current) return;
                if (!voiceListeningRef.current || voiceCancelledRef.current) return;
                const text = (payload?.text || '').trim();
                if (text) {
                    voiceTranscriptRef.current = text;
                }
                if (payload?.isFinal) {
                    finishVoiceListening(true);
                }
            },
        );
        const errSub = DeviceEventEmitter.addListener('rivoVoiceError', () => {
            if (composerWhisperRef.current) return;
            if (!voiceListeningRef.current) return;
            finishVoiceListening(!voiceCancelledRef.current);
        });
        return () => {
            clearInterval(timer);
            clearInterval(idleDecayTimer);
            rmsSub.remove();
            resSub.remove();
            errSub.remove();
        };
    }, [eqBars, finishVoiceListening, voiceListening]);

    const stopReplySpeech = useCallback(() => {
        speechRequest.current = { serial: speechRequest.current.serial + 1, messageId: null };
        stopSystemVoice();
        setSpeakingId(null);
        setIsPlayingSpeech(false);
    }, []);

    useEffect(() => {
        stopReplySpeech();
        return () => {
            speechRequest.current = { serial: speechRequest.current.serial + 1, messageId: null };
            stopSystemVoice();
        };
    }, [activeChatId, stopReplySpeech]);

    useEffect(() => {
        const subscription = DeviceEventEmitter.addListener(
            'RivoSpeechPlayback',
            ({ serial, playing }: { serial: number; playing: boolean }) => {
                if (speechRequest.current.serial === serial && speechRequest.current.messageId) {
                    setIsPlayingSpeech(playing);
                    if (!playing) {
                        speechRequest.current = { serial, messageId: null };
                        setSpeakingId(null);
                    }
                }
            },
        );
        return () => subscription.remove();
    }, []);

    const handleSpeakReply = useCallback(async (message: ChatMessage) => {
        if (!rivoSpeech || Object.keys(ongoingTasksRef.current).length > 0) return;
        if (speechRequest.current.messageId === message.id) {
            stopReplySpeech();
            return;
        }
        const text = message.text.trim();
        if (!text) return;
        const serial = speechRequest.current.serial + 1;
        speechRequest.current = { serial, messageId: message.id };
        setSpeakingId(message.id);
        setIsPlayingSpeech(false);
        triggerHaptic('tap');
        try {
            await speakWithSystemVoice(text, serial, appSettings.voiceSpeed);
        } catch (error) {
            if (speechRequest.current.serial === serial) {
                speechRequest.current = { serial, messageId: null };
                setSpeakingId(null);
                setIsPlayingSpeech(false);
                Alert.alert('Read aloud', error instanceof Error ? error.message : 'The voice could not play this reply.');
            }
        }
    }, [appSettings.voiceSpeed, stopReplySpeech]);
    const activeChatIdRef = useRef<string | null>(null);
    activeChatIdRef.current = activeChatId;
    const [ongoingTasks, setOngoingTasks] = useState<
        Record<string, { label: string; kind: 'chat' | 'vision' | 'imagegen' }>
    >({});
    const ongoingTasksRef = useRef(ongoingTasks);
    ongoingTasksRef.current = ongoingTasks;
    const [isGenerating, setIsGenerating] = useState(false);
    const [lastReplyHeight, setLastReplyHeight] = useState(0);
    const [showScrollDown, setShowScrollDown] = useState(false);
    const scrollBtnAnim = useRef(new Animated.Value(0)).current;
    const showScrollDownRef = useRef(false);
    const [keyboardOverlap, setKeyboardOverlap] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [drawerSearch, setDrawerSearch] = useState('');
    const [chatMenuId, setChatMenuId] = useState<string | null>(null);
    const [suggestionSeed, setSuggestionSeed] = useState(() =>
        Math.floor(Math.random() * 10000),
    );
    const [chatMenuAnchor, setChatMenuAnchor] = useState<{ top: number; left: number }>({
        top: 180,
        left: 26,
    });
    const chatMenuAnim = useRef(new Animated.Value(0)).current;
    const chatMenuClosingRef = useRef(false);
    const [modeMenuOpen, setModeMenuOpen] = useState(false);
    const modeMenuAnim = useRef(new Animated.Value(0)).current;
    const modeMenuClosingRef = useRef(false);

    const toggleModeMenu = useCallback(
        (open: boolean) => {
            if (open) {
                modeMenuClosingRef.current = false;
                setModeMenuOpen(true);
                modeMenuAnim.stopAnimation();
                Animated.spring(modeMenuAnim, {
                    toValue: 1,
                    stiffness: 420,
                    damping: 32,
                    mass: 0.72,
                    useNativeDriver: true,
                }).start();
                return;
            }
            if (!modeMenuOpen || modeMenuClosingRef.current) return;
            modeMenuClosingRef.current = true;
            modeMenuAnim.stopAnimation();
            Animated.timing(modeMenuAnim, {
                toValue: 0,
                duration: 155,
                easing: Easing.bezier(0.25, 1, 0.5, 1),
                useNativeDriver: true,
            }).start(({ finished }) => {
                modeMenuClosingRef.current = false;
                if (finished) {
                    setModeMenuOpen(false);
                }
            });
        },
        [modeMenuAnim, modeMenuOpen],
    );
    const [renameTarget, setRenameTarget] = useState<SavedChatSession | null>(null);
    const [renameDraft, setRenameDraft] = useState('');
    const [accountOpen, setAccountOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const demoMediaItems = useMemo(() => buildDemoMediaItems(100), []);
    const [usageSheetOpen, setUsageSheetOpen] = useState(false);
    const [appMediaSheetOpen, setAppMediaSheetOpen] = useState(false);
    const [mediaFilterTab, setMediaFilterTab] = useState<'all' | 'generated' | 'used'>('all');
    const [mediaTabsWidth, setMediaTabsWidth] = useState(0);
    const mediaTabAnim = useRef(new Animated.Value(0)).current;
    const mediaGridAnim = useRef(new Animated.Value(1)).current;
    const handleSelectMediaTab = useCallback(
        (nextTab: 'all' | 'generated' | 'used') => {
            if (nextTab === mediaFilterTab) return;
            triggerHaptic('tap');
            const targetIdx = nextTab === 'all' ? 0 : nextTab === 'generated' ? 1 : 2;
            setMediaFilterTab(nextTab);
            Animated.spring(mediaTabAnim, {
                toValue: targetIdx,
                stiffness: 340,
                damping: 26,
                mass: 0.85,
                useNativeDriver: true,
            }).start();
            mediaGridAnim.stopAnimation();
            mediaGridAnim.setValue(0);
            Animated.timing(mediaGridAnim, {
                toValue: 1,
                duration: 240,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: true,
            }).start();
        },
        [mediaFilterTab, mediaTabAnim, mediaGridAnim],
    );
    const [selectedUsageDay, setSelectedUsageDay] = useState<{ key: string; tokens: number } | null>(null);
    const [tokenUsage, setTokenUsage] = useState<TokenUsageRecord>(createEmptyTokenUsage);
    const tokenUsageRef = useRef<TokenUsageRecord>(tokenUsage);
    tokenUsageRef.current = tokenUsage;

    useEffect(() => {
        loadTokenUsage()
            .then((loaded) => {
                tokenUsageRef.current = loaded;
                setTokenUsage(loaded);
            })
            .catch(() => { });
    }, []);

    const trackTokens = useCallback((kind: TokenUsageKind, tokens: number) => {
        if (tokens <= 0) return;
        recordTokenUsage(tokenUsageRef.current, { kind, tokens })
            .then((updated) => {
                tokenUsageRef.current = updated;
                setTokenUsage(updated);
            })
            .catch(() => { });
    }, []);

    useEffect(() => {
        AsyncStorage.getItem(APP_SETTINGS_KEY)
            .then((raw) => {
                if (!raw) return;
                const parsed = JSON.parse(raw) as Partial<AppSettings>;
                setAppSettings((prev) => ({ ...prev, ...parsed }));
            })
            .catch(() => { });
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            syncRivoNotifications({
                enabled: appSettings.notificationsEnabled,
                profile,
                recentTopics: savedChats.slice(0, 6).map((c) => c.title),
                intervalMinutes: appSettings.notificationIntervalMin ?? 240,
            }).catch(() => { });
        }, 2000);
        return () => clearTimeout(timer);
    }, [appSettings.notificationsEnabled, appSettings.notificationIntervalMin, profile, savedChats.length]);

    const openChatMenu = useCallback(
        (id: string, anchor?: { top: number; left: number }) => {
            chatMenuClosingRef.current = false;
            const winH = Dimensions.get('window').height;
            const minTop = insets.top + 16;
            const maxTop = Math.max(minTop, winH - insets.bottom - 220);
            const rawTop = anchor?.top ?? minTop + 120;
            const clampedTop = Math.min(Math.max(rawTop, minTop), maxTop);
            setChatMenuAnchor({
                top: clampedTop,
                left: anchor?.left ?? insets.left + 26,
            });
            setChatMenuId(id);
            chatMenuAnim.setValue(0);
            Animated.spring(chatMenuAnim, {
                toValue: 1,
                stiffness: 360,
                damping: 26,
                mass: 0.8,
                useNativeDriver: true,
            }).start();
        },
        [chatMenuAnim, insets.bottom, insets.left, insets.top],
    );

    const closeChatMenu = useCallback(
        (afterClose?: () => void) => {
            if (!chatMenuId || chatMenuClosingRef.current) {
                afterClose?.();
                return;
            }
            chatMenuClosingRef.current = true;
            Animated.timing(chatMenuAnim, {
                toValue: 0,
                duration: 160,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }).start(() => {
                chatMenuClosingRef.current = false;
                setChatMenuId(null);
                afterClose?.();
            });
        },
        [chatMenuId, chatMenuAnim],
    );
    const [modelsOpen, setModelsOpen] = useState(false);
    const [contextSheetOpen, setContextSheetOpen] = useState(false);
    const [isCompacting, setIsCompacting] = useState(false);
    const [activeDownloader, setActiveDownloader] = useState<ModelSuiteType | null>(null);
    const [signingOut, setSigningOut] = useState(false);
    const [chatModels, setChatModels] = useState<SelectableChatModel[]>([]);
    const [activeChatModelId, setActiveChatModelId] = useState<string | null>(null);
    const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
    const [modelSearch, setModelSearch] = useState('');
    const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
    const headerMoreClosingRef = useRef(false);
    const headerMoreAnim = useRef(new Animated.Value(0)).current;
    const headerModeAnim = useRef(new Animated.Value(0)).current;
    const SUPPORTS_HEADER_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
    const [mediaSheetOpen, setMediaSheetOpen] = useState(false);
    const [recentMedia, setRecentMedia] = useState<MediaAttachment[]>([]);
    const [pendingAttachments, setPendingAttachments] = useState<MediaAttachment[]>([]);

    const containerRef = useRef<View>(null);
    const scrollRef = useRef<ScrollView>(null);
    const inputRef = useRef<TextInput>(null);
    const lastSentUserMsgIdRef = useRef<string | null>(null);
    const latestUserBubbleLayoutRef = useRef<{ y: number; height: number } | null>(null);
    const scrollAfterSendRef = useRef(false);
    const userScrolledUpRef = useRef(false);
    const isUserDraggingRef = useRef(false);
    const dragResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastScrollYRef = useRef(0);
    const lastScrollDirRef = useRef<'up' | 'down' | 'none'>('none');
    const lastLayoutHRef = useRef(0);
    const programmaticScrollUntilRef = useRef(0);
    const currentSpacerHeightRef = useRef(0);
    const lastContentHeightRef = useRef(0);
    const lastScrollContentHRef = useRef(0);
    const lastShrinkAtRef = useRef(0);
    const lastAutoScrollAtRef = useRef(0);
    const prevIsGeneratingRef = useRef(false);
    const lastStreamEndAtRef = useRef(0);
    const cancelledChatIdsRef = useRef<Set<string>>(new Set());
    const modalOpenRef = useRef(false);
    const closeModelRef = useRef<(() => void) | null>(null);
    const closeDownloadingRef = useRef<(() => void) | null>(null);
    const downloaderViewingRef = useRef(false);
    const downloaderDownloadingRef = useRef(false);
    const logoFloat = useRef(new Animated.Value(0)).current;
    const sendMorph = useRef(new Animated.Value(0)).current;
    const dropdownAnim = useRef(new Animated.Value(0)).current;
    const drawerAnim = useRef(new Animated.Value(0)).current;
    const keyboardShiftAnim = useRef(new Animated.Value(0)).current;
    const menuOpenRef = useRef(false);
    const drawerWidthRef = useRef(Math.min(316, Math.round(Dimensions.get('window').width * 0.8)));

    const loadChatModels = useCallback(async () => {
        try {
            const [idsRaw, activeRaw, customRaw] = await Promise.all([
                AsyncStorage.getItem(CHAT_STORAGE_KEY),
                AsyncStorage.getItem(CHAT_ACTIVE_KEY),
                AsyncStorage.getItem(CHAT_CUSTOM_KEY),
            ]);
            let ids: string[] = [];
            if (idsRaw) {
                try {
                    const parsed = JSON.parse(idsRaw);
                    if (Array.isArray(parsed)) {
                        ids = parsed.filter((x): x is string => typeof x === 'string');
                    }
                } catch {
                    ids = [];
                }
            }
            let customs: Array<{ id: string; name?: string; params?: string }> = [];
            if (customRaw) {
                try {
                    const parsed = JSON.parse(customRaw);
                    if (Array.isArray(parsed)) {
                        customs = parsed;
                    }
                } catch {
                    customs = [];
                }
            }
            const list: SelectableChatModel[] = ids.map((id) => {
                const known = CHAT_MODELS.find((m) => m.id === id);
                const custom = customs.find((c) => c.id === id);
                return {
                    id,
                    name: known?.name || custom?.name || id,
                    params: known?.params || custom?.params,
                    logo: known?.logo || HF_LOGO,
                    summary: known?.summary,
                };
            });
            setChatModels(list);
            setActiveChatModelId(activeRaw && ids.includes(activeRaw) ? activeRaw : list[0]?.id ?? null);
        } catch {
        }
    }, []);

    useEffect(() => {
        loadChatModels();
    }, [loadChatModels, isActive, modelsOpen, activeDownloader]);

    useEffect(() => {
        modalOpenRef.current =
            menuOpen ||
            accountOpen ||
            settingsOpen ||
            modelsOpen ||
            modelDropdownOpen ||
            mediaSheetOpen ||
            contextSheetOpen ||
            usageSheetOpen ||
            appMediaSheetOpen ||
            Boolean(renameTarget) ||
            Boolean(chatMenuId) ||
            activeDownloader !== null;
    }, [
        menuOpen,
        accountOpen,
        settingsOpen,
        modelsOpen,
        modelDropdownOpen,
        mediaSheetOpen,
        contextSheetOpen,
        usageSheetOpen,
        appMediaSheetOpen,
        renameTarget,
        chatMenuId,
        activeDownloader,
    ]);

    useEffect(() => {
        if (
            !isActive ||
            menuOpen ||
            accountOpen ||
            settingsOpen ||
            modelsOpen ||
            modelDropdownOpen ||
            mediaSheetOpen ||
            contextSheetOpen ||
            usageSheetOpen ||
            appMediaSheetOpen ||
            Boolean(renameTarget) ||
            Boolean(chatMenuId) ||
            activeDownloader !== null
        ) {
            return undefined;
        }
        const timer = setTimeout(() => {
            inputRef.current?.focus();
        }, 280);
        return () => clearTimeout(timer);
    }, [
        isActive,
        menuOpen,
        accountOpen,
        settingsOpen,
        modelsOpen,
        modelDropdownOpen,
        mediaSheetOpen,
        contextSheetOpen,
        usageSheetOpen,
        appMediaSheetOpen,
        renameTarget,
        chatMenuId,
        activeDownloader,
    ]);

    const animateDrawer = useCallback((open: boolean) => {
        menuOpenRef.current = open;
        setMenuOpen(open);
        if (open) {
            Keyboard.dismiss();
            setModelDropdownOpen(false);
        } else {
            chatMenuClosingRef.current = false;
            setChatMenuId(null);
            chatMenuAnim.setValue(0);
        }
        Animated.spring(drawerAnim, {
            toValue: open ? 1 : 0,
            tension: 88,
            friction: 13,
            overshootClamping: true,
            useNativeDriver: true,
        }).start();
    }, [drawerAnim]);

    const drawerPanResponder = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (_evt, g) => {
                if (modalOpenRef.current && !menuOpenRef.current) return false;
                if (!menuOpenRef.current) {
                    return g.dx > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4;
                }
                return g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3;
            },
            onPanResponderGrant: () => {
                drawerAnim.stopAnimation();
                Keyboard.dismiss();
            },
            onPanResponderMove: (_evt, g) => {
                const width = drawerWidthRef.current || 300;
                const base = menuOpenRef.current ? 1 : 0;
                const next = Math.max(0, Math.min(1, base + g.dx / width));
                drawerAnim.setValue(next);
            },
            onPanResponderRelease: (_evt, g) => {
                const width = drawerWidthRef.current || 300;
                const base = menuOpenRef.current ? 1 : 0;
                const progress = Math.max(0, Math.min(1, base + g.dx / width));
                const shouldOpen = menuOpenRef.current
                    ? progress >= 0.72 && g.vx > -0.35
                    : progress > 0.24 || g.vx > 0.35;
                animateDrawer(shouldOpen);
            },
            onPanResponderTerminate: (_evt, g) => {
                const width = drawerWidthRef.current || 300;
                const base = menuOpenRef.current ? 1 : 0;
                const progress = Math.max(0, Math.min(1, base + g.dx / width));
                animateDrawer(progress >= 0.5);
            },
        }),
    ).current;

    useEffect(() => {
        if (Platform.OS !== 'android' || !menuOpen) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            animateDrawer(false);
            return true;
        });
        return () => sub.remove();
    }, [menuOpen, animateDrawer]);

    useEffect(() => {
        if (!modelDropdownOpen) return undefined;
        setModelSearch('');
        dropdownAnim.setValue(0);
        Animated.timing(dropdownAnim, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
        if (Platform.OS !== 'android') return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            setModelDropdownOpen(false);
            return true;
        });
        return () => sub.remove();
    }, [modelDropdownOpen, dropdownAnim]);

    useEffect(() => {
        const sub = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active' && isActive && !modalOpenRef.current) {
                setTimeout(() => {
                    inputRef.current?.focus();
                }, 180);
            }
        });
        return () => sub.remove();
    }, [isActive]);

    useEffect(() => {
        if (Platform.OS !== 'android' || !activeDownloader) return undefined;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (downloaderDownloadingRef.current && closeDownloadingRef.current) {
                closeDownloadingRef.current();
                return true;
            }
            if (downloaderViewingRef.current && closeModelRef.current) {
                closeModelRef.current();
                return true;
            }
            setActiveDownloader(null);
            loadChatModels();
            return true;
        });
        return () => sub.remove();
    }, [activeDownloader, loadChatModels]);

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(logoFloat, {
                    toValue: 1,
                    duration: 2400,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(logoFloat, {
                    toValue: 0,
                    duration: 2400,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [logoFloat]);

    useEffect(() => {
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const animateKeyboard = (toValue: number, duration: number) => {
            Animated.timing(keyboardShiftAnim, {
                toValue,
                duration,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        };
        const showSub = Keyboard.addListener(showEvent, (event) => {
            const keyboardTop = event.endCoordinates?.screenY;
            const keyboardHeight = event.endCoordinates?.height ?? 0;
            if (!containerRef.current || typeof keyboardTop !== 'number') {
                const next = Math.max(0, keyboardHeight - insets.bottom);
                setKeyboardOverlap(next);
                animateKeyboard(next, Platform.OS === 'ios' ? event.duration || 250 : 230);
                return;
            }
            containerRef.current.measureInWindow((_x, y, _w, h) => {
                const containerBottom = y + h;
                const overlap = Math.max(0, containerBottom - keyboardTop);
                const next = overlap > 0 ? Math.max(0, overlap - insets.bottom) : 0;
                setKeyboardOverlap(next);
                animateKeyboard(next, Platform.OS === 'ios' ? event.duration || 250 : 230);
            });
        });
        const hideSub = Keyboard.addListener(hideEvent, (event) => {
            setKeyboardOverlap(0);
            animateKeyboard(0, Platform.OS === 'ios' ? event.duration || 220 : 190);
        });
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [insets.bottom, keyboardShiftAnim]);

    const composerTranslateY = Animated.multiply(keyboardShiftAnim, -1);
    const logoScale = logoFloat.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.045],
    });

    const hasText = input.trim().length > 0;
    const displayName = profile?.name || user?.displayName || 'Rivo User';
    const photoUrl = profile?.['profile-photo'] || user?.photoURL || '';

    useEffect(() => {
        Animated.timing(sendMorph, {
            toValue: hasText ? 1 : 0,
            duration: 210,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [hasText, sendMorph]);

    const waveformOpacity = sendMorph.interpolate({
        inputRange: [0, 0.6, 1],
        outputRange: [1, 0.2, 0],
    });
    const waveformScale = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.65],
    });
    const waveformRotate = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '-18deg'],
    });
    const sendOpacity = sendMorph.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.35, 1],
    });
    const sendScale = sendMorph.interpolate({
        inputRange: [0, 0.75, 1],
        outputRange: [1.28, 0.97, 1],
    });
    const sendRotate = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: ['18deg', '0deg'],
    });
    const logoOpacity = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0],
    });
    const logoTypingScale = sendMorph.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.84],
    });

    if (prevIsGeneratingRef.current && !isGenerating) {
        lastStreamEndAtRef.current = Date.now();
    }
    prevIsGeneratingRef.current = isGenerating;
    const activeWindowHeight = Dimensions.get('window').height;
    const currentSpacerHeight = isGenerating
        ? Math.max(0, Math.round(activeWindowHeight * 0.62) - lastReplyHeight)
        : 0;
    currentSpacerHeightRef.current = currentSpacerHeight;

    const updateScrollDownVisibility = useCallback(
        (shouldShow: boolean) => {
            if (shouldShow === showScrollDownRef.current) return;
            showScrollDownRef.current = shouldShow;
            setShowScrollDown(shouldShow);
            Animated.timing(scrollBtnAnim, {
                toValue: shouldShow ? 1 : 0,
                duration: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start();
        },
        [scrollBtnAnim],
    );

    const handleChatScroll = (event: {
        nativeEvent: {
            contentOffset: { y: number };
            contentSize: { height: number };
            layoutMeasurement: { height: number };
        };
    }) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const y = Math.max(0, contentOffset.y);
        const viewportH = layoutMeasurement.height;
        const spacerH = currentSpacerHeightRef.current;
        const realContentH = Math.max(0, contentSize.height - spacerH);
        const maxRealOffset = Math.max(0, realContentH - viewportH);
        const effectiveDistanceFromBottom = Math.max(0, maxRealOffset - y);
        const prevY = lastScrollYRef.current;
        const scrolledUpDelta = prevY - y;
        const layoutStable =
            lastLayoutHRef.current <= 0 ||
            Math.abs(viewportH - lastLayoutHRef.current) < 4;
        const prevScrollContentH = lastScrollContentHRef.current;
        const sizeShrank =
            (prevScrollContentH > 0 && contentSize.height < prevScrollContentH - 4) ||
            Date.now() < lastShrinkAtRef.current;
        const isProgrammatic = Date.now() < programmaticScrollUntilRef.current;

        lastLayoutHRef.current = viewportH;
        lastScrollYRef.current = y;
        if (contentSize.height > 0) {
            lastScrollContentHRef.current = contentSize.height;
        }
        if (contentSize.height > 0 && lastContentHeightRef.current <= 0) {
            lastContentHeightRef.current = contentSize.height;
        }

        if (scrolledUpDelta > 2) {
            lastScrollDirRef.current = 'up';
        } else if (scrolledUpDelta < -2) {
            lastScrollDirRef.current = 'down';
        }

        const isManualInput = Platform.OS === 'web' || isUserDraggingRef.current;
        if (!isProgrammatic && layoutStable && !sizeShrank) {
            if ((scrolledUpDelta > 2 && isManualInput) || (isUserDraggingRef.current && effectiveDistanceFromBottom > 24)) {
                userScrolledUpRef.current = true;
                scrollAfterSendRef.current = false;
            } else if (
                userScrolledUpRef.current &&
                effectiveDistanceFromBottom <= 24 &&
                lastScrollDirRef.current === 'down'
            ) {
                userScrolledUpRef.current = false;
            }
        } else if (scrolledUpDelta > 2 && layoutStable && !sizeShrank && isUserDraggingRef.current) {
            userScrolledUpRef.current = true;
            scrollAfterSendRef.current = false;
        }

        const shouldShow =
            effectiveDistanceFromBottom > 120 &&
            realContentH > viewportH + 100;
        updateScrollDownVisibility(shouldShow);
    };

    const handleScrollToBottom = () => {
        triggerHaptic('tap');
        userScrolledUpRef.current = false;
        scrollAfterSendRef.current = false;
        lastScrollDirRef.current = 'down';
        updateScrollDownVisibility(false);
        programmaticScrollUntilRef.current = Date.now() + 450;
        if (currentSpacerHeightRef.current > 0 && lastContentHeightRef.current > 0 && lastLayoutHRef.current > 0) {
            const targetY = Math.max(
                0,
                lastContentHeightRef.current - currentSpacerHeightRef.current - lastLayoutHRef.current,
            );
            scrollRef.current?.scrollTo({ y: targetY, animated: true });
        } else {
            scrollRef.current?.scrollToEnd({ animated: true });
        }
    };

    const handleMessageFeedback = useCallback((id: string, vote: 'up' | 'down') => {
        triggerHaptic('select');
        setMessages((prev) =>
            prev.map((m) =>
                m.id === id
                    ? { ...m, feedback: m.feedback === vote ? undefined : vote }
                    : m,
            ),
        );
    }, []);

    const handleSend = async (overrideText?: string) => {
        const trimmed = (typeof overrideText === 'string' ? overrideText : input).trim();
        const sentAttachments = pendingAttachments.slice(0, 3);
        if ((!trimmed && sentAttachments.length === 0) || isGenerating || Object.keys(ongoingTasksRef.current).length > 0) return;
        const wantImageGen = sentAttachments.length === 0 && isImageGenQuery(trimmed);
        const wantQuiz = sentAttachments.length === 0 && !wantImageGen && isQuizQuery(trimmed);
        const imageSubject = wantImageGen ? extractImageSubject(trimmed) : '';
        const initialEtaSec = wantImageGen ? estimateImageGenSeconds(IMAGEGEN_DEFAULT_STEPS) : 0;
        const targetModel = activeChatModel ?? {
            id: 'qwen-3.5-0.8b',
            name: 'Qwen 3.5 0.8B',
        };
        const toolMeta = sentAttachments.length > 0
            ? getToolLabelForAttachments(sentAttachments)
            : null;
        const now = Date.now();
        const userMsg: ChatMessage = {
            id: `${now}-u`,
            role: 'user',
            text: trimmed || (sentAttachments.length === 1 ? `Attached ${sentAttachments[0].name}` : `Attached ${sentAttachments.length} files`),
            finishedAt: now,
            attachments: sentAttachments.length > 0 ? sentAttachments : undefined,
        };
        const assistantId = `${now}-a`;
        const targetChatId = activeChatId || `chat-${now}`;
        const isStartingNewChat = !activeChatId;
        activeChatIdRef.current = targetChatId;
        cancelledChatIdsRef.current.delete(targetChatId);
        const isTargetCancelled = () => cancelledChatIdsRef.current.has(targetChatId);
        if (isStartingNewChat) {
            setActiveChatId(targetChatId);
        }
        const assistantPlaceholder: ChatMessage = {
            id: assistantId,
            role: 'assistant',
            text: '',
            thinking: '',
            phase: 'processing',
            isQuiz: wantQuiz,
            statusText: wantImageGen
                ? `Analyzing prompt with ${targetModel.name}...`
                : wantQuiz
                    ? 'Creating quiz...'
                    : toolMeta
                        ? `Loading ${toolMeta.toolName}...`
                        : mode === 'Thinking'
                            ? 'Analyzing prompt...'
                            : 'Reading prompt...',
            streaming: true,
            toolUsed: toolMeta ? { name: toolMeta.toolName, kind: toolMeta.kind } : undefined,
        };
        const seedMessages = [...messages, userMsg, assistantPlaceholder];
        const taskKind: 'chat' | 'vision' | 'imagegen' = toolMeta?.kind === 'image'
            ? 'vision'
            : 'chat';
        const initialTaskLabel = wantImageGen
            ? 'Analyzing'
            : taskKind === 'vision'
                ? 'Reading'
                : 'Running';
        setOngoingTasks((prev) => ({
            ...prev,
            [targetChatId]: { label: initialTaskLabel, kind: taskKind },
        }));
        const isFirstPromptOfChat = messages.length === 0;
        setSavedChats((prev) => {
            const existing = prev.find((c) => c.id === targetChatId);
            const title = existing?.title || deriveChatTitle(seedMessages);
            const others = prev.filter((c) => c.id !== targetChatId);
            const next = [
                {
                    id: targetChatId,
                    title,
                    titleLocked: existing?.titleLocked,
                    updatedAt: now,
                    messages: seedMessages,
                    pinned: existing?.pinned,
                },
                ...others,
            ].slice(0, 40);
            AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
            return next;
        });

        const applyChatUpdate = (
            updater: (prev: ChatMessage[]) => ChatMessage[],
            persist = false,
        ) => {
            if (activeChatIdRef.current === targetChatId) {
                setMessages(updater);
            }
            if (persist || activeChatIdRef.current !== targetChatId) {
                setSavedChats((prev) => {
                    const idx = prev.findIndex((c) => c.id === targetChatId);
                    if (idx === -1) return prev;
                    const target = prev[idx];
                    const updatedMessages = updater(target.messages);
                    const next = [...prev];
                    const nextTitle =
                        !target.titleLocked && target.title === 'New chat' && persist
                            ? deriveChatTitle(updatedMessages)
                            : target.title;
                    next[idx] = {
                        ...target,
                        title: nextTitle,
                        updatedAt: Date.now(),
                        messages: updatedMessages,
                    };
                    if (persist) {
                        AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
                    }
                    return next;
                });
            }
        };

        const finishTask = () => {
            cancelledChatIdsRef.current.delete(targetChatId);
            setOngoingTasks((prev) => {
                const next = { ...prev };
                delete next[targetChatId];
                return next;
            });
            if (activeChatIdRef.current === targetChatId) {
                setIsGenerating(false);
            }
        };
        const updateSessionAiTitle = (
            targetSessionId: string,
            titleHistory: Array<{ role: 'user' | 'assistant'; text: string }>,
        ) => {
            generateChatTitle(titleHistory, targetModel.id, targetModel.name)
                .then((aiTitle) => {
                    if (!aiTitle) return;
                    setSavedChats((prev) => {
                        const next = prev.map((c) =>
                            c.id === targetSessionId && !c.titleLocked
                                ? { ...c, title: aiTitle, titleLocked: true }
                                : c,
                        );
                        AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
                        return next;
                    });
                })
                .catch(() => { });
        };

        let attachmentNote = '';
        if (sentAttachments.length > 0) {
            const mediaLib = NativeModules.RivoMediaLibrary as
                | { extractTextFromFile?: (uri: string, maxChars: number) => Promise<string> }
                | undefined;
            const docSections: string[] = [];
            for (let idx = 0; idx < sentAttachments.length; idx += 1) {
                const att = sentAttachments[idx];
                const meta = `#${idx + 1} ${att.name} (${att.kind}${att.sizeLabel ? `, ${att.sizeLabel}` : ''})`;
                if ((att.kind === 'pdf' || att.kind === 'file') && att.uri && mediaLib?.extractTextFromFile) {
                    let extracted = '';
                    try {
                        extracted = (await mediaLib.extractTextFromFile(att.uri, 8000)) || '';
                    } catch {
                        extracted = '';
                    }
                    if (extracted.trim().length > 0) {
                        docSections.push(`${meta}\nExtracted content:\n"""\n${extracted.trim()}\n"""`);
                    } else {
                        docSections.push(`${meta}\n[No readable text layer found — likely a scanned image PDF. Do not guess or invent document contents.]`);
                    }
                } else {
                    docSections.push(meta);
                }
            }
            attachmentNote = `\n[Tool ${toolMeta?.toolName} scanned ${sentAttachments.length} attachment(s):\n${docSections.join('\n\n')}\nAnswer strictly from the extracted text above. If no text could be extracted, honestly inform the user.]`;
        }
        const nextHistory = [...messages, userMsg].map((m, idx, arr) => ({
            role: m.role,
            text: idx === arr.length - 1 ? `${m.text}${attachmentNote}` : m.text,
        }));

        if (sentAttachments.length > 0) {
            setTimeout(() => {
                Promise.all(
                    sentAttachments.map((item) =>
                        item.kind === 'image'
                            ? persistMediaToAppCache(item, 'used')
                            : Promise.resolve(item),
                    ),
                )
                    .then((enriched) => cacheMediaAttachments(enriched))
                    .then((updated) => setRecentMedia(updated))
                    .catch(() => { });
            }, 0);
        }

        lastSentUserMsgIdRef.current = userMsg.id;
        latestUserBubbleLayoutRef.current = null;
        scrollAfterSendRef.current = true;
        userScrolledUpRef.current = false;
        lastScrollDirRef.current = 'none';
        programmaticScrollUntilRef.current = Date.now() + 900;
        lastContentHeightRef.current = 0;
        lastScrollContentHRef.current = 0;
        lastShrinkAtRef.current = Date.now() + 700;
        showScrollDownRef.current = false;
        setShowScrollDown(false);
        scrollBtnAnim.setValue(0);
        setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
        setInput('');
        setPendingAttachments([]);
        setLastReplyHeight(0);
        triggerHaptic('send');
        Keyboard.dismiss();
        setIsGenerating(true);
        stopSystemVoice();

        if (sentAttachments.length === 0 && !wantImageGen && isQuizProgressQuery(trimmed)) {
            const text = await getQuizProgressReply(messages);
            const interrupted = isTargetCancelled();
            applyChatUpdate(
                (prev) => prev.map((m) => m.id === assistantId
                    ? { ...m, text: interrupted ? '' : text, statusText: '', streaming: false, interrupted, finishedAt: Date.now() }
                    : m),
                true,
            );
            finishTask();
            if (!interrupted) triggerHaptic('done');
            return;
        }

        const updateAssistantStatus = (statusText: string) => {
            applyChatUpdate((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, statusText } : m)),
            );
        };
        const yieldFrame = (ms: number) =>
            new Promise<void>((resolve) => setTimeout(resolve, ms));

        if (isFirstPromptOfChat && trimmed.length > 0 && !wantImageGen && sentAttachments.length === 0) {
            try {
                const firstTitle = await generateChatTitle(
                    [{ role: 'user', text: trimmed }],
                    targetModel.id,
                    targetModel.name,
                );
                if (firstTitle) {
                    setSavedChats((prev) => {
                        const next = prev.map((c) =>
                            c.id === targetChatId && !c.titleLocked
                                ? { ...c, title: firstTitle, titleLocked: true }
                                : c,
                        );
                        AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
                        return next;
                    });
                }
            } catch {
            }
        }

        if (sentAttachments.length > 0) {
            await yieldFrame(180);
            for (let i = 0; i < sentAttachments.length; i += 1) {
                if (isTargetCancelled()) break;
                const item = sentAttachments[i];
                const label = item.kind === 'image' ? 'image' : item.kind === 'pdf' ? 'PDF' : 'file';
                updateAssistantStatus(
                    sentAttachments.length > 1
                        ? `Scanning ${i + 1}/${sentAttachments.length}...`
                        : `Scanning ${label}...`,
                );
                await yieldFrame(260);
                if (isTargetCancelled()) break;
                updateAssistantStatus(
                    sentAttachments.length > 1
                        ? `Scanned ${i + 1}/${sentAttachments.length}`
                        : `Scanned ${label}`,
                );
                await yieldFrame(120);
            }
            if (!isTargetCancelled()) {
                updateAssistantStatus('Reading...');
            }
        } else {
            await yieldFrame(16);
        }
        if (wantImageGen && !isTargetCancelled()) {
            const genStart = Date.now();
            try {
                const promptAnalysis = await refineImagePromptWithChatModel({
                    rawPrompt: trimmed,
                    modelId: targetModel.id,
                    modelName: targetModel.name,
                    onStatus: (status) => updateAssistantStatus(status),
                    onToken: (partial) => {
                        applyChatUpdate((prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          phase: 'thinking',
                                          statusText: 'Analyzing prompt...',
                                          thinking: partial,
                                      }
                                    : m,
                            ),
                        );
                    },
                    isCancelled: isTargetCancelled,
                });

                if (isTargetCancelled()) {
                    const finishedAt = Date.now();
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          text: '',
                                          statusText: '',
                                          streaming: false,
                                          interrupted: true,
                                          elapsedMs: finishedAt - genStart,
                                          finishedAt,
                                      }
                                    : m,
                            ),
                        true,
                    );
                    return;
                }

                const analysisDurationMs = Math.max(400, Date.now() - genStart);
                if (promptAnalysis.analyzed) {
                    trackTokens(
                        'chat',
                        estimateTokens(trimmed) + estimateTokens(promptAnalysis.refinedPrompt),
                    );
                }

                setOngoingTasks((prev) => ({
                    ...prev,
                    [targetChatId]: {
                        label: 'Loading',
                        kind: 'imagegen',
                    },
                }));
                applyChatUpdate((prev) =>
                    prev.map((m) =>
                        m.id === assistantId
                            ? {
                                  ...m,
                                  phase: 'generating',
                                  statusText: 'Loading Image Generator...',
                                  thoughtMs: promptAnalysis.analyzed ? analysisDurationMs : undefined,
                                  thinking: promptAnalysis.analyzed
                                      ? `Prompt description:\n${promptAnalysis.refinedPrompt}`
                                      : '',
                                  toolUsed: { name: 'Image Generator', kind: 'imagegen' },
                              }
                            : m,
                    ),
                );
                await yieldFrame(260);
                if (isTargetCancelled()) {
                    const finishedAt = Date.now();
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          text: '',
                                          statusText: '',
                                          streaming: false,
                                          interrupted: true,
                                          elapsedMs: finishedAt - genStart,
                                          finishedAt,
                                      }
                                    : m,
                            ),
                        true,
                    );
                    return;
                }

                setOngoingTasks((prev) => ({
                    ...prev,
                    [targetChatId]: {
                        label: `0/${IMAGEGEN_DEFAULT_STEPS}`,
                        kind: 'imagegen',
                    },
                }));
                applyChatUpdate((prev) =>
                    prev.map((m) =>
                        m.id === assistantId
                            ? {
                                  ...m,
                                  statusText: `Generating ${imageSubject} image`,
                                  imageGen: {
                                      subject: imageSubject,
                                      step: 0,
                                      totalSteps: IMAGEGEN_DEFAULT_STEPS,
                                      etaSec: initialEtaSec,
                                      progress: 4,
                                  },
                              }
                            : m,
                    ),
                );
                await yieldFrame(40);

                const imgResult = await generateLocalImage({
                    prompt: promptAnalysis.refinedPrompt,
                    steps: IMAGEGEN_DEFAULT_STEPS,
                    isCancelled: isTargetCancelled,
                    onProgress: (ev) => {
                        setOngoingTasks((prev) => ({
                            ...prev,
                            [targetChatId]: {
                                label: `${ev.step}/${ev.totalSteps}`,
                                kind: 'imagegen',
                            },
                        }));
                        applyChatUpdate((prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          statusText: `Generating ${imageSubject} image`,
                                          imageGen: {
                                              subject: imageSubject,
                                              step: ev.step,
                                              totalSteps: ev.totalSteps,
                                              etaSec: ev.etaSec,
                                              progress: ev.progress,
                                              previewUri: ev.previewUri,
                                          },
                                      }
                                    : m,
                            ),
                        );
                    },
                });
                const finishedAt = Date.now();
                if (imgResult.ok && imgResult.uri) {
                    const imageGenTokens =
                        estimateTokens(promptAnalysis.refinedPrompt) + imgResult.steps * 16;
                    trackTokens('imagegen', imageGenTokens);
                    persistMediaToAppCache(
                        {
                            id: `gen-${finishedAt}-${Math.random().toString(36).slice(2, 7)}`,
                            kind: 'image',
                            name: imageSubject || 'Generated image',
                            uri: imgResult.uri,
                            mimeType: 'image/png',
                            addedAt: finishedAt,
                            source: 'generated',
                        },
                        'generated',
                    )
                        .then((cachedItem) => cacheMediaAttachments([cachedItem]))
                        .then((updated) => setRecentMedia(updated))
                        .catch(() => { });
                    const doneMessageText = promptAnalysis.analyzed
                        ? `Here is your image of **${imageSubject}**.\n\n**Description:** ${promptAnalysis.refinedPrompt}`
                        : `Here is your image of **${imageSubject}**. Want to refine it further?`;
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          text: doneMessageText,
                                          generatedImage: imgResult.uri,
                                          statusText: '',
                                          streaming: false,
                                          elapsedMs: imgResult.elapsedMs,
                                          tokensUsed: imageGenTokens,
                                          finishedAt,
                                          imageGen: {
                                              subject: imageSubject,
                                              step: imgResult.steps,
                                              totalSteps: imgResult.steps,
                                              etaSec: 0,
                                              progress: 100,
                                          },
                                      }
                                    : m,
                            ),
                        true,
                    );
                    updateSessionAiTitle(targetChatId, [
                        ...nextHistory,
                        {
                            role: 'assistant',
                            text: `Generated image of ${imageSubject}`,
                        },
                    ]);
                } else {
                    const interrupted = imgResult.errorCode === 'cancelled';
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          text: interrupted
                                              ? ''
                                              : `> [!WARNING] ${imgResult.errorMessage || 'Image generation failed.'}`,
                                          statusText: '',
                                          streaming: false,
                                          interrupted,
                                          elapsedMs: finishedAt - genStart,
                                          finishedAt,
                                          imageGen: {
                                              subject: imageSubject,
                                              step: m.imageGen?.step ?? 0,
                                              totalSteps: imgResult.steps,
                                              etaSec: 0,
                                              progress: 0,
                                              errorCode: imgResult.errorCode,
                                          },
                                      }
                                    : m,
                            ),
                        true,
                    );
                }
            } finally {
                finishTask();
                triggerHaptic('done');
            }
            return;
        }
        const hasImageAttachments = sentAttachments.some((a) => a.kind === 'image');
        if (hasImageAttachments && !isTargetCancelled()) {
            const genStart = Date.now();
            const imageItems = sentAttachments.filter((a) => a.kind === 'image');
            const imageUris = imageItems.map((a) => a.uri).filter((u): u is string => Boolean(u));
            const visionBundle = await getVisionModelBundle();
            if (visionBundle && imageUris.length > 0) {
                try {
                    const visionFinal = await generateVisionReply({
                        imageUris,
                        prompt: trimmed || 'Describe what is shown in these images.',
                        profile,
                        onUpdate: (update) => {
                            applyChatUpdate((prev) =>
                                prev.map((m) =>
                                    m.id === assistantId
                                        ? {
                                            ...m,
                                            phase: update.phase,
                                            statusText: update.statusText,
                                            text: update.content,
                                        }
                                        : m,
                                ),
                            );
                        },
                    });
                    const totalMs = Date.now() - genStart;
                    const visionTokens =
                        estimateTokens(trimmed) + imageUris.length * 256 + estimateTokens(visionFinal.content);
                    trackTokens('vision', visionTokens);
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                        ...m,
                                        text: visionFinal.content,
                                        statusText: '',
                                        elapsedMs: totalMs,
                                        tokensUsed: visionTokens,
                                        finishedAt: Date.now(),
                                        interrupted: isTargetCancelled(),
                                        streaming: false,
                                    }
                                    : m,
                            ),
                        true,
                    );
                    if (visionFinal.content.trim()) {
                        updateSessionAiTitle(targetChatId, [
                            ...nextHistory,
                            { role: 'assistant', text: visionFinal.content },
                        ]);
                    }
                } catch (err) {
                    const errMsg =
                        err instanceof Error
                            ? err.message
                            : 'Unable to analyze attached image(s) on this device.';
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                        ...m,
                                        text: `> [!WARNING] Image Reader failed — ${errMsg}`,
                                        statusText: '',
                                        elapsedMs: Date.now() - genStart,
                                        finishedAt: Date.now(),
                                        streaming: false,
                                    }
                                    : m,
                            ),
                        true,
                    );
                } finally {
                    finishTask();
                    triggerHaptic('done');
                }
                return;
            }
            const listLines = imageItems
                .map((item, idx) => `- **Image ${idx + 1}:** \`${item.name}\`${item.sizeLabel ? ` (${item.sizeLabel})` : ''}`)
                .join('\n');
            const otherItems = sentAttachments.filter((a) => a.kind !== 'image');
            const otherLines = otherItems.length > 0
                ? `\n${otherItems.map((item, idx) => `- **File ${idx + 1}:** \`${item.name}\`${item.sizeLabel ? ` (${item.sizeLabel})` : ''}`).join('\n')}`
                : '';
            const reply = [
                `I received **${sentAttachments.length}** attached ${sentAttachments.length === 1 ? 'file' : 'files'}:`,
                '',
                `${listLines}${otherLines}`,
                '',
                '> [!NOTE] **On-device Vision Not Active** — The current chat model is text-only, so I cannot inspect pixels inside photos yet. To analyze images offline, download **Qwen3-VL 2B Instruct** in **Models → Vision**.',
            ].join('\n');
            const totalMs = Date.now() - genStart;
            applyChatUpdate(
                (prev) =>
                    prev.map((m) =>
                        m.id === assistantId
                            ? {
                                ...m,
                                text: reply,
                                statusText: '',
                                elapsedMs: totalMs,
                                finishedAt: Date.now(),
                                streaming: false,
                            }
                            : m,
                    ),
                true,
            );
            finishTask();
            triggerHaptic('done');
            return;
        }
        const scrollToUserPrompt = (y: number, height: number) => {
            const headerBottom = insets.top + 108;
            const maxVisiblePromptHeight = Math.min(
                280,
                Math.round(Dimensions.get('window').height * 0.32),
            );
            const targetY =
                height > maxVisiblePromptHeight
                    ? y + height - maxVisiblePromptHeight - headerBottom
                    : y - headerBottom;
            programmaticScrollUntilRef.current = Date.now() + 450;
            scrollRef.current?.scrollTo({
                y: Math.max(0, targetY),
                animated: true,
            });
        };
        const tryScrollToNewTurn = (attempt: number) => {
            if (!scrollAfterSendRef.current) return;
            const settled = latestUserBubbleLayoutRef.current;
            if (settled) {
                scrollAfterSendRef.current = false;
                scrollToUserPrompt(settled.y, settled.height);
                return;
            }
            if (attempt < 8) {
                setTimeout(() => tryScrollToNewTurn(attempt + 1), 65);
            } else {
                scrollAfterSendRef.current = false;
                if (!userScrolledUpRef.current && !isUserDraggingRef.current) {
                    programmaticScrollUntilRef.current = Date.now() + 450;
                    scrollRef.current?.scrollToEnd({ animated: true });
                }
            }
        };
        setTimeout(() => tryScrollToNewTurn(0), 50);

        let effectiveHistory = nextHistory;
        const preSendStats = getContextStats(
            targetModel.id,
            targetModel.name,
            mode,
            nextHistory,
        );
        const olderMsgs = messages.slice(0, -2);
        const olderTokens = olderMsgs.reduce((sum, m) => sum + estimateTokens(m.text), 0);
        const alreadyCompacted =
            messages.length <= 4 && Boolean(messages[0]?.isCompactBanner);
        if (
            preSendStats.percent >= 80 &&
            messages.length >= 4 &&
            olderTokens >= 180 &&
            !alreadyCompacted &&
            !isTargetCancelled()
        ) {
            if (activeChatIdRef.current === targetChatId) {
                setIsCompacting(true);
            }
            applyChatUpdate((prev) =>
                prev.map((m) =>
                    m.id === assistantId
                        ? { ...m, statusText: 'Compacting context...' }
                        : m,
                ),
            );
            try {
                const summary = await compactChatHistory(
                    messages.map((m) => ({ role: m.role, text: m.text })),
                    targetModel.id,
                    targetModel.name,
                );
                if (isTargetCancelled()) {
                    const finishedAt = Date.now();
                    applyChatUpdate(
                        (prev) =>
                            prev.map((m) =>
                                m.id === assistantId
                                    ? {
                                          ...m,
                                          text: '',
                                          statusText: '',
                                          streaming: false,
                                          interrupted: true,
                                          elapsedMs: finishedAt - now,
                                          finishedAt,
                                      }
                                    : m,
                            ),
                        true,
                    );
                    finishTask();
                    return;
                }
                if (summary) {
                    const summaryTurn: ChatMessage = {
                        id: `ctx-${now}`,
                        role: 'assistant',
                        text: summary,
                        isCompactBanner: true,
                    };
                    const kept = messages.slice(-2);
                    const compactedMessages = [
                        summaryTurn,
                        ...kept,
                        userMsg,
                        {
                            ...assistantPlaceholder,
                            statusText: wantQuiz
                                ? 'Creating quiz...'
                                : mode === 'Thinking'
                                    ? 'Analyzing prompt...'
                                    : 'Reading prompt...',
                        },
                    ];
                    applyChatUpdate(() => compactedMessages, true);
                    lastSentUserMsgIdRef.current = userMsg.id;
                    latestUserBubbleLayoutRef.current = null;
                    scrollAfterSendRef.current = true;
                    userScrolledUpRef.current = false;
                    lastScrollDirRef.current = 'none';
                    lastScrollYRef.current = 0;
                    lastContentHeightRef.current = 0;
                    lastScrollContentHRef.current = 0;
                    lastShrinkAtRef.current = Date.now() + 800;
                    programmaticScrollUntilRef.current = Date.now() + 950;
                    showScrollDownRef.current = false;
                    setShowScrollDown(false);
                    scrollBtnAnim.setValue(0);
                    setTimeout(() => tryScrollToNewTurn(0), 65);
                    const lastHistoryTurn = nextHistory[nextHistory.length - 1];
                    effectiveHistory = [
                        { role: 'assistant', text: summary },
                        ...kept.map((m) => ({ role: m.role, text: m.text })),
                        lastHistoryTurn ?? { role: 'user', text: userMsg.text },
                    ];
                }
            } finally {
                setIsCompacting(false);
                applyChatUpdate((prev) =>
                    prev.map((m) =>
                        m.id === assistantId && m.statusText === 'Compacting context...'
                            ? {
                                  ...m,
                                  statusText: wantQuiz
                                      ? 'Creating quiz...'
                                      : mode === 'Thinking'
                                          ? 'Analyzing prompt...'
                                          : 'Reading prompt...',
                              }
                            : m,
                    ),
                );
            }
        }

        const sessionId = targetChatId;
        const genStart = Date.now();
        let thoughtStart: number | null = null;
        let thoughtDurationMs = 0;

        try {
            const final = await generateLocalReply({
                modelId: targetModel.id,
                modelName: targetModel.name,
                mode,
                history: effectiveHistory,
                profile,
                getQuizCards: wantQuiz ? (text) => {
                    const cards = new Map<string, string>();
                    for (const block of splitStreamingBlocks(text, false, true)) {
                        if (block.type !== 'quiz') continue;
                        const key = block.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
                        if (cards.has(key)) continue;
                        cards.set(key, [
                            ':::quiz',
                            `Q: ${block.question}`,
                            ...block.options.map((option) => `${option.label}) ${option.text}`),
                            `Answer: ${block.answer}`,
                            `Explanation: ${block.explanation}`,
                            ':::',
                        ].join('\n'));
                    }
                    return [...cards.values()];
                } : undefined,
                onUpdate: (update) => {
                    if (update.phase === 'thinking' && thoughtStart === null) {
                        thoughtStart = Date.now();
                    } else if (update.phase === 'generating' && thoughtStart !== null && thoughtDurationMs === 0) {
                        thoughtDurationMs = Date.now() - thoughtStart;
                    }
                    if (activeChatIdRef.current === targetChatId) {
                        setIsCompacting(
                            update.phase === 'processing' && /compact/i.test(update.statusText || ''),
                        );
                    }
                    applyChatUpdate((prev) =>
                        prev.map((m) =>
                            m.id === assistantId
                                ? {
                                    ...m,
                                    phase: update.phase,
                                    statusText: update.statusText,
                                    text: update.content,
                                    thinking: update.thinking,
                                }
                                : m,
                        ),
                    );
                },
            });
            const totalMs = Date.now() - genStart;
            const interrupted = isTargetCancelled();
            const finalReplyText = final.content || (interrupted ? '' : 'Done.');
            const chatTokens =
                estimateTokens(nextHistory.map((m) => m.text).join(' ')) +
                estimateTokens(finalReplyText) +
                estimateTokens(final.thinking || '');
            trackTokens('chat', chatTokens);
            applyChatUpdate(
                (prev) =>
                    prev.map((m) =>
                        m.id === assistantId
                            ? {
                                ...m,
                                text: finalReplyText,
                                statusText: '',
                                thinking: final.thinking || m.thinking,
                                thoughtMs: thoughtDurationMs > 0 ? thoughtDurationMs : undefined,
                                elapsedMs: totalMs,
                                tokensUsed: chatTokens,
                                finishedAt: Date.now(),
                                interrupted,
                                streaming: false,
                            }
                            : m,
                    ),
                true,
            );
            finishTask();
            triggerHaptic('done');
            if (
                !userScrolledUpRef.current &&
                !isUserDraggingRef.current &&
                currentSpacerHeightRef.current === 0 &&
                activeChatIdRef.current === targetChatId &&
                finalReplyText.length > 260
            ) {
                setTimeout(() => {
                    if (userScrolledUpRef.current || isUserDraggingRef.current) return;
                    programmaticScrollUntilRef.current = Date.now() + 450;
                    scrollRef.current?.scrollToEnd({ animated: true });
                }, 240);
            }
            const titleHistory = [
                ...nextHistory,
                { role: 'assistant' as const, text: finalReplyText },
            ];
            updateSessionAiTitle(sessionId, titleHistory);
        } catch (err) {
            const errMsg =
                err instanceof Error
                    ? err.message
                    : 'Unable to run local model on this device.';
            const needsNativeBuild = /null|undefined|NativeModules|initLlama|RNLlama/i.test(
                errMsg,
            );
            applyChatUpdate(
                (prev) =>
                    prev.map((m) =>
                        m.id === assistantId
                            ? {
                                ...m,
                                text: needsNativeBuild
                                    ? 'Local llama.cpp runtime was just added. Build & install the Android app once so native inference is linked.'
                                    : errMsg,
                                statusText: '',
                                streaming: false,
                            }
                            : m,
                    ),
                true,
            );
        } finally {
            setIsCompacting(false);
            finishTask();
            triggerHaptic('done');
        }
    };

    const handleSignOutPress = async () => {
        if (signingOut || !onSignOut) return;
        setSigningOut(true);
        try {
            await onSignOut();
            setAccountOpen(false);
            animateDrawer(false);
        } finally {
            setSigningOut(false);
        }
    };

    const activeChatModel = chatModels.find((m) => m.id === activeChatModelId) ?? chatModels[0] ?? null;
    const trimmedModelSearch = modelSearch.trim().toLowerCase();
    const filteredChatModels = trimmedModelSearch
        ? chatModels.filter(
            (m) =>
                m.name.toLowerCase().includes(trimmedModelSearch) ||
                m.id.toLowerCase().includes(trimmedModelSearch),
        )
        : chatModels;

    const contextStats = getContextStats(
        activeChatModel?.id ?? 'qwen-3.5-0.8b',
        activeChatModel?.name ?? 'Qwen 3.5 0.8B',
        mode,
        messages.map((m) => ({ role: m.role, text: m.text })),
    );
    const contextRingColor =
        contextStats.percent >= 85
            ? '#EF4444'
            : contextStats.percent >= 65
                ? '#F59E0B'
                : '#0088FF';

    const [voiceIntroVisible, setVoiceIntroVisible] = useState(false);
    const [voiceCallVisible, setVoiceCallVisible] = useState(false);
    const [voiceCallPhase, setVoiceCallPhase] = useState<VoiceCallPhase>('listening');
    const [voiceCallMuted, setVoiceCallMuted] = useState(false);
    const [voiceCallRms, setVoiceCallRms] = useState(0.2);
    const [voiceCaptions, setVoiceCaptions] = useState<VoiceCaptionItem[]>([]);
    const [voiceCallHint, setVoiceCallHint] = useState('');
    const [sttSheetVisible, setSttSheetVisible] = useState(false);
    const [sttDownloadStatus, setSttDownloadStatus] = useState('idle');
    const [sttDownloadProgress, setSttDownloadProgress] = useState(0);
    const [sttDownloadedMb, setSttDownloadedMb] = useState(0);
    const [sttTotalMb, setSttTotalMb] = useState(STT_MODEL.expectedBytes / (1024 * 1024));
    const [sttSpeedMbps, setSttSpeedMbps] = useState(0);
    const [sttDownloadError, setSttDownloadError] = useState('');
    const voiceCallActiveRef = useRef(false);
    const voiceCallMutedRef = useRef(false);
    const voiceCallPhaseRef = useRef<VoiceCallPhase>('listening');
    const voiceCallTurnSerialRef = useRef(0);
    const voiceCallSpeechSerialRef = useRef(0);
    const voiceCallResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const voiceCallHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const voiceCallHoldingRef = useRef(false);
    const sttModelPathRef = useRef('');
    const sttTranscribingRef = useRef(false);
    const sttPendingLaunchRef = useRef(false);
    const messagesRef = useRef(messages);
    messagesRef.current = messages;
    const voiceCallHoldMode = Boolean(rivoAudioVad?.beginManualCapture);

    const flashVoiceCallHint = useCallback((text: string, durationMs = 1900) => {
        if (voiceCallHintTimerRef.current) {
            clearTimeout(voiceCallHintTimerRef.current);
            voiceCallHintTimerRef.current = null;
        }
        setVoiceCallHint(text);
        if (text) {
            voiceCallHintTimerRef.current = setTimeout(() => {
                voiceCallHintTimerRef.current = null;
                setVoiceCallHint('');
            }, durationMs);
        }
    }, []);

    const clearVoiceCallResumeTimer = useCallback(() => {
        if (voiceCallResumeTimerRef.current) {
            clearTimeout(voiceCallResumeTimerRef.current);
            voiceCallResumeTimerRef.current = null;
        }
    }, []);

    const startCallRecognition = useCallback(() => {
        clearVoiceCallResumeTimer();
        if (!voiceCallActiveRef.current || voiceCallMutedRef.current) return;
        voiceCallPhaseRef.current = 'listening';
        setVoiceCallPhase('listening');
        if (voiceCallHoldMode && rivoAudioVad?.prepareManual) {
            rivoAudioVad.prepareManual().catch(() => { });
        } else if (rivoAudioVad) {
            rivoAudioVad.resume().catch(() => {
                rivoAudioVad?.start().catch(() => { });
            });
        } else if (rivoVoiceInput?.startCallListening) {
            rivoVoiceInput.startCallListening().catch(() => { });
        } else {
            rivoVoiceInput?.startListening().catch(() => { });
        }
    }, [clearVoiceCallResumeTimer, rivoVoiceInput, voiceCallHoldMode]);

    const pauseCallRecognition = useCallback((releaseMic: boolean) => {
        voiceCallHoldingRef.current = false;
        if (rivoAudioVad) {
            if (releaseMic) {
                rivoAudioVad.cancelManualCapture?.().catch(() => { });
                rivoAudioVad.stop().catch(() => { });
            } else if (voiceCallHoldMode) {
                rivoAudioVad.cancelManualCapture?.().catch(() => { });
            } else {
                rivoAudioVad.pause().catch(() => { });
            }
        } else if (releaseMic && rivoVoiceInput?.stopCallListening) {
            rivoVoiceInput.stopCallListening().catch(() => { });
        } else if (rivoVoiceInput?.pauseCallListening) {
            rivoVoiceInput.pauseCallListening().catch(() => { });
        } else {
            rivoVoiceInput?.cancelListening().catch(() => { });
        }
    }, [rivoVoiceInput, voiceCallHoldMode]);

    const scheduleCallRecognitionResume = useCallback((delayMs = 260) => {
        clearVoiceCallResumeTimer();
        if (!voiceCallActiveRef.current || voiceCallMutedRef.current) {
            if (voiceCallActiveRef.current) {
                voiceCallPhaseRef.current = 'muted';
                setVoiceCallPhase('muted');
            }
            return;
        }
        voiceCallResumeTimerRef.current = setTimeout(() => {
            voiceCallResumeTimerRef.current = null;
            if (
                voiceCallActiveRef.current &&
                !voiceCallMutedRef.current &&
                voiceCallPhaseRef.current !== 'thinking' &&
                voiceCallPhaseRef.current !== 'transcribing' &&
                voiceCallPhaseRef.current !== 'holding'
            ) {
                startCallRecognition();
            }
        }, delayMs);
    }, [clearVoiceCallResumeTimer, startCallRecognition]);

    const endLiveVoiceCall = useCallback(() => {
        clearVoiceCallResumeTimer();
        flashVoiceCallHint('', 0);
        voiceCallActiveRef.current = false;
        voiceCallMutedRef.current = false;
        voiceCallHoldingRef.current = false;
        sttTranscribingRef.current = false;
        voiceCallTurnSerialRef.current += 1;
        voiceCallSpeechSerialRef.current = 0;
        setVoiceCallVisible(false);
        setVoiceCallMuted(false);
        setVoiceCallPhase('listening');
        pauseCallRecognition(true);
        rivoVoiceInput?.setCallSilentMode?.(false);
        abortActiveTranscription().catch(() => { });
        stopReplySpeech();
        stopLocalGeneration();
        releaseWhisperContext().catch(() => { });
        rivoVoiceCallNative?.setMuted?.(false);
        rivoVoiceCallNative?.stopCall().catch(() => { });
        headerModeAnim.setValue(messagesRef.current.length > 0 ? 1 : 0);
    }, [clearVoiceCallResumeTimer, flashVoiceCallHint, headerModeAnim, pauseCallRecognition, rivoVoiceInput, stopReplySpeech]);

    const interruptVoiceCallAi = useCallback(() => {
        if (!voiceCallActiveRef.current) return;
        triggerHaptic('tap');
        clearVoiceCallResumeTimer();
        voiceCallTurnSerialRef.current += 1;
        voiceCallSpeechSerialRef.current = 0;
        sttTranscribingRef.current = false;
        voiceCallHoldingRef.current = false;
        abortActiveTranscription().catch(() => { });
        stopReplySpeech();
        stopLocalGeneration();
        rivoAudioVad?.cancelManualCapture?.().catch(() => { });
        flashVoiceCallHint('', 0);
        voiceCallPhaseRef.current = 'listening';
        setVoiceCallPhase('listening');
        if (voiceCallHoldMode && rivoAudioVad?.prepareManual) {
            rivoAudioVad.prepareManual().catch(() => { });
        }
    }, [clearVoiceCallResumeTimer, flashVoiceCallHint, stopReplySpeech, voiceCallHoldMode]);

    const handleVoiceCallTurn = useCallback(async (rawText: string) => {
        const clean = rawText.trim();
        if (!clean || !voiceCallActiveRef.current) return;

        clearVoiceCallResumeTimer();
        flashVoiceCallHint('', 0);
        const turnSerial = voiceCallTurnSerialRef.current + 1;
        voiceCallTurnSerialRef.current = turnSerial;
        voiceCallSpeechSerialRef.current = 0;
        pauseCallRecognition(false);
        stopReplySpeech();

        const userMsgId = `${Date.now()}_vc_u`;
        const userMsg: ChatMessage = {
            id: userMsgId,
            role: 'user',
            text: clean,
        };
        setMessages((prev) => [...prev, userMsg]);
        setVoiceCaptions((prev) => [...prev, { id: userMsgId, role: 'user', text: clean }]);

        voiceCallPhaseRef.current = 'thinking';
        setVoiceCallPhase('thinking');

        const targetModel = activeChatModel ?? {
            id: 'qwen-3.5-0.8b',
            name: 'Qwen 3.5 0.8B',
        };
        const priorTurns = messagesRef.current.slice(-12).map((m) => ({
            role: m.role,
            text: m.text,
        }));
        priorTurns.push({
            role: 'user' as const,
            text: `${clean}\n[Reply naturally and concisely for a live voice call.]`,
        });

        try {
            const startedAt = Date.now();
            const final = await generateLocalReply({
                modelId: targetModel.id,
                modelName: targetModel.name,
                mode: 'Instant',
                history: priorTurns,
                profile,
                onUpdate: () => { },
            });
            if (!voiceCallActiveRef.current || voiceCallTurnSerialRef.current !== turnSerial) {
                return;
            }
            const replyText = (final.content || '').trim() || 'I am listening.';
            const aiMsgId = `${Date.now()}_vc_a`;
            const aiMsg: ChatMessage = {
                id: aiMsgId,
                role: 'assistant',
                text: replyText,
                tokensUsed: estimateTokens(replyText),
                elapsedMs: Date.now() - startedAt,
            };
            setMessages((prev) => [...prev, aiMsg]);
            setVoiceCaptions((prev) => [...prev, { id: aiMsgId, role: 'assistant', text: replyText }]);

            voiceCallPhaseRef.current = 'speaking';
            setVoiceCallPhase('speaking');
            const speechSerial = speechRequest.current.serial + 1;
            speechRequest.current = { serial: speechSerial, messageId: aiMsgId };
            voiceCallSpeechSerialRef.current = speechSerial;
            const started = await speakWithSystemVoice(replyText, speechSerial, appSettings.voiceSpeed);
            if (!started && voiceCallActiveRef.current && voiceCallTurnSerialRef.current === turnSerial) {
                scheduleCallRecognitionResume(260);
            }
        } catch {
            if (voiceCallActiveRef.current && voiceCallTurnSerialRef.current === turnSerial) {
                scheduleCallRecognitionResume(320);
            }
        }
    }, [
        activeChatModel,
        appSettings.voiceSpeed,
        clearVoiceCallResumeTimer,
        flashVoiceCallHint,
        pauseCallRecognition,
        profile,
        scheduleCallRecognitionResume,
        stopReplySpeech,
    ]);

    const handleVoiceCallHoldStart = useCallback(() => {
        if (!voiceCallActiveRef.current || !rivoAudioVad?.beginManualCapture) return;
        if (voiceCallHoldingRef.current) return;
        clearVoiceCallResumeTimer();
        flashVoiceCallHint('', 0);
        if (
            voiceCallPhaseRef.current === 'speaking' ||
            voiceCallPhaseRef.current === 'thinking' ||
            voiceCallPhaseRef.current === 'transcribing'
        ) {
            voiceCallTurnSerialRef.current += 1;
            voiceCallSpeechSerialRef.current = 0;
            sttTranscribingRef.current = false;
            abortActiveTranscription().catch(() => { });
            stopReplySpeech();
            stopLocalGeneration();
        }
        triggerHaptic('tap');
        voiceCallHoldingRef.current = true;
        voiceCallPhaseRef.current = 'holding';
        setVoiceCallPhase('holding');
        rivoAudioVad.beginManualCapture().catch(() => {
            voiceCallHoldingRef.current = false;
            voiceCallPhaseRef.current = 'listening';
            setVoiceCallPhase('listening');
            flashVoiceCallHint('Unable to open microphone', 2000);
        });
    }, [clearVoiceCallResumeTimer, flashVoiceCallHint, stopReplySpeech]);

    const handleVoiceCallHoldEnd = useCallback(async () => {
        if (!voiceCallHoldingRef.current || !rivoAudioVad?.endManualCapture) return;
        voiceCallHoldingRef.current = false;
        triggerHaptic('tap');
        const turnBefore = voiceCallTurnSerialRef.current;
        try {
            const captured = await rivoAudioVad.endManualCapture();
            if (!voiceCallActiveRef.current || voiceCallTurnSerialRef.current !== turnBefore) {
                if (captured?.path) {
                    rivoAudioVad.deleteFile?.(captured.path).catch(() => { });
                }
                return;
            }
            if (!captured?.path || captured.durationMs < 200) {
                voiceCallPhaseRef.current = 'listening';
                setVoiceCallPhase('listening');
                flashVoiceCallHint('Hold the mic button to speak', 1800);
                return;
            }
            const modelPath = sttModelPathRef.current;
            if (!modelPath) {
                rivoAudioVad.deleteFile?.(captured.path).catch(() => { });
                voiceCallPhaseRef.current = 'listening';
                setVoiceCallPhase('listening');
                flashVoiceCallHint('Voice model not ready', 1800);
                return;
            }
            sttTranscribingRef.current = true;
            voiceCallPhaseRef.current = 'transcribing';
            setVoiceCallPhase('transcribing');
            const text = await transcribeUtteranceFile(captured.path, modelPath);
            if (!voiceCallActiveRef.current || voiceCallTurnSerialRef.current !== turnBefore) {
                return;
            }
            if (text) {
                await handleVoiceCallTurn(text);
            } else {
                voiceCallPhaseRef.current = 'listening';
                setVoiceCallPhase('listening');
                flashVoiceCallHint("Didn't catch that — hold again", 2000);
            }
        } catch {
            if (voiceCallActiveRef.current && voiceCallTurnSerialRef.current === turnBefore) {
                voiceCallPhaseRef.current = 'listening';
                setVoiceCallPhase('listening');
                flashVoiceCallHint("Didn't catch that — hold again", 2000);
            }
        } finally {
            sttTranscribingRef.current = false;
        }
    }, [flashVoiceCallHint, handleVoiceCallTurn]);

    const applySttDownloadSnapshot = useCallback((snap: SttDownloadSnapshot | null) => {
        if (!snap || (snap.modelId && snap.modelId !== STT_MODEL.id)) return;
        const total = snap.totalBytes > 0 ? snap.totalBytes : STT_MODEL.expectedBytes;
        const written = Math.max(0, snap.bytesWritten || 0);
        setSttDownloadStatus(snap.status || 'idle');
        setSttDownloadedMb(written / (1024 * 1024));
        setSttTotalMb(total / (1024 * 1024));
        setSttDownloadProgress(total > 0 ? Math.min(1, written / total) : 0);
        setSttSpeedMbps(snap.speedBps > 0 ? snap.speedBps / (1024 * 1024) : 0);
        setSttDownloadError(snap.errorMessage || '');
        if (snap.status === 'done' && snap.filePath) {
            sttModelPathRef.current = snap.filePath;
        }
    }, []);

    const launchLiveVoiceCallWithModel = useCallback(async (modelPath: string) => {
        Keyboard.dismiss();
        clearVoiceCallResumeTimer();
        stopLocalGeneration();
        stopReplySpeech();
        if (voiceListeningRef.current) {
            cancelVoiceListening();
        }
        sttModelPathRef.current = modelPath;
        sttTranscribingRef.current = false;
        voiceCallActiveRef.current = true;
        voiceCallMutedRef.current = false;
        voiceCallTurnSerialRef.current += 1;
        setVoiceCallMuted(false);
        setVoiceCallPhase('listening');
        voiceCallPhaseRef.current = 'listening';
        setVoiceCaptions(
            messagesRef.current.slice(-2).map((m) => ({
                id: m.id,
                role: m.role,
                text: m.text,
            })),
        );
        setVoiceCallVisible(true);
        rivoVoiceCallNative?.setMuted?.(false);

        await Promise.all([
            rivoVoiceCallNative?.startCall().catch(() => false),
            rivoAudioVad && modelPath
                ? ensureWhisperReady(modelPath).catch(() => null)
                : Promise.resolve(null),
        ]);
        if (voiceCallActiveRef.current && !voiceCallMutedRef.current) {
            scheduleCallRecognitionResume(120);
        }
    }, [cancelVoiceListening, clearVoiceCallResumeTimer, scheduleCallRecognitionResume, stopReplySpeech]);

    const beginLiveVoiceCall = useCallback(async () => {
        const granted = await ensureVoiceCallPermissions();
        if (!granted) {
            Alert.alert('Microphone permission', 'Allow microphone access to use Rivo AI Voice Call.');
            return;
        }
        if (rivoAudioVad) {
            const check = await checkSttModelDownloaded();
            if (!check.exists) {
                const snap = await getSttDownloadState();
                applySttDownloadSnapshot(snap);
                sttPendingLaunchRef.current = true;
                setSttSheetVisible(true);
                return;
            }
            await launchLiveVoiceCallWithModel(check.filePath);
            return;
        }
        await launchLiveVoiceCallWithModel('');
    }, [applySttDownloadSnapshot, launchLiveVoiceCallWithModel]);

    const handleStartSttDownload = useCallback(async () => {
        setSttDownloadError('');
        setSttDownloadStatus('downloading');
        sttPendingLaunchRef.current = true;
        const ok = await startSttModelDownload();
        if (!ok) {
            setSttDownloadStatus('error');
            setSttDownloadError('Unable to start offline voice model download.');
        }
    }, []);

    const handleCancelSttDownload = useCallback(async () => {
        sttPendingLaunchRef.current = false;
        await cancelSttModelDownload();
        setSttDownloadStatus('idle');
        setSttDownloadProgress(0);
        setSttDownloadedMb(0);
        setSttSpeedMbps(0);
        setSttDownloadError('');
    }, []);

    useEffect(() => {
        if (!sttSheetVisible) return undefined;
        const sub = DeviceEventEmitter.addListener(
            'RivoModelDownloadProgress',
            (snap?: SttDownloadSnapshot) => {
                if (!snap || snap.modelId !== STT_MODEL.id) return;
                applySttDownloadSnapshot(snap);
                if (snap.status === 'done' && snap.filePath) {
                    setSttSheetVisible(false);
                    if (sttPendingLaunchRef.current) {
                        sttPendingLaunchRef.current = false;
                        launchLiveVoiceCallWithModel(snap.filePath).catch(() => { });
                    }
                }
            },
        );
        return () => sub.remove();
    }, [applySttDownloadSnapshot, launchLiveVoiceCallWithModel, sttSheetVisible]);

    const handleVoiceCallPress = useCallback(async () => {
        triggerHaptic('tap');
        const seen = await hasSeenVoiceCallIntro();
        if (!seen) {
            Keyboard.dismiss();
            setVoiceIntroVisible(true);
            return;
        }
        await beginLiveVoiceCall();
    }, [beginLiveVoiceCall]);

    const toggleVoiceCallMute = useCallback(() => {
        if (!voiceCallActiveRef.current) return;
        triggerHaptic('tap');
        clearVoiceCallResumeTimer();
        const nextMuted = !voiceCallMutedRef.current;
        voiceCallMutedRef.current = nextMuted;
        setVoiceCallMuted(nextMuted);
        rivoVoiceCallNative?.setMuted?.(nextMuted);
        if (nextMuted) {
            pauseCallRecognition(true);
            if (voiceCallPhaseRef.current === 'listening') {
                voiceCallPhaseRef.current = 'muted';
                setVoiceCallPhase('muted');
            }
        } else if (voiceCallPhaseRef.current === 'muted' || voiceCallPhaseRef.current === 'listening') {
            startCallRecognition();
        }
    }, [clearVoiceCallResumeTimer, pauseCallRecognition, startCallRecognition]);

    useEffect(() => {
        return () => {
            clearVoiceCallResumeTimer();
            if (voiceCallActiveRef.current) {
                voiceCallActiveRef.current = false;
                pauseCallRecognition(true);
                releaseWhisperContext().catch(() => { });
                rivoVoiceCallNative?.stopCall().catch(() => { });
            }
        };
    }, [clearVoiceCallResumeTimer, pauseCallRecognition]);

    useEffect(() => {
        if (!voiceCallVisible) return undefined;
        const rmsSub = DeviceEventEmitter.addListener('rivoVoiceRms', (payload?: { rms?: number }) => {
            if (!voiceCallActiveRef.current || voiceCallMutedRef.current) return;
            if (typeof payload?.rms === 'number') {
                setVoiceCallRms(payload.rms);
            }
        });
        const vadSub = DeviceEventEmitter.addListener(
            'rivoVadUtterance',
            async (payload?: { path?: string; durationMs?: number }) => {
                const wavPath = payload?.path;
                if (!wavPath) return;
                if (!voiceCallActiveRef.current || voiceCallMutedRef.current) {
                    rivoAudioVad?.deleteFile?.(wavPath).catch(() => { });
                    return;
                }
                if (voiceCallPhaseRef.current !== 'listening' || sttTranscribingRef.current) {
                    rivoAudioVad?.deleteFile?.(wavPath).catch(() => { });
                    return;
                }
                const modelPath = sttModelPathRef.current;
                if (!modelPath) {
                    rivoAudioVad?.deleteFile?.(wavPath).catch(() => { });
                    scheduleCallRecognitionResume(180);
                    return;
                }
                sttTranscribingRef.current = true;
                const turnBefore = voiceCallTurnSerialRef.current;
                voiceCallPhaseRef.current = 'transcribing';
                setVoiceCallPhase('transcribing');
                try {
                    const text = await transcribeUtteranceFile(wavPath, modelPath);
                    if (
                        !voiceCallActiveRef.current ||
                        voiceCallMutedRef.current ||
                        voiceCallTurnSerialRef.current !== turnBefore
                    ) {
                        return;
                    }
                    if (text) {
                        handleVoiceCallTurn(text);
                    } else {
                        scheduleCallRecognitionResume(160);
                    }
                } catch {
                    if (
                        voiceCallActiveRef.current &&
                        !voiceCallMutedRef.current &&
                        voiceCallTurnSerialRef.current === turnBefore
                    ) {
                        scheduleCallRecognitionResume(240);
                    }
                } finally {
                    sttTranscribingRef.current = false;
                }
            },
        );
        const vadErrSub = DeviceEventEmitter.addListener(
            'rivoVadError',
            (payload?: { message?: string }) => {
                if (!voiceCallActiveRef.current) return;
                endLiveVoiceCall();
                Alert.alert('Microphone error', payload?.message || 'Unable to access microphone.');
            },
        );
        const resSub = DeviceEventEmitter.addListener(
            'rivoVoiceResult',
            (payload?: { text?: string; isFinal?: boolean }) => {
                if (rivoAudioVad) return;
                if (!voiceCallActiveRef.current || voiceCallMutedRef.current) return;
                if (voiceCallPhaseRef.current !== 'listening') return;
                if (payload?.isFinal && payload.text?.trim()) {
                    handleVoiceCallTurn(payload.text.trim());
                }
            },
        );
        const errSub = DeviceEventEmitter.addListener('rivoVoiceError', (payload?: { code?: number }) => {
            if (rivoAudioVad) return;
            if (!voiceCallActiveRef.current || voiceCallMutedRef.current) return;
            if (voiceCallPhaseRef.current !== 'listening') return;
            if (payload?.code === 9) {
                endLiveVoiceCall();
                Alert.alert('Microphone permission', 'Allow microphone access to continue the voice call.');
            }
        });
        const speechSub = DeviceEventEmitter.addListener(
            'RivoSpeechPlayback',
            ({ serial, playing }: { serial: number; playing: boolean }) => {
                if (!voiceCallActiveRef.current) return;
                if (
                    serial > 0 &&
                    serial === voiceCallSpeechSerialRef.current &&
                    !playing &&
                    voiceCallPhaseRef.current === 'speaking'
                ) {
                    if (!voiceCallMutedRef.current) {
                        scheduleCallRecognitionResume(280);
                    } else {
                        voiceCallPhaseRef.current = 'muted';
                        setVoiceCallPhase('muted');
                    }
                }
            },
        );
        const endSub = DeviceEventEmitter.addListener('rivoVoiceCallEnded', () => {
            if (voiceCallActiveRef.current) {
                endLiveVoiceCall();
            }
        });
        return () => {
            rmsSub.remove();
            vadSub.remove();
            vadErrSub.remove();
            resSub.remove();
            errSub.remove();
            speechSub.remove();
            endSub.remove();
        };
    }, [endLiveVoiceCall, handleVoiceCallTurn, scheduleCallRecognitionResume, voiceCallVisible]);
    const ringRadius = 11;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringStrokeOffset =
        ringCircumference * (1 - Math.max(0.03, contextStats.percent / 100));

    const handleCompactContext = async () => {
        if (isCompacting || isGenerating || messages.length < 4) return;
        triggerHaptic('select');
        setIsCompacting(true);
        try {
            const summary = await compactChatHistory(
                messages.map((m) => ({ role: m.role, text: m.text })),
                activeChatModel?.id,
                activeChatModel?.name,
            );
            if (summary) {
                const kept = messages.slice(-2);
                const summaryMsg: ChatMessage = {
                    id: `ctx-${Date.now()}`,
                    role: 'assistant',
                    text: summary,
                    isCompactBanner: true,
                };
                const compacted = [summaryMsg, ...kept];
                userScrolledUpRef.current = false;
                scrollAfterSendRef.current = false;
                lastScrollDirRef.current = 'down';
                lastScrollYRef.current = 0;
                lastContentHeightRef.current = 0;
                lastScrollContentHRef.current = 0;
                lastShrinkAtRef.current = Date.now() + 800;
                programmaticScrollUntilRef.current = Date.now() + 950;
                showScrollDownRef.current = false;
                setShowScrollDown(false);
                scrollBtnAnim.setValue(0);
                setMessages(compacted);
                setTimeout(() => {
                    programmaticScrollUntilRef.current = Date.now() + 450;
                    scrollRef.current?.scrollToEnd({ animated: false });
                }, 90);
                if (activeChatId) {
                    setSavedChats((prev) => {
                        const next = prev.map((c) =>
                            c.id === activeChatId
                                ? { ...c, updatedAt: Date.now(), messages: compacted }
                                : c,
                        );
                        AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
                        return next;
                    });
                }
                triggerHaptic('done');
            }
        } finally {
            setIsCompacting(false);
            setContextSheetOpen(false);
        }
    };

    const handleSelectChatModel = async (id: string) => {
        triggerHaptic('select');
        setActiveChatModelId(id);
        setModelDropdownOpen(false);
        try {
            await AsyncStorage.setItem(CHAT_ACTIVE_KEY, id);
        } catch {
        }
    };

    const dropdownScale = dropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.94, 1],
    });
    const dropdownTranslateY = dropdownAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-8, 0],
    });

    const screenWidth = Dimensions.get('window').width;
    const drawerWidth = Math.min(316, Math.round(screenWidth * 0.8));
    drawerWidthRef.current = drawerWidth;
    const mainTranslateX = drawerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, drawerWidth],
    });
    const drawerTranslateX = drawerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-Math.round(drawerWidth * 0.28), 0],
    });
    const drawerDimOpacity = drawerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 0.14],
    });

    useEffect(() => {
        let mounted = true;
        AsyncStorage.getItem(SAVED_CHATS_KEY)
            .then((raw) => {
                if (!mounted || !raw) return;
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    setSavedChats(parsed);
                }
            })
            .catch(() => { });
        loadRecentMedia()
            .then((items) => {
                if (mounted) setRecentMedia(items);
            })
            .catch(() => { });
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (!appMediaSheetOpen) return;
        let cancelled = false;

        const liveGenUris = new Set<string>();
        const addUriVariants = (u?: string) => {
            if (!u) return;
            const bare = u.replace(/^file:\/\//, '');
            liveGenUris.add(u);
            liveGenUris.add(bare);
            liveGenUris.add(`file://${bare}`);
        };
        for (const chat of savedChats) {
            for (const msg of chat.messages) {
                addUriVariants(msg.generatedImage);
            }
        }
        for (const msg of messages) {
            addUriVariants(msg.generatedImage);
        }
        const orphanedGenUris = recentMedia
            .filter(
                (m) =>
                    m.kind === 'image' &&
                    m.source === 'generated' &&
                    m.uri &&
                    !m.uri.startsWith('http') &&
                    !liveGenUris.has(m.uri),
            )
            .map((m) => m.uri!)
            .filter(Boolean);
        if (orphanedGenUris.length > 0) {
            removeMediaByUris(orphanedGenUris, true)
                .then((updated) => {
                    if (!cancelled) setRecentMedia(updated);
                })
                .catch(() => { });
            return () => {
                cancelled = true;
            };
        }

        const missing = recentMedia.filter(
            (m) =>
                m.kind === 'image' &&
                m.uri &&
                !m.uri.startsWith('http') &&
                (!m.sizeBytes || m.sizeBytes <= 0),
        );
        if (missing.length === 0) return;
        Promise.all(
            recentMedia.map(async (item) => {
                if (item.kind !== 'image' || !item.uri || (item.sizeBytes && item.sizeBytes > 0)) {
                    return item;
                }
                const bytes = await getFileSizeBytes(item.uri);
                if (bytes <= 0) return item;
                return {
                    ...item,
                    sizeBytes: bytes,
                    sizeLabel: formatBytes(bytes),
                };
            }),
        )
            .then((next) => {
                if (cancelled) return;
                saveRecentMedia(next)
                    .then((saved) => {
                        if (!cancelled) setRecentMedia(saved);
                    })
                    .catch(() => { });
            })
            .catch(() => { });
        return () => {
            cancelled = true;
        };
    }, [appMediaSheetOpen, recentMedia]);

    useEffect(() => {
        if (messages.length === 0) return;
        if (messages.some((m) => m.streaming)) return;
        const sessionId = activeChatId || `chat-${Date.now()}`;
        if (!activeChatId) {
            setActiveChatId(sessionId);
        }
        setSavedChats((prev) => {
            const existing = prev.find((c) => c.id === sessionId);
            if (existing?.messages === messages) return prev;
            const title = deriveChatTitle(messages);
            const cleaned = messages.map((m) => ({
                ...m,
                streaming: false,
                statusText: undefined,
            }));
            const others = prev.filter((c) => c.id !== sessionId);
            const resolvedTitle = existing?.title || title;
            const next: SavedChatSession[] = [
                {
                    id: sessionId,
                    title: resolvedTitle,
                    titleLocked: existing?.titleLocked,
                    updatedAt: Date.now(),
                    messages: cleaned,
                    pinned: existing?.pinned,
                },
                ...others,
            ].slice(0, 40);
            AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
            return next;
        });
    }, [messages, activeChatId]);

    const handleNewChat = () => {
        activeChatIdRef.current = null;
        userScrolledUpRef.current = false;
        scrollAfterSendRef.current = false;
        lastScrollYRef.current = 0;
        lastScrollDirRef.current = 'none';
        lastContentHeightRef.current = 0;
        lastScrollContentHRef.current = 0;
        lastShrinkAtRef.current = 0;
        showScrollDownRef.current = false;
        setShowScrollDown(false);
        scrollBtnAnim.setValue(0);
        setIsGenerating(false);
        setActiveChatId(null);
        setMessages([]);
        setInput('');
        setPendingAttachments([]);
        setLastReplyHeight(0);
        setSuggestionSeed((s) => s + 1);
        sendMorph.setValue(0);
        animateDrawer(false);
    };

    const handleOpenSavedChat = (session: SavedChatSession) => {
        triggerHaptic('select');
        scrollAfterSendRef.current = false;
        userScrolledUpRef.current = false;
        lastScrollDirRef.current = 'none';
        lastContentHeightRef.current = 0;
        lastScrollContentHRef.current = 0;
        lastShrinkAtRef.current = 0;
        showScrollDownRef.current = false;
        setShowScrollDown(false);
        scrollBtnAnim.setValue(0);
        activeChatIdRef.current = session.id;
        setActiveChatId(session.id);
        setMessages(session.messages);
        setIsGenerating(Boolean(ongoingTasksRef.current[session.id]));
        animateDrawer(false);
        setTimeout(() => {
            programmaticScrollUntilRef.current = Date.now() + 260;
            scrollRef.current?.scrollToEnd({ animated: false });
        }, 90);
    };

    const handleDeleteSavedChat = (id: string) => {
        triggerHaptic('tap');
        closeChatMenu(() => {
            setSavedChats((prev) => {
                const target = prev.find((c) => c.id === id);
                const next = prev.filter((c) => c.id !== id);
                AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });

                if (target) {
                    const stillUsedUris = new Set<string>();
                    for (const chat of next) {
                        for (const msg of chat.messages) {
                            if (msg.generatedImage) stillUsedUris.add(msg.generatedImage);
                            if (msg.attachments) {
                                for (const att of msg.attachments) {
                                    if (att.uri) stillUsedUris.add(att.uri);
                                }
                            }
                        }
                    }
                    const genUrisToDelete: string[] = [];
                    const cacheUrisToRemove: string[] = [];
                    for (const msg of target.messages) {
                        if (msg.generatedImage && !stillUsedUris.has(msg.generatedImage)) {
                            genUrisToDelete.push(msg.generatedImage);
                            cacheUrisToRemove.push(msg.generatedImage);
                        }
                        if (msg.attachments) {
                            for (const att of msg.attachments) {
                                if (att.uri && !stillUsedUris.has(att.uri)) {
                                    cacheUrisToRemove.push(att.uri);
                                }
                            }
                        }
                    }
                    if (cacheUrisToRemove.length > 0) {
                        removeMediaByUris(cacheUrisToRemove, false)
                            .then((updated) => setRecentMedia(updated))
                            .catch(() => { });
                    }
                    if (genUrisToDelete.length > 0 && Platform.OS === 'android') {
                        const mediaLib = NativeModules.RivoMediaLibrary as
                            | { deleteMediaFile?: (uri: string) => Promise<boolean> }
                            | undefined;
                        if (mediaLib?.deleteMediaFile) {
                            for (const uri of genUrisToDelete) {
                                mediaLib.deleteMediaFile(uri).catch(() => { });
                            }
                        }
                    }
                }
                return next;
            });
            if (activeChatId === id) {
                setActiveChatId(null);
                setMessages([]);
                setSuggestionSeed((s) => s + 1);
            }
        });
    };

    const handleTogglePinSavedChat = (id: string) => {
        triggerHaptic('tap');
        closeChatMenu(() => {
            setSavedChats((prev) => {
                const next = prev.map((c) =>
                    c.id === id ? { ...c, pinned: !c.pinned } : c,
                );
                AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
                return next;
            });
        });
    };

    const handleOpenRenameChat = (session: SavedChatSession) => {
        triggerHaptic('tap');
        closeChatMenu(() => {
            setRenameTarget(session);
            setRenameDraft(session.title);
        });
    };

    const handleSubmitRenameChat = () => {
        if (!renameTarget) return;
        const nextTitle = renameDraft.trim();
        if (!nextTitle) return;
        triggerHaptic('tap');
        const targetId = renameTarget.id;
        setSavedChats((prev) => {
            const next = prev.map((c) =>
                c.id === targetId ? { ...c, title: nextTitle, titleLocked: true } : c,
            );
            AsyncStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next)).catch(() => { });
            return next;
        });
        setRenameTarget(null);
        setRenameDraft('');
    };

    const activeSavedChat = useMemo(
        () => (activeChatId ? savedChats.find((c) => c.id === activeChatId) ?? null : null),
        [activeChatId, savedChats],
    );
    const dynamicSuggestions = useMemo(
        () => buildDynamicChatSuggestions(profile?.interests, suggestionSeed),
        [profile?.interests, suggestionSeed],
    );
    const activeHeaderTitle = activeSavedChat?.title?.trim() || 'New chat';
    const hasStartedChat = messages.length > 0;

    useEffect(() => {
        if (!hasStartedChat && headerMoreOpen) {
            setHeaderMoreOpen(false);
            headerMoreAnim.setValue(0);
        }
        Animated.timing(headerModeAnim, {
            toValue: hasStartedChat ? 1 : 0,
            duration: 280,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
        }).start();
    }, [hasStartedChat, headerModeAnim, headerMoreOpen, headerMoreAnim]);

    const openHeaderMore = useCallback(() => {
        if (headerMoreClosingRef.current) return;
        Keyboard.dismiss();
        setModelDropdownOpen(false);
        triggerHaptic('tap');
        setHeaderMoreOpen(true);
        headerMoreAnim.setValue(0);
        Animated.spring(headerMoreAnim, {
            toValue: 1,
            stiffness: 360,
            damping: 26,
            mass: 0.8,
            useNativeDriver: false,
        }).start();
    }, [headerMoreAnim]);

    const closeHeaderMore = useCallback(
        (afterClose?: () => void) => {
            if (!headerMoreOpen) {
                afterClose?.();
                return;
            }
            if (headerMoreClosingRef.current) return;
            headerMoreClosingRef.current = true;
            Animated.timing(headerMoreAnim, {
                toValue: 0,
                duration: 160,
                easing: Easing.out(Easing.quad),
                useNativeDriver: false,
            }).start(() => {
                headerMoreClosingRef.current = false;
                setHeaderMoreOpen(false);
                afterClose?.();
            });
        },
        [headerMoreOpen, headerMoreAnim],
    );

    const handleShareActiveChat = useCallback(() => {
        triggerHaptic('tap');
        closeHeaderMore(() => {
            const transcript = messages
                .filter((m) => !m.isCompactBanner && (m.text || m.thinking))
                .map((m) => `${m.role === 'user' ? 'You' : 'Rivo Agent'}: ${m.text}`)
                .join('\n\n');
            if (!transcript.trim()) return;
            Share.share({
                title: activeHeaderTitle,
                message: `${activeHeaderTitle}\n\n${transcript}`,
            }).catch(() => { });
        });
    }, [activeHeaderTitle, closeHeaderMore, messages]);

    const drawerSearchLower = drawerSearch.trim().toLowerCase();
    const filteredSavedChats = (drawerSearchLower
        ? savedChats.filter(
            (c) =>
                c.title.toLowerCase().includes(drawerSearchLower) ||
                c.messages.some((m) => m.text.toLowerCase().includes(drawerSearchLower)),
        )
        : savedChats
    )
        .slice()
        .sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return b.updatedAt - a.updatedAt;
        });

    const bg = isDark ? '#0F1012' : '#FFFFFF';
    const drawerBg = isDark ? '#141518' : '#FFFFFF';
    const drawerSurface = isDark ? '#242528' : '#F2F3F5';
    const headerSurface = isDark ? '#222326' : '#FFFFFF';
    const composerBg = isDark ? '#242528' : '#FFFFFF';
    const navBarBackdrop = isDark ? '#1B1C1F' : '#F3F4F6';
    const actionBorder = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.12)';
    const textPrimary = isDark ? '#FFFFFF' : '#000000';
    const mutedColor = isDark ? '#8E9299' : '#71767B';
    const accentBlue =
        (ACCENT_OPTIONS.find((a) => a.id === appSettings.accentId) || ACCENT_OPTIONS[0]).color;

    return (
        <View
            ref={containerRef}
            {...drawerPanResponder.panHandlers}
            style={[
                styles.root,
                { backgroundColor: bg },
            ]}
        >
            <Animated.View
                style={[
                    styles.mainContentWrap,
                    {
                        backgroundColor: bg,
                        paddingTop: 0,
                        paddingBottom: 0,
                        paddingLeft: insets.left + 16,
                        paddingRight: insets.right + 16,
                        shadowOpacity: menuOpen ? 0.18 : 0,
                        elevation: menuOpen ? 14 : 0,
                        transform: [{ translateX: mainTranslateX }],
                    },
                ]}
            >
                <View
                    pointerEvents="none"
                    style={[
                        styles.headerFadeWrap,
                        { height: insets.top + 74 },
                    ]}
                >
                    <Svg
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                        viewBox="0 0 1 1"
                        accessible={false}
                    >
                        <Defs>
                            <LinearGradient id="header-top-fade" x1="0%" y1="0%" x2="0%" y2="100%">
                                <Stop offset="0%" stopColor={bg} stopOpacity="1" />
                                <Stop offset="58%" stopColor={bg} stopOpacity="0.94" />
                                <Stop offset="82%" stopColor={bg} stopOpacity="0.52" />
                                <Stop offset="100%" stopColor={bg} stopOpacity="0" />
                            </LinearGradient>
                        </Defs>
                        <Rect x={0} y={0} width={1} height={1} fill="url(#header-top-fade)" />
                    </Svg>
                </View>

                <View
                    style={[
                        styles.header,
                        {
                            top: insets.top + 10,
                            left: insets.left + 16,
                            right: insets.right + 16,
                        },
                    ]}
                >
                    <View style={styles.headerLeft}>
                        <View style={!isDark ? styles.headerShadowWrap : undefined}>
                            <TactilePillButton
                                onPress={() => animateDrawer(true)}
                                accessibilityLabel="Menu"
                                isDark={isDark}
                                radius={22}
                                style={[
                                    styles.menuBtn,
                                    { backgroundColor: headerSurface },
                                ]}
                            >
                                <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M4.5 9h15M4.5 15h15"
                                        stroke={textPrimary}
                                        strokeWidth={1.85}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </View>

                        <View style={styles.headerTitleSwapWrap}>
                            <Animated.View
                                pointerEvents={hasStartedChat ? 'none' : 'auto'}
                                style={[
                                    styles.headerTitleLayer,
                                    {
                                        opacity: headerModeAnim.interpolate({
                                            inputRange: [0, 0.55, 1],
                                            outputRange: [1, 0, 0],
                                        }),
                                        transform: [
                                            {
                                                scale: headerModeAnim.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: [1, 0.92],
                                                }),
                                            },
                                        ],
                                    },
                                ]}
                            >
                                <Text
                                    numberOfLines={1}
                                    maxFontSizeMultiplier={1.15}
                                    style={[styles.headerTitle, { color: textPrimary }]}
                                >
                                    Rivo AI
                                </Text>
                            </Animated.View>
                            <Animated.View
                                pointerEvents={hasStartedChat ? 'auto' : 'none'}
                                style={[
                                    styles.headerTitleLayer,
                                    {
                                        opacity: headerModeAnim.interpolate({
                                            inputRange: [0, 0.35, 1],
                                            outputRange: [0, 0, 1],
                                        }),
                                        transform: [
                                            {
                                                scale: headerModeAnim.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: [0.94, 1],
                                                }),
                                            },
                                        ],
                                    },
                                ]}
                            >
                                <Text
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                    maxFontSizeMultiplier={1.15}
                                    style={[styles.headerChatTitle, { color: textPrimary }]}
                                >
                                    {activeHeaderTitle}
                                </Text>
                            </Animated.View>
                        </View>
                    </View>

                    <View
                        style={[
                            styles.headerRight,
                            hasStartedChat && styles.headerRightActive,
                        ]}
                    >
                        {!hasStartedChat ? (
                            <View
                                style={[
                                    styles.modelSelectPillWrap,
                                    !isDark ? styles.headerShadowWrap : undefined,
                                ]}
                            >
                                <TactilePillButton
                                    onPress={() => {
                                        Keyboard.dismiss();
                                        setModelDropdownOpen((prev) => !prev);
                                    }}
                                    accessibilityLabel="Select model"
                                    isDark={isDark}
                                    radius={22}
                                    horizontalPadding={12}
                                    style={[
                                        styles.modelSelectPill,
                                        { backgroundColor: headerSurface },
                                    ]}
                                >
                                    {activeChatModel ? (
                                        <Image
                                            source={activeChatModel.logo}
                                            style={styles.modelSelectPillLogo}
                                            resizeMode="contain"
                                        />
                                    ) : null}
                                    <Text
                                        numberOfLines={1}
                                        ellipsizeMode="tail"
                                        maxFontSizeMultiplier={1.15}
                                        style={[styles.modelSelectPillText, { color: textPrimary }]}
                                    >
                                        {activeChatModel ? activeChatModel.name : 'Select model'}
                                    </Text>
                                    <Svg
                                        width={15}
                                        height={15}
                                        viewBox="0 0 24 24"
                                        accessible={false}
                                        style={{
                                            transform: [{ rotate: modelDropdownOpen ? '180deg' : '0deg' }],
                                        }}
                                    >
                                        <Path
                                            d="M6 9l6 6 6-6"
                                            fill="none"
                                            stroke={mutedColor}
                                            strokeWidth={2}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>
                                </TactilePillButton>
                            </View>
                        ) : (
                            <View
                                collapsable={false}
                                style={[
                                    styles.headerActionCapsuleWrap,
                                    !isDark ? styles.headerShadowWrap : undefined,
                                    { backgroundColor: headerSurface },
                                ]}
                            >
                            <Pressable
                                onPress={() => {
                                    triggerHaptic('tap');
                                    Keyboard.dismiss();
                                    closeHeaderMore(() => {
                                        setModelDropdownOpen((prev) => !prev);
                                    });
                                }}
                                accessibilityLabel="Select model"
                                android_ripple={{
                                    color: isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                }}
                                style={styles.headerActionHalfBtn}
                            >
                                {activeChatModel ? (
                                    <Image
                                        source={activeChatModel.logo}
                                        style={styles.modelSelectPillLogo}
                                        resizeMode="contain"
                                    />
                                ) : (
                                    <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.8}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </Svg>
                                )}
                            </Pressable>
                            <Pressable
                                onPress={() => {
                                    if (headerMoreOpen) {
                                        closeHeaderMore();
                                    } else {
                                        openHeaderMore();
                                    }
                                }}
                                accessibilityLabel="Chat options"
                                android_ripple={{
                                    color: isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                }}
                                style={styles.headerActionHalfBtn}
                            >
                                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                    <Circle cx={6} cy={12} r={1.6} fill={textPrimary} />
                                    <Circle cx={12} cy={12} r={1.6} fill={textPrimary} />
                                    <Circle cx={18} cy={12} r={1.6} fill={textPrimary} />
                                </Svg>
                            </Pressable>
                        </View>
                        )}
                    </View>
                </View>

                {headerMoreOpen ? (
                    <View style={styles.headerMoreOverlay} pointerEvents="box-none">
                        <Pressable
                            style={styles.headerMoreBackdrop}
                            onPress={() => closeHeaderMore()}
                        />
                        <Animated.View
                            style={[
                                styles.headerMoreMenu,
                                {
                                    top: insets.top + 62,
                                    right: insets.right + 16,
                                    backgroundColor: isDark ? '#242528' : '#FFFFFF',
                                    borderColor: isDark
                                        ? 'rgba(255, 255, 255, 0.1)'
                                        : 'rgba(15, 23, 42, 0.08)',
                                    opacity: headerMoreAnim,
                                    transform: [
                                        {
                                            translateY: headerMoreAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [-8, 0],
                                            }),
                                        },
                                        {
                                            scale: headerMoreAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.92, 1],
                                            }),
                                        },
                                    ],
                                    ...(SUPPORTS_HEADER_BLUR
                                        ? {
                                              filter: [
                                                  {
                                                      blur: headerMoreAnim.interpolate({
                                                          inputRange: [0, 1],
                                                          outputRange: [6, 0],
                                                      }),
                                                  },
                                              ],
                                          }
                                        : null),
                                },
                            ]}
                        >
                            <Pressable
                                onPress={() => closeHeaderMore(() => handleNewChat())}
                                android_ripple={{
                                    color: isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                    New chat
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M11 4.5H7.2A3.2 3.2 0 0 0 4 7.7v9.1A3.2 3.2 0 0 0 7.2 20h9.1a3.2 3.2 0 0 0 3.2-3.2V13"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                    <Path
                                        d="M18.2 3.3a2 2 0 0 1 2.83 2.83L12.1 15.05l-3.4.65.65-3.4 8.85-9z"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                            <View
                                style={[
                                    styles.chatContextDivider,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.08)'
                                            : 'rgba(15, 23, 42, 0.08)',
                                    },
                                ]}
                            />
                            <Pressable
                                onPress={handleShareActiveChat}
                                android_ripple={{
                                    color: isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                    Share chat
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M12 3v12M8 7l4-4 4 4M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                            {activeSavedChat ? (
                                <>
                                    <View
                                        style={[
                                            styles.chatContextDivider,
                                            {
                                                backgroundColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.08)',
                                            },
                                        ]}
                                    />
                                    <Pressable
                                        onPress={() => {
                                            const id = activeSavedChat.id;
                                            closeHeaderMore(() => handleTogglePinSavedChat(id));
                                        }}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={styles.chatContextRow}
                                    >
                                        <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                            {activeSavedChat.pinned ? 'Unpin' : 'Pin'}
                                        </Text>
                                        <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
                                                fill={activeSavedChat.pinned ? textPrimary : 'none'}
                                                stroke={textPrimary}
                                                strokeWidth={1.75}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                transform="rotate(45 12 12)"
                                            />
                                        </Svg>
                                    </Pressable>
                                    <View
                                        style={[
                                            styles.chatContextDivider,
                                            {
                                                backgroundColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.08)',
                                            },
                                        ]}
                                    />
                                    <Pressable
                                        onPress={() => {
                                            const target = activeSavedChat;
                                            closeHeaderMore(() => handleOpenRenameChat(target));
                                        }}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={styles.chatContextRow}
                                    >
                                        <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                            Rename
                                        </Text>
                                        <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5ZM15 5l4 4"
                                                fill="none"
                                                stroke={textPrimary}
                                                strokeWidth={1.75}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                    </Pressable>
                                </>
                            ) : null}
                            <View
                                style={[
                                    styles.chatContextDivider,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.08)'
                                            : 'rgba(15, 23, 42, 0.08)',
                                    },
                                ]}
                            />
                            <Pressable
                                onPress={() => {
                                    if (activeSavedChat) {
                                        const id = activeSavedChat.id;
                                        closeHeaderMore(() => handleDeleteSavedChat(id));
                                    } else {
                                        closeHeaderMore(() => handleNewChat());
                                    }
                                }}
                                android_ripple={{
                                    color: isDark
                                        ? 'rgba(255, 255, 255, 0.07)'
                                        : 'rgba(15, 23, 42, 0.05)',
                                }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: '#EF4444' }]}>
                                    Delete chat
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"
                                        fill="none"
                                        stroke="#EF4444"
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                        </Animated.View>
                    </View>
                ) : null}

                {messages.length === 0 ? (
                    <Animated.View
                        style={[
                            styles.emptyStage,
                            {
                                paddingBottom: insets.bottom + 118,
                                transform: [
                                    {
                                        translateY: keyboardShiftAnim.interpolate({
                                            inputRange: [0, 400],
                                            outputRange: [0, -44],
                                            extrapolate: 'clamp',
                                        }),
                                    },
                                ],
                            },
                        ]}
                    >
                        <Animated.View
                            pointerEvents="none"
                            style={[
                                styles.emptyHeroCenter,
                                {
                                    opacity: logoOpacity,
                                    transform: [{ scale: logoTypingScale }],
                                },
                            ]}
                        >
                            <EmptyChatHero
                                textPrimary={textPrimary}
                                accentColor={accentBlue}
                                logoScale={logoScale}
                            />
                        </Animated.View>
                        <Animated.View
                            pointerEvents={keyboardOverlap > 0 || input.trim().length > 0 ? 'none' : 'auto'}
                            style={[
                                styles.emptySuggestionsWrap,
                                {
                                    opacity: Animated.multiply(
                                        logoOpacity,
                                        keyboardShiftAnim.interpolate({
                                            inputRange: [0, 40],
                                            outputRange: [1, 0],
                                            extrapolate: 'clamp',
                                        }),
                                    ),
                                },
                            ]}
                        >
                            {dynamicSuggestions.map((suggestion, sIdx, arr) => (
                                <View key={`sug-${sIdx}`}>
                                    <Pressable
                                        onPress={() => {
                                            triggerHaptic('tap');
                                            handleSend(suggestion);
                                        }}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={styles.emptySuggestionRow}
                                    >
                                        <Svg
                                            width={17}
                                            height={17}
                                            viewBox="0 0 24 24"
                                            accessible={false}
                                            style={styles.emptySuggestionArrow}
                                        >
                                            <Path
                                                d="M15 10l5 5-5 5"
                                                fill="none"
                                                stroke={mutedColor}
                                                strokeWidth={1.9}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                            <Path
                                                d="M4 4v7a4 4 0 0 0 4 4h12"
                                                fill="none"
                                                stroke={mutedColor}
                                                strokeWidth={1.9}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                        <Text
                                            numberOfLines={1}
                                            ellipsizeMode="tail"
                                            style={[styles.emptySuggestionText, { color: textPrimary }]}
                                        >
                                            {suggestion}
                                        </Text>
                                    </Pressable>
                                    {sIdx < arr.length - 1 ? (
                                        <View
                                            style={[
                                                styles.emptySuggestionDivider,
                                                {
                                                    backgroundColor: isDark
                                                        ? 'rgba(255, 255, 255, 0.08)'
                                                        : 'rgba(15, 23, 42, 0.08)',
                                                },
                                            ]}
                                        />
                                    ) : null}
                                </View>
                            ))}
                        </Animated.View>
                    </Animated.View>
                ) : (
                    <ScrollView
                        ref={scrollRef}
                        style={styles.messageList}
                        contentContainerStyle={[
                            styles.messageListContent,
                            {
                                paddingTop: insets.top + 96,
                                paddingBottom: insets.bottom + 148 + keyboardOverlap,
                            },
                        ]}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        scrollEventThrottle={16}
                        onLayout={(e) => {
                            lastLayoutHRef.current = e.nativeEvent.layout.height;
                        }}
                        onScroll={handleChatScroll}
                        onScrollBeginDrag={() => {
                            if (dragResetTimerRef.current) {
                                clearTimeout(dragResetTimerRef.current);
                                dragResetTimerRef.current = null;
                            }
                            isUserDraggingRef.current = true;
                            programmaticScrollUntilRef.current = 0;
                        }}
                        onScrollEndDrag={(e) => {
                            const vy = Math.abs(e.nativeEvent.velocity?.y ?? 0);
                            if (dragResetTimerRef.current) {
                                clearTimeout(dragResetTimerRef.current);
                            }
                            dragResetTimerRef.current = setTimeout(
                                () => {
                                    isUserDraggingRef.current = false;
                                    dragResetTimerRef.current = null;
                                },
                                vy > 0.05 ? 420 : 80,
                            );
                        }}
                        onMomentumScrollEnd={() => {
                            if (dragResetTimerRef.current) {
                                clearTimeout(dragResetTimerRef.current);
                                dragResetTimerRef.current = null;
                            }
                            isUserDraggingRef.current = false;
                        }}
                        onContentSizeChange={(_w, h) => {
                            const prevH = lastContentHeightRef.current;
                            lastContentHeightRef.current = h;
                            const nowMs = Date.now();
                            if (prevH > 0 && h < prevH - 4) {
                                lastShrinkAtRef.current = nowMs + 550;
                            }
                            const activeStreamWindow =
                                isGenerating || nowMs - lastStreamEndAtRef.current < 450;
                            if (
                                activeStreamWindow &&
                                currentSpacerHeightRef.current === 0 &&
                                !scrollAfterSendRef.current &&
                                !userScrolledUpRef.current &&
                                !isUserDraggingRef.current &&
                                prevH > 0 &&
                                h > prevH + 2 &&
                                nowMs - lastAutoScrollAtRef.current >= 48
                            ) {
                                lastAutoScrollAtRef.current = nowMs;
                                scrollRef.current?.scrollToEnd({ animated: false });
                            }
                        }}
                    >
                        {messages.map((msg, msgIdx) => {
                            const isLastMsg = msgIdx === messages.length - 1;
                            if (
                                msg.isCompactBanner ||
                                msg.id.startsWith('ctx-') ||
                                /^>\s*\[!NOTE\]\s*Context (?:auto-)?compacted/i.test(msg.text)
                            ) {
                                return (
                                    <ContextCompactedBanner
                                        key={msg.id}
                                        summary={msg.text}
                                        isDark={isDark}
                                        mutedColor={mutedColor}
                                    />
                                );
                            }
                            if (msg.role === 'user') {
                                return (
                                    <View
                                        key={msg.id}
                                        style={styles.userBubbleGroup}
                                        onLayout={(e) => {
                                            if (msg.id === lastSentUserMsgIdRef.current) {
                                                const { y, height } = e.nativeEvent.layout;
                                                latestUserBubbleLayoutRef.current = { y, height };
                                                if (scrollAfterSendRef.current) {
                                                    scrollAfterSendRef.current = false;
                                                    const headerBottom = insets.top + 108;
                                                    const maxVisiblePromptHeight = Math.min(
                                                        280,
                                                        Math.round(Dimensions.get('window').height * 0.32),
                                                    );
                                                    const targetY =
                                                        height > maxVisiblePromptHeight
                                                            ? y + height - maxVisiblePromptHeight - headerBottom
                                                            : y - headerBottom;
                                                    programmaticScrollUntilRef.current = Date.now() + 450;
                                                    scrollRef.current?.scrollTo({
                                                        y: Math.max(0, targetY),
                                                        animated: true,
                                                    });
                                                }
                                            }
                                        }}
                                    >
                                        {msg.attachments && msg.attachments.length > 0 ? (
                                            <View style={styles.userAttachRow}>
                                                {msg.attachments.slice(0, 3).map((att) => (
                                                    <View
                                                        key={att.id}
                                                        style={[
                                                            styles.userAttachChip,
                                                            { backgroundColor: isDark ? '#2A2B2E' : '#F2F3F5' },
                                                        ]}
                                                    >
                                                        {att.kind === 'image' && att.uri ? (
                                                            <Image
                                                                source={{ uri: att.uri }}
                                                                style={styles.userAttachImg}
                                                                resizeMode="cover"
                                                            />
                                                        ) : (
                                                            <View style={styles.userAttachFileInner}>
                                                                <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                                                    <Path
                                                                        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                                                                        fill={att.kind === 'pdf' ? '#EF4444' : '#3B82F6'}
                                                                    />
                                                                    <Path d="M14 2v6h6" fill="rgba(255,255,255,0.35)" />
                                                                </Svg>
                                                                <Text
                                                                    numberOfLines={2}
                                                                    style={[styles.userAttachFileName, { color: textPrimary }]}
                                                                >
                                                                    {att.name}
                                                                </Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                ))}
                                            </View>
                                        ) : null}
                                        <CollapsibleUserBubble
                                            text={msg.text}
                                            isDark={isDark}
                                            textPrimary={textPrimary}
                                            mutedColor={mutedColor}
                                        />
                                        <View style={styles.userMetaRow}>
                                            {msg.finishedAt ? (
                                                <Text style={[styles.userTimeText, { color: mutedColor }]}>
                                                    {formatTime12h(msg.finishedAt)}
                                                </Text>
                                            ) : null}
                                            <Pressable
                                                onPress={() => {
                                                    triggerHaptic('tap');
                                                    copyToClipboard(msg.text);
                                                }}
                                                hitSlop={8}
                                                accessibilityLabel="Copy prompt"
                                                style={styles.userCopyBtn}
                                            >
                                                <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                                                    <Rect
                                                        x={9}
                                                        y={9}
                                                        width={13}
                                                        height={13}
                                                        rx={2}
                                                        fill="none"
                                                        stroke={mutedColor}
                                                        strokeWidth={1.7}
                                                    />
                                                    <Path
                                                        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                                                        fill="none"
                                                        stroke={mutedColor}
                                                        strokeWidth={1.7}
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                    />
                                                </Svg>
                                            </Pressable>
                                        </View>
                                    </View>
                                );
                            }
                            const isLastAssistant = msgIdx === messages.length - 1;
                            return (
                                <View
                                    key={msg.id}
                                    onLayout={
                                        isLastAssistant
                                            ? (e) => {
                                                const h = Math.ceil(e.nativeEvent.layout.height);
                                                if (Math.abs(h - lastReplyHeight) > 8) {
                                                    setLastReplyHeight(h);
                                                }
                                            }
                                            : undefined
                                    }
                                >
                                    <AssistantMessageView
                                        msg={msg}
                                        isDark={isDark}
                                        textPrimary={textPrimary}
                                        mutedColor={mutedColor}
                                        accentBlue={accentBlue}
                                        onFeedback={handleMessageFeedback}
                                        onSpeak={handleSpeakReply}
                                        isSpeaking={speakingId === msg.id}
                                        isPlayingSpeech={isPlayingSpeech && speakingId === msg.id}
                                    />
                                </View>
                            );
                        })}
                        {isGenerating ? (
                            <View style={{ height: currentSpacerHeight }} />
                        ) : null}
                    </ScrollView>
                )}

                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.composerFadeWrap,
                        {
                            height: insets.bottom + 158,
                            transform: [{ translateY: composerTranslateY }],
                        },
                    ]}
                >
                    <Svg
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                        viewBox="0 0 1 1"
                        accessible={false}
                    >
                        <Defs>
                            <LinearGradient id="composer-bottom-fade" x1="0%" y1="0%" x2="0%" y2="100%">
                                <Stop offset="0%" stopColor={bg} stopOpacity="0" />
                                <Stop offset="24%" stopColor={bg} stopOpacity="0.34" />
                                <Stop offset="50%" stopColor={bg} stopOpacity="0.78" />
                                <Stop offset="76%" stopColor={bg} stopOpacity="0.96" />
                                <Stop offset="100%" stopColor={bg} stopOpacity="1" />
                            </LinearGradient>
                        </Defs>
                        <Rect x={0} y={0} width={1} height={1} fill="url(#composer-bottom-fade)" />
                    </Svg>
                </Animated.View>

                {modeMenuOpen ? (
                    <Pressable
                        style={styles.modeBackdropOverlay}
                        onPress={() => toggleModeMenu(false)}
                        accessibilityLabel="Close mode selector"
                    />
                ) : null}

                <Animated.View
                    pointerEvents="box-none"
                    style={[
                        styles.composerFloatWrap,
                        {
                            left: insets.left + 16,
                            right: insets.right + 16,
                            bottom: insets.bottom + 14,
                            transform: [{ translateY: composerTranslateY }],
                        },
                    ]}
                >
                    {messages.length > 0 ? (
                        <Animated.View
                            pointerEvents={showScrollDown ? 'auto' : 'none'}
                            style={[
                                styles.scrollDownWrap,
                                {
                                    opacity: scrollBtnAnim,
                                    transform: [
                                        {
                                            scale: scrollBtnAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.8, 1],
                                            }),
                                        },
                                        {
                                            translateY: scrollBtnAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [8, 0],
                                            }),
                                        },
                                    ],
                                },
                            ]}
                        >
                            <TactilePillButton
                                onPress={handleScrollToBottom}
                                accessibilityLabel="Scroll to bottom"
                                isDark={isDark}
                                radius={18}
                                style={[
                                    styles.scrollDownBtn,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(38, 39, 43, 0.82)'
                                            : 'rgba(245, 246, 248, 0.86)',
                                        borderColor: isDark
                                            ? 'rgba(255, 255, 255, 0.14)'
                                            : 'rgba(15, 23, 42, 0.1)',
                                    },
                                ]}
                            >
                                <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M6 9l6 6 6-6"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={2}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </Animated.View>
                    ) : null}

                    <View
                        style={[
                            styles.composerCard,
                            voiceListening ? styles.composerCardListening : null,
                            { backgroundColor: composerBg },
                            !isDark && styles.composerShadow,
                        ]}
                    >
                        <Animated.View
                            pointerEvents={voiceListening ? 'none' : 'auto'}
                            style={{
                                opacity: voiceAnim.interpolate({
                                    inputRange: [0, 0.55, 1],
                                    outputRange: [1, 0, 0],
                                }),
                                transform: [
                                    {
                                        scale: voiceAnim.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [1, 0.96],
                                        }),
                                    },
                                ],
                            }}
                        >
                        {pendingAttachments.length > 0 ? (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.composerAttachStrip}
                            >
                                {pendingAttachments.map((att) => (
                                    <View
                                        key={att.id}
                                        style={[
                                            styles.composerAttachTile,
                                            { backgroundColor: isDark ? '#2F3136' : '#F1F2F4' },
                                        ]}
                                    >
                                        {att.kind === 'image' && att.uri ? (
                                            <Image
                                                source={{ uri: att.uri }}
                                                style={styles.composerAttachImg}
                                                resizeMode="cover"
                                            />
                                        ) : (
                                            <View style={styles.composerAttachFileInner}>
                                                <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                                    <Path
                                                        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                                                        fill={att.kind === 'pdf' ? '#EF4444' : '#3B82F6'}
                                                    />
                                                    <Path d="M14 2v6h6" fill="rgba(255,255,255,0.35)" />
                                                </Svg>
                                                <Text
                                                    numberOfLines={2}
                                                    style={[styles.composerAttachFileName, { color: textPrimary }]}
                                                >
                                                    {att.name}
                                                </Text>
                                            </View>
                                        )}
                                        <Pressable
                                            onPress={() => {
                                                triggerHaptic('tap');
                                                setPendingAttachments((prev) =>
                                                    prev.filter((p) => p.id !== att.id),
                                                );
                                            }}
                                            hitSlop={6}
                                            style={styles.composerAttachRemove}
                                        >
                                            <Svg width={11} height={11} viewBox="0 0 24 24" accessible={false}>
                                                <Path
                                                    d="M18 6L6 18M6 6l12 12"
                                                    stroke="#FFFFFF"
                                                    strokeWidth={2.8}
                                                    strokeLinecap="round"
                                                />
                                            </Svg>
                                        </Pressable>
                                    </View>
                                ))}
                                {pendingAttachments.length < 3 ? (
                                    <Pressable
                                        onPress={() => {
                                            Keyboard.dismiss();
                                            setMediaSheetOpen(true);
                                        }}
                                        style={[
                                            styles.composerAttachAddTile,
                                            { backgroundColor: isDark ? '#2F3136' : '#F1F2F4' },
                                        ]}
                                    >
                                        <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                                            <Path
                                                d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7M16 5h6M19 2v6M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21"
                                                fill="none"
                                                stroke={mutedColor}
                                                strokeWidth={1.7}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </Svg>
                                    </Pressable>
                                ) : null}
                            </ScrollView>
                        ) : null}
                        <Pressable
                            onPress={() => {
                                if (modeMenuOpen) toggleModeMenu(false);
                                inputRef.current?.focus();
                            }}
                            style={styles.inputTapArea}
                        >
                            <TextInput
                                ref={inputRef}
                                value={input}
                                onChangeText={setInput}
                                onFocus={() => {
                                    if (modeMenuOpen) toggleModeMenu(false);
                                }}
                                editable={!settingsOpen}
                                placeholder={messages.length > 0 ? 'Reply...' : 'Ask Rivo AI...'}
                                placeholderTextColor={mutedColor}
                                selectionColor={accentBlue}
                                multiline
                                maxLength={2000}
                                style={[styles.composerInput, { color: textPrimary }]}
                            />
                        </Pressable>

                        <View style={styles.composerActions}>
                            <TactilePillButton
                                onPress={() => {
                                    Keyboard.dismiss();
                                    setMediaSheetOpen(true);
                                }}
                                accessibilityLabel="Attach"
                                isDark={isDark}
                                radius={19}
                                style={[styles.circleAction, { borderColor: actionBorder }]}
                            >
                                <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M12 5v14M5 12h14"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </TactilePillButton>

                            <View style={styles.composerRight}>
                                <TactilePillButton
                                    onPress={() => {
                                        Keyboard.dismiss();
                                        setContextSheetOpen(true);
                                    }}
                                    accessibilityLabel={`Context window ${contextStats.percent}% used`}
                                    isDark={isDark}
                                    radius={19}
                                    style={styles.contextRingBtn}
                                >
                                    <Svg width={26} height={26} viewBox="0 0 26 26" accessible={false}>
                                        <Circle
                                            cx={13}
                                            cy={13}
                                            r={10.5}
                                            fill="none"
                                            stroke={isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)'}
                                            strokeWidth={2.8}
                                        />
                                        <Circle
                                            cx={13}
                                            cy={13}
                                            r={10.5}
                                            fill="none"
                                            stroke={contextRingColor}
                                            strokeWidth={2.8}
                                            strokeDasharray={`${2 * Math.PI * 10.5} ${2 * Math.PI * 10.5}`}
                                            strokeDashoffset={2 * Math.PI * 10.5 * (1 - Math.max(0.04, contextStats.percent / 100))}
                                            strokeLinecap="round"
                                            transform="rotate(-90 13 13)"
                                        />
                                    </Svg>
                                </TactilePillButton>

                                <View style={styles.modePillSlot}>
                                    <Animated.View
                                        pointerEvents={modeMenuOpen ? 'none' : 'auto'}
                                        style={{
                                            opacity: modeMenuAnim.interpolate({
                                                inputRange: [0, 0.25],
                                                outputRange: [1, 0],
                                                extrapolate: 'clamp',
                                            }),
                                            transform: [
                                                {
                                                    scale: modeMenuAnim.interpolate({
                                                        inputRange: [0, 0.3],
                                                        outputRange: [1, 1.12],
                                                        extrapolate: 'clamp',
                                                    }),
                                                },
                                            ],
                                        }}
                                    >
                                        <TactilePillButton
                                            onPress={() => toggleModeMenu(true)}
                                            accessibilityLabel={`Mode ${mode}`}
                                            isDark={isDark}
                                            radius={19}
                                            horizontalPadding={15}
                                            style={[styles.modePill, { borderColor: actionBorder }]}
                                        >
                                            <Text numberOfLines={1} style={[styles.modePillText, { color: textPrimary }]}>
                                                {mode}
                                            </Text>
                                        </TactilePillButton>
                                    </Animated.View>

                                    <Animated.View
                                        pointerEvents={modeMenuOpen ? 'auto' : 'none'}
                                        style={[
                                            styles.modeMorphBox,
                                            {
                                                backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
                                                borderColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.14)'
                                                    : 'rgba(60, 60, 67, 0.14)',
                                                opacity: modeMenuAnim.interpolate({
                                                    inputRange: [0, 0.14, 1],
                                                    outputRange: [0, 0.92, 1],
                                                }),
                                                transform: [
                                                    {
                                                        translateX: modeMenuAnim.interpolate({
                                                            inputRange: [0, 1],
                                                            outputRange: [38, 0],
                                                        }),
                                                    },
                                                    {
                                                        translateY: modeMenuAnim.interpolate({
                                                            inputRange: [0, 1],
                                                            outputRange: [41, 0],
                                                        }),
                                                    },
                                                    {
                                                        scaleX: modeMenuAnim.interpolate({
                                                            inputRange: [0, 1],
                                                            outputRange: [0.39, 1],
                                                        }),
                                                    },
                                                    {
                                                        scaleY: modeMenuAnim.interpolate({
                                                            inputRange: [0, 1],
                                                            outputRange: [0.32, 1],
                                                        }),
                                                    },
                                                ],
                                            },
                                        ]}
                                    >
                                        <View style={styles.modeMorphPanelFace}>
                                            {(
                                                [
                                                    {
                                                        key: 'Instant' as const,
                                                        title: 'Instant',
                                                        description: 'Fast, direct replies',
                                                    },
                                                    {
                                                        key: 'Thinking' as const,
                                                        title: 'Thinking',
                                                        description: 'Step-by-step reasoning',
                                                    },
                                                ] as const
                                            ).map((opt, idx) => {
                                                const selected = mode === opt.key;
                                                return (
                                                    <Pressable
                                                        key={opt.key}
                                                        onPress={() => {
                                                            triggerHaptic('select');
                                                            setMode(opt.key);
                                                            toggleModeMenu(false);
                                                        }}
                                                        android_ripple={{
                                                            color: isDark
                                                                ? 'rgba(255, 255, 255, 0.07)'
                                                                : 'rgba(15, 23, 42, 0.05)',
                                                        }}
                                                        style={[
                                                            styles.modeOptionRow,
                                                            idx === 0 && {
                                                                borderBottomWidth: StyleSheet.hairlineWidth,
                                                                borderBottomColor: isDark
                                                                    ? 'rgba(255, 255, 255, 0.1)'
                                                                    : 'rgba(60, 60, 67, 0.12)',
                                                            },
                                                        ]}
                                                    >
                                                        <View style={styles.modeOptionTextCol}>
                                                            <Text
                                                                style={[
                                                                    styles.modeOptionTitle,
                                                                    { color: selected ? accentBlue : textPrimary },
                                                                ]}
                                                            >
                                                                {opt.title}
                                                            </Text>
                                                            <Text style={[styles.modeOptionDesc, { color: mutedColor }]}>
                                                                {opt.description}
                                                            </Text>
                                                        </View>
                                                        {selected ? (
                                                            <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                                                <Path
                                                                    d="M5 13l4 4L19 7"
                                                                    fill="none"
                                                                    stroke={accentBlue}
                                                                    strokeWidth={2.3}
                                                                    strokeLinecap="round"
                                                                    strokeLinejoin="round"
                                                                />
                                                            </Svg>
                                                        ) : null}
                                                    </Pressable>
                                                );
                                            })}
                                        </View>
                                    </Animated.View>
                                </View>

                                <TactilePillButton
                                    onPress={() => {
                                        if (modeMenuOpen) toggleModeMenu(false);
                                        startVoiceListening();
                                    }}
                                    accessibilityLabel="Voice input"
                                    isDark={isDark}
                                    radius={19}
                                    style={[styles.circleAction, { borderColor: actionBorder }]}
                                >
                                    <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                        <Rect
                                            x={9}
                                            y={2.5}
                                            width={6}
                                            height={11.5}
                                            rx={3}
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.75}
                                        />
                                        <Path
                                            d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7"
                                            fill="none"
                                            stroke={textPrimary}
                                            strokeWidth={1.75}
                                            strokeLinecap="round"
                                        />
                                    </Svg>
                                </TactilePillButton>

                                <TactilePillButton
                                    onPress={
                                        isGenerating
                                            ? () => {
                                                triggerHaptic('stop');
                                                if (activeChatIdRef.current) {
                                                    cancelledChatIdsRef.current.add(activeChatIdRef.current);
                                                }
                                                stopLocalGeneration();
                                                cancelLocalImageGeneration();
                                            }
                                            : hasText
                                                ? handleSend
                                                : handleVoiceCallPress
                                    }
                                    accessibilityLabel={
                                        isGenerating
                                            ? 'Stop generating'
                                            : hasText
                                                ? 'Send message'
                                                : 'Start voice call'
                                    }
                                    isDark={isDark}
                                    radius={19}
                                    rippleColor="rgba(255, 255, 255, 0.24)"
                                    style={[styles.primaryAction, { backgroundColor: accentBlue }]}
                                >
                                    {isGenerating ? (
                                        <View style={styles.stopSquare} />
                                    ) : (
                                        <View style={styles.primaryIconStack} pointerEvents="none">
                                            <Animated.View
                                                style={[
                                                    styles.primaryIconLayer,
                                                    {
                                                        opacity: waveformOpacity,
                                                        transform: [
                                                            { scale: waveformScale },
                                                            { rotate: waveformRotate },
                                                        ],
                                                    },
                                                ]}
                                            >
                                                <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                                                    <Path
                                                        d="M5 10v4M9.5 6v12M14.5 4v16M19 8.5v7"
                                                        stroke="#FFFFFF"
                                                        strokeWidth={2.1}
                                                        strokeLinecap="round"
                                                    />
                                                </Svg>
                                            </Animated.View>
                                            <Animated.View
                                                style={[
                                                    styles.primaryIconLayer,
                                                    {
                                                        opacity: sendOpacity,
                                                        transform: [
                                                            { scale: sendScale },
                                                            { rotate: sendRotate },
                                                        ],
                                                    },
                                                ]}
                                            >
                                                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                                    <Path
                                                        d="M12 19V5M6 11l6-6 6 6"
                                                        fill="none"
                                                        stroke="#FFFFFF"
                                                        strokeWidth={2.4}
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                    />
                                                </Svg>
                                            </Animated.View>
                                        </View>
                                    )}
                                </TactilePillButton>
                            </View>
                        </View>
                        </Animated.View>

                        {voiceBarMounted ? (
                        <Animated.View
                            pointerEvents={voiceListening ? 'auto' : 'none'}
                            style={[
                                styles.voiceBarOverlay,
                                {
                                    opacity: voiceAnim.interpolate({
                                        inputRange: [0, 0.35, 1],
                                        outputRange: [0, 0, 1],
                                    }),
                                    transform: [
                                        {
                                            scale: voiceAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.95, 1],
                                            }),
                                        },
                                    ],
                                },
                            ]}
                        >
                            <Pressable
                                onPress={cancelVoiceListening}
                                accessibilityLabel="Cancel voice input"
                                android_ripple={{
                                    color: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)',
                                    borderless: true,
                                }}
                                style={styles.voiceCancelBtn}
                            >
                                <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M18 6L6 18M6 6l12 12"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={2}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </Pressable>

                            <Text style={[styles.voiceTimerText, { color: mutedColor }]}>
                                {`${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')}`}
                            </Text>

                            <View style={styles.voiceEqRow}>
                                {eqBars.map((bar, idx) => {
                                    const edgeOpacity =
                                        idx < 2 || idx >= eqBars.length - 2
                                            ? 0.45
                                            : idx < 4 || idx >= eqBars.length - 4
                                                ? 0.72
                                                : 1;
                                    return (
                                        <Animated.View
                                            key={idx}
                                            style={[
                                                styles.voiceEqBar,
                                                {
                                                    backgroundColor: textPrimary,
                                                    opacity: edgeOpacity,
                                                    transform: [{ scaleY: bar }],
                                                },
                                            ]}
                                        />
                                    );
                                })}
                            </View>

                            <Pressable
                                onPress={stopVoiceListening}
                                accessibilityLabel="Stop listening"
                                android_ripple={{
                                    color: isDark ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.2)',
                                    borderless: true,
                                }}
                                style={[
                                    styles.voiceStopBtn,
                                    {
                                        backgroundColor: isDark
                                            ? '#FFFFFF'
                                            : '#111827',
                                    },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.voiceStopSquare,
                                        {
                                            backgroundColor: isDark
                                                ? '#141517'
                                                : '#FFFFFF',
                                        },
                                    ]}
                                />
                            </Pressable>
                        </Animated.View>
                        ) : null}
                    </View>
                </Animated.View>
            </Animated.View>

            <Animated.View
                pointerEvents={menuOpen ? 'auto' : 'none'}
                style={[
                    styles.drawerDimOverlay,
                    {
                        opacity: drawerDimOpacity,
                        transform: [{ translateX: mainTranslateX }],
                    },
                ]}
            >
                <Pressable
                    style={styles.drawerDimTap}
                    onPress={() => animateDrawer(false)}
                    accessibilityLabel="Close menu"
                />
            </Animated.View>

            <Animated.View
                pointerEvents={menuOpen ? 'auto' : 'none'}
                style={[
                    styles.drawerPanel,
                    {
                        width: drawerWidth,
                        backgroundColor: drawerBg,
                        paddingTop: insets.top + 10,
                        paddingBottom: insets.bottom + 14,
                        paddingLeft: insets.left,
                        transform: [{ translateX: drawerTranslateX }],
                    },
                ]}
            >
                <View style={styles.drawerTopRow}>
                    <View
                        style={[
                            styles.drawerSearchPill,
                            { backgroundColor: drawerSurface },
                        ]}
                    >
                        <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35"
                                fill="none"
                                stroke={mutedColor}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <TextInput
                            value={drawerSearch}
                            onChangeText={setDrawerSearch}
                            editable={!settingsOpen}
                            placeholder="Search"
                            placeholderTextColor={mutedColor}
                            selectionColor={accentBlue}
                            style={[styles.drawerSearchInput, { color: textPrimary }]}
                        />
                    </View>
                </View>

                <ScrollView
                    style={styles.drawerScroll}
                    contentContainerStyle={styles.drawerScrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    <Pressable
                        onPress={handleNewChat}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.drawerNavItem}
                    >
                        <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M11 4.5H7.2A3.2 3.2 0 0 0 4 7.7v9.1A3.2 3.2 0 0 0 7.2 20h9.1a3.2 3.2 0 0 0 3.2-3.2V13"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={1.85}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                            <Path
                                d="M18.2 3.3a2 2 0 0 1 2.83 2.83L12.1 15.05l-3.4.65.65-3.4 8.85-9z"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={1.85}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <Text style={[styles.drawerNavText, { color: textPrimary }]}>
                            New chat
                        </Text>
                    </Pressable>

                    <Pressable
                        onPress={() => {
                            triggerHaptic('tap');
                            Keyboard.dismiss();
                            animateDrawer(false);
                            setAppMediaSheetOpen(true);
                        }}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.drawerNavItem}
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
                        <Text style={[styles.drawerNavText, { color: textPrimary }]}>
                            Media
                        </Text>
                    </Pressable>

                    <Pressable
                        onPress={() => {
                            triggerHaptic('tap');
                            Keyboard.dismiss();
                            setModelDropdownOpen(false);
                            animateDrawer(false);
                            setModelsOpen(true);
                        }}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.drawerNavItem}
                    >
                        <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                            <Path
                                d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={1.85}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <Text style={[styles.drawerNavText, { color: textPrimary }]}>
                            Models
                        </Text>
                    </Pressable>

                    <Pressable
                        onPress={() => {
                            triggerHaptic('tap');
                            animateDrawer(false);
                            setUsageSheetOpen(true);
                        }}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.drawerNavItem}
                    >
                        <Svg width={21} height={21} viewBox="0 0 24 24" accessible={false}>
                            <Circle
                                cx={12}
                                cy={12}
                                r={8.5}
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={1.85}
                            />
                            <Path
                                d="M12 7.5V12l3 2"
                                fill="none"
                                stroke={textPrimary}
                                strokeWidth={1.85}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </Svg>
                        <Text style={[styles.drawerNavText, { color: textPrimary }]}>
                            Tokens used
                        </Text>
                        <View
                            style={[
                                styles.drawerUsagePill,
                                {
                                    backgroundColor: isDark
                                        ? 'rgba(255, 255, 255, 0.09)'
                                        : 'rgba(15, 23, 42, 0.07)',
                                },
                            ]}
                        >
                            <Text style={[styles.drawerUsagePillText, { color: accentBlue }]}>
                                {formatTokenCount(tokenUsage.totalTokens)}
                            </Text>
                        </View>
                    </Pressable>

                    <Text style={[styles.drawerSectionTitle, { color: mutedColor }]}>
                        Chats
                    </Text>

                    {filteredSavedChats.length === 0 ? (
                        <View style={styles.drawerChatItem}>
                            <Text style={[styles.drawerChatText, { color: mutedColor }]}>
                                {drawerSearch.trim() ? 'No matching chats' : 'No chats yet'}
                            </Text>
                        </View>
                    ) : (
                        filteredSavedChats.map((session) => {
                            const isSelected = session.id === activeChatId;
                            const isMenuOpen = chatMenuId === session.id;
                            const activeTask = ongoingTasks[session.id];
                            const dangerRed = isDark ? '#F87171' : '#DC2626';
                            return (
                                <View
                                    key={session.id}
                                    style={[
                                        styles.drawerChatRowWrap,
                                        isMenuOpen && { zIndex: 60, elevation: 12 },
                                    ]}
                                >
                                    <Pressable
                                        onPress={() => {
                                            if (chatMenuId) {
                                                closeChatMenu();
                                                return;
                                            }
                                            handleOpenSavedChat(session);
                                        }}
                                        onLongPress={(e) => {
                                            triggerHaptic('tap');
                                            if (chatMenuId === session.id) {
                                                closeChatMenu();
                                                return;
                                            }
                                            const { pageY, locationY } = e.nativeEvent;
                                            const fallbackTop = pageY - locationY + 48;
                                            const target = e.currentTarget as unknown as {
                                                measureInWindow?: (
                                                    cb: (x: number, y: number, w: number, h: number) => void,
                                                ) => void;
                                            };
                                            if (target?.measureInWindow) {
                                                target.measureInWindow((x, y, _w, h) => {
                                                    openChatMenu(session.id, {
                                                        top: (Number.isFinite(y) ? y + h + 4 : fallbackTop),
                                                        left: Math.max(insets.left + 16, Number.isFinite(x) ? x + 12 : insets.left + 26),
                                                    });
                                                });
                                            } else {
                                                openChatMenu(session.id, {
                                                    top: fallbackTop,
                                                    left: insets.left + 26,
                                                });
                                            }
                                        }}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={[
                                            styles.drawerChatItem,
                                            (isSelected || isMenuOpen) && {
                                                backgroundColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.06)',
                                            },
                                        ]}
                                    >
                                        <Text
                                            numberOfLines={1}
                                            style={[
                                                styles.drawerChatText,
                                                {
                                                    color: textPrimary,
                                                    fontWeight: isSelected ? '600' : '400',
                                                    flex: 1,
                                                },
                                            ]}
                                        >
                                            {session.title}
                                        </Text>
                                        {activeTask ? (
                                            <View
                                                style={[
                                                    styles.drawerTaskPill,
                                                    {
                                                        backgroundColor: isDark
                                                            ? 'rgba(255, 255, 255, 0.09)'
                                                            : 'rgba(15, 23, 42, 0.07)',
                                                    },
                                                ]}
                                            >
                                                <UniversalLoader
                                                    size="mini"
                                                    color={accentBlue}
                                                    label={activeTask.label}
                                                />
                                                <Text
                                                    style={[
                                                        styles.drawerTaskPillText,
                                                        { color: accentBlue },
                                                    ]}
                                                >
                                                    {activeTask.label}
                                                </Text>
                                            </View>
                                        ) : null}
                                        {session.pinned ? (
                                            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                                <Path
                                                    d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
                                                    fill="none"
                                                    stroke={mutedColor}
                                                    strokeWidth={1.7}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    transform="rotate(45 12 12)"
                                                />
                                            </Svg>
                                        ) : null}
                                    </Pressable>
                                </View>
                            );
                        })
                    )}
                </ScrollView>

                <View style={styles.drawerFooter}>
                    <Pressable
                        onPress={() => {
                            inputRef.current?.blur();
                            Keyboard.dismiss();
                            animateDrawer(false);
                            setSettingsOpen(true);
                        }}
                        android_ripple={{
                            color: isDark
                                ? 'rgba(255, 255, 255, 0.07)'
                                : 'rgba(15, 23, 42, 0.05)',
                        }}
                        style={styles.drawerUserPill}
                    >
                        {photoUrl ? (
                            <Image source={{ uri: photoUrl }} style={styles.drawerUserAvatar} />
                        ) : (
                            <View style={[styles.drawerUserFallback, { backgroundColor: accentBlue }]}>
                                <Text style={styles.drawerUserInitial}>
                                    {displayName.slice(0, 1).toUpperCase()}
                                </Text>
                            </View>
                        )}
                        <Text
                            numberOfLines={1}
                            style={[styles.drawerUserName, { color: textPrimary }]}
                        >
                            {displayName}
                        </Text>
                    </Pressable>

                    <View style={styles.drawerFooterActions}>
                        <View style={!isDark ? styles.headerShadowWrap : undefined}>
                            <TactilePillButton
                                onPress={() => {
                                    inputRef.current?.blur();
                                    Keyboard.dismiss();
                                    animateDrawer(false);
                                    setSettingsOpen(true);
                                }}
                                accessibilityLabel="Settings"
                                isDark={isDark}
                                radius={22}
                                style={[
                                    styles.drawerCircleBtn,
                                    { backgroundColor: isDark ? drawerSurface : '#FFFFFF' },
                                ]}
                            >
                                <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.65}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </TactilePillButton>
                        </View>
                    </View>
                </View>
            </Animated.View>

            {chatMenuId ? (() => {
                const menuSession = savedChats.find((c) => c.id === chatMenuId);
                if (!menuSession) return null;
                const dangerRed = isDark ? '#F87171' : '#DC2626';
                const rippleColor = isDark
                    ? 'rgba(255, 255, 255, 0.07)'
                    : 'rgba(15, 23, 42, 0.05)';
                return (
                    <View style={styles.chatContextOverlay} pointerEvents="box-none">
                        <Pressable
                            style={styles.chatContextBackdrop}
                            onPress={() => closeChatMenu()}
                            accessibilityLabel="Close chat options"
                        />
                        <Animated.View
                            style={[
                                styles.chatContextMenu,
                                {
                                    top: chatMenuAnchor.top,
                                    left: chatMenuAnchor.left,
                                    backgroundColor: isDark ? '#202226' : '#FFFFFF',
                                    borderColor: isDark
                                        ? 'rgba(255, 255, 255, 0.09)'
                                        : 'rgba(15, 23, 42, 0.08)',
                                    opacity: chatMenuAnim,
                                    transform: [
                                        {
                                            translateY: chatMenuAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [-8, 0],
                                            }),
                                        },
                                        {
                                            scale: chatMenuAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.92, 1],
                                            }),
                                        },
                                    ],
                                },
                            ]}
                        >
                            <Text style={[styles.chatContextDate, { color: mutedColor }]}>
                                {formatChatMenuDate(menuSession.updatedAt)}
                            </Text>
                            <View
                                style={[
                                    styles.chatContextDivider,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.08)'
                                            : 'rgba(15, 23, 42, 0.08)',
                                    },
                                ]}
                            />
                            <Pressable
                                onPress={() => handleTogglePinSavedChat(menuSession.id)}
                                android_ripple={{ color: rippleColor }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                    {menuSession.pinned ? 'Unpin' : 'Pin'}
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
                                        fill={menuSession.pinned ? textPrimary : 'none'}
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        transform="rotate(45 12 12)"
                                    />
                                </Svg>
                            </Pressable>
                            <View
                                style={[
                                    styles.chatContextDivider,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.08)'
                                            : 'rgba(15, 23, 42, 0.08)',
                                    },
                                ]}
                            />
                            <Pressable
                                onPress={() => handleOpenRenameChat(menuSession)}
                                android_ripple={{ color: rippleColor }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: textPrimary }]}>
                                    Rename
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5ZM15 5l4 4"
                                        fill="none"
                                        stroke={textPrimary}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                            <View
                                style={[
                                    styles.chatContextDivider,
                                    {
                                        backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.08)'
                                            : 'rgba(15, 23, 42, 0.08)',
                                    },
                                ]}
                            />
                            <Pressable
                                onPress={() => handleDeleteSavedChat(menuSession.id)}
                                android_ripple={{ color: rippleColor }}
                                style={styles.chatContextRow}
                            >
                                <Text style={[styles.chatContextLabel, { color: dangerRed }]}>
                                    Delete chat
                                </Text>
                                <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"
                                        fill="none"
                                        stroke={dangerRed}
                                        strokeWidth={1.75}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </Svg>
                            </Pressable>
                        </Animated.View>
                    </View>
                );
            })() : null}

            {modelDropdownOpen ? (
                <View style={styles.modelDropdownOverlay} pointerEvents="box-none">
                    <Pressable
                        style={styles.modelDropdownBackdrop}
                        onPress={() => setModelDropdownOpen(false)}
                    />
                    <Animated.View
                        style={[
                            styles.modelDropdownCard,
                            {
                                top: insets.top + 60,
                                right: insets.right + 16,
                                backgroundColor: isDark ? '#242528' : '#FFFFFF',
                                borderColor: isDark
                                    ? 'rgba(255, 255, 255, 0.1)'
                                    : 'rgba(15, 23, 42, 0.1)',
                                opacity: dropdownAnim,
                                transform: [
                                    { translateY: dropdownTranslateY },
                                    { scale: dropdownScale },
                                ],
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.modelSearchWrap,
                                {
                                    borderBottomColor: isDark
                                        ? 'rgba(255, 255, 255, 0.08)'
                                        : 'rgba(15, 23, 42, 0.08)',
                                },
                            ]}
                        >
                            <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35"
                                    fill="none"
                                    stroke={mutedColor}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                            <TextInput
                                value={modelSearch}
                                onChangeText={setModelSearch}
                                placeholder="Find model..."
                                placeholderTextColor={mutedColor}
                                selectionColor={accentBlue}
                                style={[styles.modelSearchInput, { color: textPrimary }]}
                            />
                            {modelSearch.length > 0 ? (
                                <Pressable
                                    onPress={() => setModelSearch('')}
                                    hitSlop={8}
                                    accessibilityLabel="Clear search"
                                >
                                    <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
                                        <Path
                                            d="M18 6L6 18M6 6l12 12"
                                            stroke={mutedColor}
                                            strokeWidth={2}
                                            strokeLinecap="round"
                                        />
                                    </Svg>
                                </Pressable>
                            ) : null}
                        </View>

                        <FlatList
                            data={filteredChatModels}
                            keyExtractor={(item) => item.id}
                            style={[
                                styles.modelDropdownList,
                                {
                                    maxHeight: Math.min(
                                        312,
                                        Math.round(Dimensions.get('window').height * 0.44),
                                    ),
                                },
                            ]}
                            keyboardShouldPersistTaps="handled"
                            nestedScrollEnabled
                            showsVerticalScrollIndicator={filteredChatModels.length > 5}
                            initialNumToRender={10}
                            maxToRenderPerBatch={10}
                            windowSize={5}
                            removeClippedSubviews
                            getItemLayout={(_data, index) => ({
                                length: DROPDOWN_ROW_HEIGHT,
                                offset: DROPDOWN_ROW_HEIGHT * index,
                                index,
                            })}
                            ListEmptyComponent={
                                <View style={styles.modelEmptyRow}>
                                    <Text style={[styles.modelEmptyText, { color: mutedColor }]}>
                                        {chatModels.length === 0
                                            ? 'No chat models downloaded'
                                            : 'No matching models'}
                                    </Text>
                                </View>
                            }
                            renderItem={({ item: m }) => {
                                const selected = m.id === activeChatModel?.id;
                                return (
                                    <Pressable
                                        onPress={() => handleSelectChatModel(m.id)}
                                        android_ripple={{
                                            color: isDark
                                                ? 'rgba(255, 255, 255, 0.07)'
                                                : 'rgba(15, 23, 42, 0.05)',
                                        }}
                                        style={[
                                            styles.modelOptionRow,
                                            selected && {
                                                backgroundColor: isDark
                                                    ? 'rgba(255, 255, 255, 0.06)'
                                                    : 'rgba(15, 23, 42, 0.04)',
                                            },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.modelOptionLogoWrap,
                                                {
                                                    backgroundColor: isDark
                                                        ? 'rgba(255, 255, 255, 0.06)'
                                                        : 'rgba(15, 23, 42, 0.05)',
                                                },
                                            ]}
                                        >
                                            <Image
                                                source={m.logo}
                                                style={styles.modelOptionLogo}
                                                resizeMode="contain"
                                            />
                                        </View>
                                        <View style={styles.modelOptionCopy}>
                                            <Text numberOfLines={1} style={[styles.modelOptionText, { color: textPrimary }]}>
                                                {m.name}
                                            </Text>
                                            <Text numberOfLines={2} style={[styles.modelOptionSummary, { color: mutedColor }]}>
                                                {m.summary || 'Custom model for local chat'}
                                            </Text>
                                        </View>
                                        {selected ? (
                                            <Svg
                                                width={16}
                                                height={16}
                                                viewBox="0 0 24 24"
                                                accessible={false}
                                            >
                                                <Path
                                                    d="M5 13l4 4L19 7"
                                                    fill="none"
                                                    stroke={accentBlue}
                                                    strokeWidth={2.2}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            </Svg>
                                        ) : m.params ? (
                                            <Text
                                                style={[
                                                    styles.modelOptionParams,
                                                    { color: mutedColor },
                                                ]}
                                            >
                                                {m.params}
                                            </Text>
                                        ) : null}
                                    </Pressable>
                                );
                            }}
                        />

                        <Pressable
                            onPress={() => {
                                setModelDropdownOpen(false);
                                setModelsOpen(true);
                            }}
                            android_ripple={{
                                color: isDark
                                    ? 'rgba(255, 255, 255, 0.07)'
                                    : 'rgba(15, 23, 42, 0.05)',
                            }}
                            style={[
                                styles.modelManageRow,
                                {
                                    borderTopColor: isDark
                                        ? 'rgba(255, 255, 255, 0.08)'
                                        : 'rgba(15, 23, 42, 0.08)',
                                },
                            ]}
                        >
                            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M12 5v14M5 12h14"
                                    stroke={accentBlue}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                />
                            </Svg>
                            <Text style={[styles.modelManageText, { color: accentBlue }]}>
                                Download & Manage Models
                            </Text>
                        </Pressable>
                    </Animated.View>
                </View>
            ) : null}

            <BottomSheet
                visible={accountOpen}
                onClose={() => setAccountOpen(false)}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>Account</Text>
                }
            >
                <View style={styles.sheetContent}>
                    <View style={styles.profileRow}>
                        {photoUrl ? (
                            <Image source={{ uri: photoUrl }} style={styles.profileAvatar} />
                        ) : (
                            <View style={[styles.profileFallback, { backgroundColor: accentBlue }]}>
                                <Text style={styles.profileInitial}>
                                    {displayName.slice(0, 1).toUpperCase()}
                                </Text>
                            </View>
                        )}
                        <View style={styles.profileMeta}>
                            <Text style={[styles.profileName, { color: textPrimary }]}>
                                {displayName}
                            </Text>
                            {user?.email ? (
                                <Text style={[styles.profileEmail, { color: mutedColor }]}>
                                    {user.email}
                                </Text>
                            ) : null}
                        </View>
                    </View>

                    {onSignOut ? (
                        <View style={styles.signOutWrap}>
                            <TactilePillButton
                                onPress={handleSignOutPress}
                                disabled={signingOut}
                                accessibilityLabel="Sign out"
                                isDark={isDark}
                                radius={24}
                                fullWidth
                                style={[
                                    styles.signOutBtn,
                                    { backgroundColor: isDark ? '#202124' : '#F2F2F7' },
                                ]}
                            >
                                {signingOut ? (
                                    <UniversalLoader size="mini" color={textPrimary} />
                                ) : (
                                    <Text style={[styles.signOutText, { color: '#EF4444' }]}>
                                        Sign out
                                    </Text>
                                )}
                            </TactilePillButton>
                        </View>
                    ) : null}
                </View>
            </BottomSheet>

            <BottomSheet
                visible={Boolean(renameTarget)}
                onClose={() => setRenameTarget(null)}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>
                        Rename chat
                    </Text>
                }
            >
                <View style={styles.renameSheetBody}>
                    <View
                        style={[
                            styles.renameInputWrap,
                            {
                                backgroundColor: isDark ? '#242528' : '#F2F3F5',
                            },
                        ]}
                    >
                        <TextInput
                            value={renameDraft}
                            onChangeText={setRenameDraft}
                            placeholder="Chat name"
                            placeholderTextColor={mutedColor}
                            selectionColor={accentBlue}
                            autoFocus
                            returnKeyType="done"
                            onSubmitEditing={handleSubmitRenameChat}
                            style={[styles.renameInput, { color: textPrimary }]}
                        />
                        {renameDraft.length > 0 ? (
                            <Pressable
                                onPress={() => setRenameDraft('')}
                                hitSlop={8}
                                style={styles.renameClearBtn}
                            >
                                <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
                                    <Path
                                        d="M18 6L6 18M6 6l12 12"
                                        fill="none"
                                        stroke={mutedColor}
                                        strokeWidth={2}
                                        strokeLinecap="round"
                                    />
                                </Svg>
                            </Pressable>
                        ) : null}
                    </View>
                    <Pressable
                        onPress={handleSubmitRenameChat}
                        style={[
                            styles.renameSubmitBtn,
                            {
                                backgroundColor: accentBlue,
                                opacity: renameDraft.trim() ? 1 : 0.5,
                            },
                        ]}
                    >
                        <Text style={styles.renameSubmitText}>Rename</Text>
                    </Pressable>
                </View>
            </BottomSheet>

            <VoiceCallOverlay
                introVisible={voiceIntroVisible}
                callVisible={voiceCallVisible}
                isDark={isDark}
                accentColor={accentBlue}
                phase={voiceCallPhase}
                muted={voiceCallMuted}
                captions={voiceCaptions}
                rmsLevel={voiceCallRms}
                holdToSpeakMode={voiceCallHoldMode}
                statusHint={voiceCallHint}
                onHoldStart={handleVoiceCallHoldStart}
                onHoldEnd={handleVoiceCallHoldEnd}
                onInterrupt={interruptVoiceCallAi}
                models={chatModels}
                activeModel={activeChatModel}
                onSelectModel={(modelId) => {
                    handleSelectChatModel(modelId).catch(() => { });
                }}
                onOpenModels={() => {
                    endLiveVoiceCall();
                    setModelsOpen(true);
                }}
                sttSheetVisible={sttSheetVisible}
                sttStatus={sttDownloadStatus}
                sttProgress={sttDownloadProgress}
                sttDownloadedMb={sttDownloadedMb}
                sttTotalMb={sttTotalMb}
                sttSpeedMbps={sttSpeedMbps}
                sttError={sttDownloadError}
                onCloseSttSheet={() => {
                    sttPendingLaunchRef.current = false;
                    setSttSheetVisible(false);
                }}
                onStartSttDownload={handleStartSttDownload}
                onCancelSttDownload={handleCancelSttDownload}
                onCloseIntro={() => setVoiceIntroVisible(false)}
                onContinueIntro={async () => {
                    await markVoiceCallIntroSeen();
                    setVoiceIntroVisible(false);
                    await beginLiveVoiceCall();
                }}
                onEndCall={endLiveVoiceCall}
                onToggleMute={toggleVoiceCallMute}
                onSendTypedMessage={handleVoiceCallTurn}
                onOpenVoiceSettings={() => {
                    endLiveVoiceCall();
                    setSettingsOpen(true);
                }}
            />

            <SettingsPage
                visible={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                displayName={displayName}
                photoUrl={photoUrl}
                email={user?.email ?? null}
                profile={profile}
                recentTopics={savedChats.slice(0, 6).map((c) => c.title)}
                settings={appSettings}
                onChangeSettings={setAppSettings}
                onClearChats={() => {
                    setSavedChats([]);
                    setActiveChatId(null);
                    setMessages([]);
                    AsyncStorage.removeItem(SAVED_CHATS_KEY).catch(() => { });
                }}
                onClearMediaCache={() => {
                    setRecentMedia([]);
                    AsyncStorage.removeItem('@rivo_recent_media_v1').catch(() => { });
                }}
                onSignOut={onSignOut}
            />

            <BottomSheet
                visible={usageSheetOpen}
                onClose={() => {
                    setUsageSheetOpen(false);
                    setSelectedUsageDay(null);
                }}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>
                        Token Usage
                    </Text>
                }
            >
                {(() => {
                    const { weeks, activeDays, streak } = buildContributionWeeks(
                        tokenUsage.daily,
                        tokenUsage.firstUsedAt,
                        14,
                    );
                    const heatColors = isDark
                        ? ['#1E2228', '#0E4429', '#006D32', '#26A641', '#39D353']
                        : ['#EBEDF0', '#9BE9A8', '#40C463', '#30A14E', '#216E39'];
                    const sinceDate = new Date(tokenUsage.firstUsedAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                    });
                    const surfaceBg = isDark
                        ? 'rgba(255, 255, 255, 0.05)'
                        : 'rgba(15, 23, 42, 0.04)';
                    const showExact = tokenUsage.totalTokens >= 1000 && tokenUsage.totalTokens < 1e15;

                    return (
                        <View style={styles.ctxSheetContent}>
                            <View style={[styles.usageHeroCard, { backgroundColor: surfaceBg }]}>
                                <View style={styles.usageHeroValueRow}>
                                    <Text style={[styles.usageHeroValue, { color: textPrimary }]}>
                                        {formatTokenCount(tokenUsage.totalTokens)}
                                    </Text>
                                    <Text style={[styles.usageHeroSlash, { color: mutedColor }]}>
                                        /
                                    </Text>
                                    <Text
                                        style={[
                                            styles.usageHeroInfinity,
                                            { color: isDark ? '#F5B301' : '#D99100' },
                                        ]}
                                    >
                                        ∞
                                    </Text>
                                </View>
                                <Text style={[styles.usageHeroLabel, { color: mutedColor }]}>
                                    {showExact
                                        ? `${formatExactTokens(tokenUsage.totalTokens)} total tokens used`
                                        : 'Total tokens used'}
                                </Text>
                            </View>

                            <View style={styles.usageStatsRow}>
                                <View style={[styles.usageStatChip, { backgroundColor: surfaceBg }]}>
                                    <Text style={[styles.usageStatVal, { color: textPrimary }]}>
                                        {`${streak}d`}
                                    </Text>
                                    <Text style={[styles.usageStatKey, { color: mutedColor }]}>
                                        Streak
                                    </Text>
                                </View>
                                <View style={[styles.usageStatChip, { backgroundColor: surfaceBg }]}>
                                    <Text style={[styles.usageStatVal, { color: textPrimary }]}>
                                        {`${activeDays}`}
                                    </Text>
                                    <Text style={[styles.usageStatKey, { color: mutedColor }]}>
                                        Active days
                                    </Text>
                                </View>
                                <View style={[styles.usageStatChip, { backgroundColor: surfaceBg }]}>
                                    <Text
                                        numberOfLines={1}
                                        style={[styles.usageStatVal, { color: textPrimary }]}
                                    >
                                        {sinceDate}
                                    </Text>
                                    <Text style={[styles.usageStatKey, { color: mutedColor }]}>
                                        Since
                                    </Text>
                                </View>
                            </View>

                            <View style={[styles.heatmapCard, { backgroundColor: surfaceBg }]}>
                                <View style={styles.heatmapHeader}>
                                    <Text style={[styles.heatmapTitle, { color: textPrimary }]}>
                                        Activity
                                    </Text>
                                    <Text style={[styles.heatmapSub, { color: mutedColor }]}>
                                        {selectedUsageDay
                                            ? `${formatShortDate(selectedUsageDay.key)} · ${formatTokenCount(selectedUsageDay.tokens)} tokens`
                                            : 'Tap a square'}
                                    </Text>
                                </View>

                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.heatmapScrollContent}
                                >
                                    <View style={styles.heatmapGrid}>
                                        {weeks.map((week, wIdx) => (
                                            <View key={wIdx} style={styles.heatmapCol}>
                                                <Text
                                                    numberOfLines={1}
                                                    style={[styles.heatmapMonth, { color: mutedColor }]}
                                                >
                                                    {week.monthLabel}
                                                </Text>
                                                {week.days.map((day) => {
                                                    const isSelected = selectedUsageDay?.key === day.key;
                                                    return (
                                                        <Pressable
                                                            key={day.key}
                                                            disabled={day.isFuture}
                                                            onPress={() => {
                                                                triggerHaptic('tap');
                                                                setSelectedUsageDay({
                                                                    key: day.key,
                                                                    tokens: day.tokens,
                                                                });
                                                            }}
                                                            style={[
                                                                styles.heatmapCell,
                                                                {
                                                                    backgroundColor: day.isFuture
                                                                        ? 'transparent'
                                                                        : heatColors[day.level],
                                                                    borderColor: isSelected
                                                                        ? accentBlue
                                                                        : 'transparent',
                                                                    borderWidth: isSelected ? 1.5 : 0,
                                                                },
                                                            ]}
                                                        />
                                                    );
                                                })}
                                            </View>
                                        ))}
                                    </View>
                                </ScrollView>

                                <View style={styles.heatmapLegend}>
                                    <Text style={[styles.heatmapLegendText, { color: mutedColor }]}>
                                        Less
                                    </Text>
                                    {heatColors.map((c, idx) => (
                                        <View
                                            key={idx}
                                            style={[styles.heatmapLegendCell, { backgroundColor: c }]}
                                        />
                                    ))}
                                    <Text style={[styles.heatmapLegendText, { color: mutedColor }]}>
                                        More
                                    </Text>
                                </View>
                            </View>

                            <View style={[styles.usageListCard, { backgroundColor: surfaceBg }]}>
                                {[
                                    ['Chat LLM', `${tokenUsage.chatCount} replies`, tokenUsage.chatTokens],
                                    ['Image Reader', `${tokenUsage.visionCount} scans`, tokenUsage.visionTokens],
                                    ['Image Generator', `${tokenUsage.imageGenCount} images`, tokenUsage.imageGenTokens],
                                ].map(([label, sub, count], idx, arr) => (
                                    <View key={String(label)}>
                                        <View style={styles.usageRow}>
                                            <View style={styles.usageRowLeft}>
                                                <Text style={[styles.usageRowLabel, { color: textPrimary }]}>
                                                    {label}
                                                </Text>
                                                <Text style={[styles.usageRowSub, { color: mutedColor }]}>
                                                    {sub}
                                                </Text>
                                            </View>
                                            <Text style={[styles.usageRowValue, { color: accentBlue }]}>
                                                {formatTokenCount(Number(count))}
                                            </Text>
                                        </View>
                                        {idx < arr.length - 1 ? (
                                            <View
                                                style={[
                                                    styles.usageDivider,
                                                    {
                                                        backgroundColor: isDark
                                                            ? 'rgba(255, 255, 255, 0.08)'
                                                            : 'rgba(15, 23, 42, 0.08)',
                                                    },
                                                ]}
                                            />
                                        ) : null}
                                    </View>
                                ))}
                            </View>
                        </View>
                    );
                })()}
            </BottomSheet>

            <BottomSheet
                visible={appMediaSheetOpen}
                onClose={() => setAppMediaSheetOpen(false)}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>
                        Media
                    </Text>
                }
            >
                {(() => {
                    const realImages = recentMedia.filter((m) => m.kind === 'image' && Boolean(m.uri));
                    const allImages = realImages.length > 0 ? realImages : demoMediaItems;
                    const generatedImages = allImages.filter((m) => m.source === 'generated');
                    const usedImages = allImages.filter((m) => m.source !== 'generated');
                    const displayedImages =
                        mediaFilterTab === 'generated'
                            ? generatedImages
                            : mediaFilterTab === 'used'
                                ? usedImages
                                : allImages;
                    const totalBytes = allImages.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
                    const surfaceBg = isDark
                        ? 'rgba(255, 255, 255, 0.05)'
                        : 'rgba(15, 23, 42, 0.04)';
                    const activeChipBg = isDark
                        ? 'rgba(255, 255, 255, 0.14)'
                        : 'rgba(15, 23, 42, 0.1)';
                    const tileBg = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.06)';
                    const openMediaItem = (uri?: string) => {
                        if (!uri) return;
                        triggerHaptic('tap');
                        const mediaLib = NativeModules.RivoMediaLibrary as
                            | { openInGallery?: (u: string) => Promise<boolean> }
                            | undefined;
                        if (mediaLib?.openInGallery) {
                            mediaLib.openInGallery(uri).catch(() => {
                                Share.share({ url: uri, message: uri }).catch(() => { });
                            });
                            return;
                        }
                        Share.share({ url: uri, message: uri }).catch(() => { });
                    };

                    return (
                        <View style={styles.ctxSheetContent}>
                            <View style={[styles.usageHeroCard, { backgroundColor: surfaceBg }]}>
                                <Text style={[styles.mediaHeroValue, { color: textPrimary }]}>
                                    {formatBytes(totalBytes)}
                                </Text>
                                <Text style={[styles.usageHeroLabel, { color: mutedColor }]}>
                                    {`${allImages.length} ${allImages.length === 1 ? 'image' : 'images'} cached on device`}
                                </Text>
                            </View>

                            <View
                                style={styles.usageStatsRow}
                                onLayout={(e) => {
                                    const w = e.nativeEvent.layout.width;
                                    if (w > 0 && Math.abs(w - mediaTabsWidth) > 1) {
                                        setMediaTabsWidth(w);
                                    }
                                }}
                            >
                                <View pointerEvents="none" style={styles.mediaTabBgRow}>
                                    <View style={[styles.mediaTabBgChip, { backgroundColor: surfaceBg }]} />
                                    <View style={[styles.mediaTabBgChip, { backgroundColor: surfaceBg }]} />
                                    <View style={[styles.mediaTabBgChip, { backgroundColor: surfaceBg }]} />
                                </View>
                                {mediaTabsWidth > 0 ? (
                                    <Animated.View
                                        pointerEvents="none"
                                        style={[
                                            styles.mediaTabSlidingPill,
                                            {
                                                width: (mediaTabsWidth - 16) / 3,
                                                backgroundColor: activeChipBg,
                                                transform: [
                                                    {
                                                        translateX: mediaTabAnim.interpolate({
                                                            inputRange: [0, 1, 2],
                                                            outputRange: [
                                                                0,
                                                                (mediaTabsWidth - 16) / 3 + 8,
                                                                ((mediaTabsWidth - 16) / 3 + 8) * 2,
                                                            ],
                                                        }),
                                                    },
                                                ],
                                            },
                                        ]}
                                    />
                                ) : null}
                                {(
                                    [
                                        { key: 'all', label: 'All', count: allImages.length },
                                        { key: 'generated', label: 'Generated', count: generatedImages.length },
                                        { key: 'used', label: 'Used', count: usedImages.length },
                                    ] as const
                                ).map((tab) => {
                                    const active = mediaFilterTab === tab.key;
                                    return (
                                        <View key={tab.key} style={styles.mediaTabChipWrap}>
                                            <Pressable
                                                onPress={() => handleSelectMediaTab(tab.key)}
                                                android_ripple={{
                                                    color: isDark
                                                        ? 'rgba(255, 255, 255, 0.07)'
                                                        : 'rgba(15, 23, 42, 0.05)',
                                                }}
                                                style={({ pressed }) => [
                                                    styles.mediaTabChipBtn,
                                                    pressed && styles.mediaTabChipPressed,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.usageStatVal,
                                                        {
                                                            color: active ? textPrimary : mutedColor,
                                                        },
                                                    ]}
                                                >
                                                    {`${tab.count}`}
                                                </Text>
                                                <Text
                                                    style={[
                                                        styles.usageStatKey,
                                                        {
                                                            color: active ? textPrimary : mutedColor,
                                                            opacity: active ? 0.92 : 0.78,
                                                        },
                                                    ]}
                                                >
                                                    {tab.label}
                                                </Text>
                                            </Pressable>
                                        </View>
                                    );
                                })}
                            </View>

                            <Animated.View
                                style={{
                                    opacity: mediaGridAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [0.15, 1],
                                    }),
                                    transform: [
                                        {
                                            translateY: mediaGridAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [10, 0],
                                            }),
                                        },
                                        {
                                            scale: mediaGridAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.975, 1],
                                            }),
                                        },
                                    ],
                                }}
                            >
                                {displayedImages.length === 0 ? (
                                    <View style={[styles.mediaEmptyCard, { backgroundColor: surfaceBg }]}>
                                        <Text style={[styles.mediaEmptyTitle, { color: textPrimary }]}>
                                            No images yet
                                        </Text>
                                        <Text style={[styles.mediaEmptySub, { color: mutedColor }]}>
                                            {mediaFilterTab === 'generated'
                                                ? 'Generated images will appear here automatically.'
                                                : mediaFilterTab === 'used'
                                                    ? 'Images you share in chat will appear here.'
                                                    : 'Used and generated images are stored here.'}
                                        </Text>
                                    </View>
                                ) : (
                                    (() => {
                                        const leftCol: Array<{ item: MediaAttachment; aspectRatio: number }> = [];
                                        const rightCol: Array<{ item: MediaAttachment; aspectRatio: number }> = [];
                                        const ratios = [0.68, 1.05, 0.82, 0.66, 1.12, 0.78];
                                        let leftHeight = 0;
                                        let rightHeight = 0;
                                        displayedImages.forEach((item, idx) => {
                                            const aspectRatio = ratios[idx % ratios.length];
                                            const estHeight = 1 / aspectRatio;
                                            if (leftHeight <= rightHeight) {
                                                leftCol.push({ item, aspectRatio });
                                                leftHeight += estHeight;
                                            } else {
                                                rightCol.push({ item, aspectRatio });
                                                rightHeight += estHeight;
                                            }
                                        });
                                        const renderTile = (
                                            entry: { item: MediaAttachment; aspectRatio: number },
                                            keyPrefix: string,
                                        ) => (
                                            <Pressable
                                                key={`${keyPrefix}-${entry.item.id}-${entry.item.uri}`}
                                                onPress={() => openMediaItem(entry.item.uri)}
                                                android_ripple={{
                                                    color: isDark
                                                        ? 'rgba(255, 255, 255, 0.07)'
                                                        : 'rgba(15, 23, 42, 0.05)',
                                                    foreground: true,
                                                }}
                                                style={({ pressed }) => [
                                                    styles.mediaMasonryTile,
                                                    {
                                                        aspectRatio: entry.aspectRatio,
                                                        backgroundColor: tileBg,
                                                    },
                                                    pressed && styles.mediaGridTilePressed,
                                                ]}
                                            >
                                                <Image
                                                    source={{ uri: entry.item.uri }}
                                                    style={styles.mediaGridImg}
                                                    resizeMode="cover"
                                                />
                                            </Pressable>
                                        );
                                        return (
                                            <View style={styles.mediaMasonryRow}>
                                                <View style={styles.mediaMasonryCol}>
                                                    {leftCol.map((entry) => renderTile(entry, 'l'))}
                                                </View>
                                                <View style={styles.mediaMasonryCol}>
                                                    {rightCol.map((entry) => renderTile(entry, 'r'))}
                                                </View>
                                            </View>
                                        );
                                    })()
                                )}
                            </Animated.View>
                        </View>
                    );
                })()}
            </BottomSheet>

            <BottomSheet
                visible={contextSheetOpen}
                onClose={() => setContextSheetOpen(false)}
                header={
                    <Text style={[styles.sheetTitle, { color: textPrimary }]}>
                        Context Window
                    </Text>
                }
            >
                <View style={styles.ctxSheetContent}>
                    <View style={styles.ctxStatRow}>
                        <Text style={[styles.ctxStatLabel, { color: textPrimary }]}>
                            {activeChatModel?.name || 'Qwen 3.5 0.8B'} · {mode}
                        </Text>
                        <Text style={[styles.ctxStatPercent, { color: contextRingColor }]}>
                            {contextStats.percent}% used
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.ctxBarTrack,
                            {
                                backgroundColor: isDark
                                    ? 'rgba(255, 255, 255, 0.1)'
                                    : 'rgba(15, 23, 42, 0.08)',
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.ctxBarFill,
                                {
                                    width: `${Math.max(2, contextStats.percent)}%`,
                                    backgroundColor: contextRingColor,
                                },
                            ]}
                        />
                    </View>

                    <Text style={[styles.ctxHintText, { color: mutedColor }]}>
                        {contextStats.usedTokens.toLocaleString()} / {contextStats.maxTokens.toLocaleString()} estimated tokens in active conversation memory. Auto-compacting runs automatically when usage reaches 80% so Rivo keeps key facts without manual steps.
                    </Text>
                </View>
            </BottomSheet>

            <ModelsSheet
                visible={modelsOpen}
                onClose={() => setModelsOpen(false)}
                onOpenDownloader={(suite) => setActiveDownloader(suite)}
            />

            {activeDownloader ? (
                <View
                    style={[
                        styles.downloaderOverlay,
                        {
                            backgroundColor: isDark ? '#131F22' : '#FFFFFF',
                            paddingTop: insets.top + 8,
                            paddingBottom: insets.bottom,
                        },
                    ]}
                >
                    <View style={styles.downloaderTopBar}>
                        <TactilePillButton
                            onPress={() => {
                                if (downloaderDownloadingRef.current && closeDownloadingRef.current) {
                                    closeDownloadingRef.current();
                                    return;
                                }
                                if (downloaderViewingRef.current && closeModelRef.current) {
                                    closeModelRef.current();
                                    return;
                                }
                                setActiveDownloader(null);
                                loadChatModels();
                            }}
                            accessibilityLabel="Back"
                            isDark={isDark}
                            radius={20}
                            style={[
                                styles.downloaderBackBtn,
                                { backgroundColor: isDark ? '#1B2B30' : '#F2F2F7' },
                            ]}
                        >
                            <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                                <Path
                                    d="M15 6l-6 6 6 6"
                                    fill="none"
                                    stroke={textPrimary}
                                    strokeWidth={2.3}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </Svg>
                        </TactilePillButton>
                        <Text style={[styles.downloaderHeaderTitle, { color: textPrimary }]}>
                            {activeDownloader === 'chat'
                                ? 'Chat Models'
                                : activeDownloader === 'vision'
                                    ? 'Vision Model'
                                    : 'Image Model'}
                        </Text>
                        <View style={styles.downloaderHeaderSpacer} />
                    </View>

                    <View style={styles.downloaderBody}>
                        {activeDownloader === 'chat' ? (
                            <ChatModelDownload
                                visible
                                closeModelRef={closeModelRef}
                                closeDownloadingRef={closeDownloadingRef}
                                onViewingModelChange={(v) => { downloaderViewingRef.current = v; }}
                                onDownloadingModelChange={(d) => { downloaderDownloadingRef.current = d; }}
                                onContinue={() => {
                                    setActiveDownloader(null);
                                    loadChatModels();
                                }}
                            />
                        ) : null}
                        {activeDownloader === 'vision' ? (
                            <VisionModelDownloadingView
                                visible
                                onContinue={() => setActiveDownloader(null)}
                            />
                        ) : null}
                        {activeDownloader === 'imagegen' ? (
                            <ImageGenDownloadingView
                                visible
                                onContinue={() => setActiveDownloader(null)}
                            />
                        ) : null}
                    </View>
                </View>
            ) : null}

            {insets.bottom > 0 && keyboardOverlap === 0 ? (
                <View
                    pointerEvents="none"
                    style={[
                        styles.navBarBackdrop,
                        {
                            height: insets.bottom,
                            backgroundColor: navBarBackdrop,
                        },
                    ]}
                />
            ) : null}
            <MediaLibrarySheet
                visible={mediaSheetOpen}
                isDark={isDark}
                recentMedia={recentMedia}
                initialSelectedIds={pendingAttachments.map((a) => a.id)}
                onClose={() => setMediaSheetOpen(false)}
                onConfirm={(items) => {
                    triggerHaptic('select');
                    const capped = items.slice(0, 3);
                    setPendingAttachments(capped);
                    cacheMediaAttachments(capped)
                        .then((updated) => setRecentMedia(updated))
                        .catch(() => { });
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        overflow: 'hidden',
    },
    mainContentWrap: {
        flex: 1,
        zIndex: 10,
        shadowColor: '#000000',
        shadowRadius: 18,
        shadowOffset: { width: -4, height: 0 },
    },
    drawerDimOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: '#000000',
        zIndex: 15,
    },
    drawerDimTap: {
        flex: 1,
    },
    drawerPanel: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        zIndex: 1,
    },
    drawerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingBottom: 10,
    },
    drawerSearchPill: {
        flex: 1,
        height: 44,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        gap: 9,
    },
    drawerSearchInput: {
        flex: 1,
        fontSize: 15.5,
        paddingVertical: 0,
    },
    drawerCircleBtn: {
        width: 44,
        height: 44,
    },
    drawerScroll: {
        flex: 1,
    },
    drawerScrollContent: {
        paddingTop: 4,
        paddingBottom: 16,
    },
    drawerNavItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        paddingHorizontal: 20,
        paddingVertical: 14,
    },
    drawerNavText: {
        flex: 1,
        fontSize: 16,
        fontWeight: '400',
    },
    drawerDot: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
    },
    drawerUsagePill: {
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 3,
    },
    drawerUsagePillText: {
        fontSize: 12.5,
        fontWeight: '700',
    },
    drawerTaskPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },
    drawerTaskPillText: {
        fontSize: 11,
        fontWeight: '700',
    },
    usageHeroCard: {
        borderRadius: 20,
        paddingHorizontal: 18,
        paddingVertical: 16,
        alignItems: 'center',
        gap: 4,
    },
    usageHeroLabel: {
        fontSize: 12.5,
        fontWeight: '500',
    },
    usageHeroValueRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'center',
        gap: 6,
    },
    usageHeroValue: {
        fontSize: 36,
        fontWeight: '700',
    },
    usageHeroSlash: {
        fontSize: 28,
        fontWeight: '400',
    },
    usageHeroInfinity: {
        fontSize: 38,
        fontWeight: '700',
    },
    usageStatsRow: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 10,
    },
    usageStatChip: {
        flex: 1,
        borderRadius: 16,
        paddingHorizontal: 10,
        paddingVertical: 11,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
    },
    usageStatVal: {
        fontSize: 16,
        lineHeight: 20,
        fontWeight: '700',
    },
    usageStatKey: {
        fontSize: 11.5,
        lineHeight: 15,
        fontWeight: '500',
    },
    mediaTabBgRow: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        flexDirection: 'row',
        gap: 8,
    },
    mediaTabBgChip: {
        flex: 1,
        borderRadius: 16,
    },
    mediaTabSlidingPill: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        borderRadius: 16,
    },
    mediaTabChipWrap: {
        flex: 1,
        borderRadius: 16,
        overflow: 'hidden',
    },
    mediaTabChipBtn: {
        paddingHorizontal: 10,
        paddingVertical: 11,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        zIndex: 2,
    },
    mediaTabChipPressed: {
        transform: [{ scale: 0.96 }],
        opacity: 0.85,
    },
    mediaGridTilePressed: {
        transform: [{ scale: 0.95 }],
        opacity: 0.9,
    },
    mediaHeroValue: {
        fontSize: 36,
        lineHeight: 42,
        fontWeight: '700',
        letterSpacing: -0.9,
        fontVariant: ['tabular-nums'],
    },
    mediaEmptyCard: {
        borderRadius: 18,
        paddingHorizontal: 18,
        paddingVertical: 26,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        marginTop: 12,
    },
    mediaEmptyTitle: {
        fontSize: 15,
        fontWeight: '600',
    },
    mediaEmptySub: {
        fontSize: 12.5,
        textAlign: 'center',
    },
    mediaMasonryRow: {
        flexDirection: 'row',
        gap: 3,
        marginTop: 12,
        paddingBottom: 8,
    },
    mediaMasonryCol: {
        flex: 1,
        gap: 3,
    },
    mediaMasonryTile: {
        width: '100%',
        borderRadius: 4,
        overflow: 'hidden',
    },
    mediaGridImg: {
        width: '100%',
        height: '100%',
    },
    mediaTileBadge: {
        position: 'absolute',
        top: 6,
        left: 6,
        backgroundColor: 'rgba(0, 0, 0, 0.58)',
        borderRadius: 8,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    mediaTileBadgeText: {
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 0.2,
    },
    mediaTileSize: {
        position: 'absolute',
        bottom: 5,
        right: 5,
        backgroundColor: 'rgba(0, 0, 0, 0.58)',
        borderRadius: 7,
        paddingHorizontal: 5,
        paddingVertical: 1.5,
    },
    mediaTileSizeText: {
        color: '#FFFFFF',
        fontSize: 9.5,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    heatmapCard: {
        borderRadius: 18,
        padding: 14,
        marginTop: 12,
        gap: 10,
    },
    heatmapHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    heatmapTitle: {
        fontSize: 14,
        fontWeight: '600',
    },
    heatmapSub: {
        fontSize: 12,
        fontWeight: '500',
    },
    heatmapScrollContent: {
        paddingBottom: 2,
    },
    heatmapGrid: {
        flexDirection: 'row',
        gap: 4,
    },
    heatmapCol: {
        gap: 4,
        alignItems: 'center',
    },
    heatmapMonth: {
        fontSize: 10,
        fontWeight: '500',
        height: 14,
        minWidth: 14,
    },
    heatmapCell: {
        width: 14,
        height: 14,
        borderRadius: 3.5,
    },
    heatmapLegend: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 4,
    },
    heatmapLegendText: {
        fontSize: 10.5,
        marginHorizontal: 2,
    },
    heatmapLegendCell: {
        width: 11,
        height: 11,
        borderRadius: 2.5,
    },
    usageListCard: {
        borderRadius: 18,
        overflow: 'hidden',
        marginTop: 12,
    },
    usageRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 13,
    },
    usageRowLeft: {
        gap: 2,
    },
    usageRowLabel: {
        fontSize: 15,
        fontWeight: '600',
    },
    usageRowSub: {
        fontSize: 12.5,
    },
    usageRowValue: {
        fontSize: 15,
        fontWeight: '700',
    },
    usageDivider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: 16,
    },
    drawerSectionTitle: {
        fontSize: 15,
        fontWeight: '500',
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 10,
    },
    drawerChatRowWrap: {
        position: 'relative',
    },
    drawerChatItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 13,
        marginHorizontal: 8,
        borderRadius: 16,
        overflow: 'hidden',
    },
    drawerChatText: {
        fontSize: 15.5,
        fontWeight: '400',
    },
    chatContextOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 120,
        elevation: 24,
    },
    chatContextBackdrop: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    },
    chatContextMenu: {
        position: 'absolute',
        width: 196,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        elevation: 24,
        zIndex: 121,
    },
    chatContextDate: {
        fontSize: 12.5,
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    chatContextDivider: {
        height: StyleSheet.hairlineWidth,
    },
    chatContextRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 13,
    },
    chatContextLabel: {
        fontSize: 15,
        fontWeight: '500',
    },
    renameSheetBody: {
        gap: 12,
        paddingBottom: 16,
    },
    renameInputWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 18,
        minHeight: 46,
    },
    renameInput: {
        flex: 1,
        fontSize: 15.5,
        paddingVertical: 8,
    },
    renameClearBtn: {
        padding: 4,
    },
    renameSubmitBtn: {
        borderRadius: 999,
        minHeight: 46,
        alignItems: 'center',
        justifyContent: 'center',
    },
    renameSubmitText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
    },
    drawerFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 8,
        gap: 10,
    },
    drawerUserPill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 6,
        paddingHorizontal: 6,
        borderRadius: 20,
    },
    drawerUserAvatar: {
        width: 30,
        height: 30,
        borderRadius: 15,
    },
    drawerUserFallback: {
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
    },
    drawerUserInitial: {
        color: '#FFFFFF',
        fontSize: 13.5,
        fontWeight: '600',
    },
    drawerUserName: {
        flex: 1,
        fontSize: 14.5,
        fontWeight: '500',
    },
    drawerFooterActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    enterWrap: {
        flex: 1,
    },
    pillPressableFill: {
        height: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
    },
    headerFadeWrap: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 8,
    },
    header: {
        position: 'absolute',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        minHeight: 44,
        zIndex: 12,
    },
    headerLeft: {
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    headerTitleSwapWrap: {
        flex: 1,
        minWidth: 0,
        height: 30,
        justifyContent: 'center',
    },
    headerTitleLayer: {
        position: 'absolute',
        left: 0,
        right: 0,
        justifyContent: 'center',
    },
    headerChatTitle: {
        fontSize: 18,
        fontWeight: '500',
        letterSpacing: -0.3,
    },
    headerActionCapsuleWrap: {
        height: 44,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        paddingHorizontal: 4,
    },
    headerActionHalfBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerMoreOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 30,
    },
    headerMoreBackdrop: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    },
    headerMoreMenu: {
        position: 'absolute',
        width: 196,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.24,
        shadowRadius: 20,
        elevation: 14,
    },
    headerShadowWrap: {
        borderRadius: 22,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(15, 23, 42, 0.08)',
    },
    menuBtn: {
        width: 44,
        height: 44,
    },
    headerTitle: {
        fontSize: 19,
        fontWeight: '400',
        letterSpacing: -0.3,
    },
    headerRight: {
        flexShrink: 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        marginLeft: 10,
        gap: 8,
    },
    headerRightActive: {
        width: 96,
    },
    modelSelectPillWrap: {
        flexShrink: 1,
        minWidth: 0,
        maxWidth: '100%',
    },
    modelSelectPill: {
        height: 44,
        flexShrink: 1,
        minWidth: 0,
        maxWidth: 196,
    },
    modelSelectPillLogo: {
        width: 18,
        height: 18,
        borderRadius: 5,
    },
    modelSelectPillText: {
        fontSize: 14.5,
        fontWeight: '400',
        letterSpacing: -0.2,
        flexShrink: 1,
    },
    modelDropdownOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 35,
    },
    modelDropdownBackdrop: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    },
    modelDropdownCard: {
        position: 'absolute',
        width: 276,
        borderRadius: 16,
        borderWidth: 1,
        overflow: 'hidden',
        shadowColor: '#000000',
        shadowOpacity: 0.24,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 10,
    },
    modelSearchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    modelSearchInput: {
        flex: 1,
        fontSize: 15,
        paddingVertical: 0,
    },
    modelDropdownList: {
        maxHeight: 312,
    },
    modelOptionRow: {
        height: DROPDOWN_ROW_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        gap: 10,
    },
    modelOptionLogoWrap: {
        width: 28,
        height: 28,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modelOptionLogo: {
        width: 20,
        height: 20,
        borderRadius: 5,
    },
    modelOptionCopy: {
        flex: 1,
        minWidth: 0,
        gap: 2,
    },
    modelOptionSummary: {
        fontSize: 11,
        lineHeight: 14,
    },
    modelOptionText: {
        fontSize: 15,
        fontWeight: '400',
    },
    modelOptionParams: {
        fontSize: 12.5,
    },
    modelEmptyRow: {
        paddingHorizontal: 14,
        paddingVertical: 16,
    },
    modelEmptyText: {
        fontSize: 14,
    },
    modelManageRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    modelManageText: {
        fontSize: 14,
        fontWeight: '500',
    },
    modelsPill: {
        height: 44,
    },
    modelsPillText: {
        fontSize: 15.5,
        fontWeight: '400',
        letterSpacing: -0.2,
    },
    emptyStage: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 56,
    },
    emptyHeroCenter: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptySuggestionsWrap: {
        alignSelf: 'stretch',
        marginBottom: 8,
    },
    emptySuggestionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 11,
        paddingHorizontal: 6,
    },
    emptySuggestionArrow: {
        flexShrink: 0,
    },
    emptySuggestionText: {
        flex: 1,
        fontSize: 15.5,
        fontWeight: '400',
        letterSpacing: -0.15,
    },
    emptySuggestionDivider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: 4,
    },
    emptyHeroInner: {
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
    },
    centerHeroLogo: {
        width: 82,
        height: 82,
    },
    emptyHeroTextBlock: {
        alignItems: 'center',
        gap: 2,
    },
    emptyHeroHeadline: {
        fontSize: 25,
        lineHeight: 33,
        fontWeight: '400',
        letterSpacing: -0.45,
        textAlign: 'center',
    },
    emptyHeroPhrase: {
        fontSize: 25,
        lineHeight: 33,
        fontWeight: '400',
        letterSpacing: -0.45,
        textAlign: 'center',
    },
    centerLogo: {
        width: 144,
        height: 144,
    },
    messageList: {
        flex: 1,
        marginHorizontal: -16,
    },
    messageListContent: {
        paddingHorizontal: 16,
        paddingTop: 22,
        paddingBottom: 220,
        gap: 14,
    },
    bubble: {
        maxWidth: '82%',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 18,
    },
    userBubbleGroup: {
        alignSelf: 'flex-end',
        alignItems: 'flex-end',
        maxWidth: '84%',
        gap: 5,
    },
    userMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    userTimeText: {
        fontSize: 11.5,
        fontWeight: '400',
    },
    userCopyBtn: {
        paddingHorizontal: 4,
        paddingVertical: 2,
    },
    userBubble: {
        alignSelf: 'flex-end',
        borderBottomRightRadius: 6,
    },
    userBubbleCollapsible: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
    },
    userBubbleCollapsibleText: {
        flexShrink: 1,
    },
    userBubbleChevron: {
        paddingTop: 3,
    },
    userBubbleMeasure: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        opacity: 0,
        zIndex: -1,
    },
    assistantBubble: {
        alignSelf: 'flex-start',
        borderBottomLeftRadius: 6,
    },
    bubbleText: {
        fontSize: 16.5,
        lineHeight: 23,
    },
    assistantRow: {
        alignSelf: 'stretch',
        paddingVertical: 4,
        gap: 8,
    },
    assistantHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 7,
        rowGap: 4,
    },
    assistantStatusLine: {
        marginTop: 2,
    },
    assistantLogo: {
        width: 38,
        height: 38,
        marginLeft: -9,
    },
    assistantLogoThinking: {
        width: 40,
        height: 40,
        marginLeft: -7,
    },
    shimmerText: {
        fontSize: 14,
        fontWeight: '500',
        letterSpacing: -0.1,
    },
    thoughtAccordionContainer: {
        width: '100%',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 14,
        marginBottom: 4,
        overflow: 'hidden',
    },
    thoughtAccordionCollapsed: {
        alignSelf: 'flex-start',
        width: 'auto',
    },
    thoughtAccordionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        paddingVertical: 9,
        gap: 10,
    },
    thoughtAccordionHeaderLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    thoughtAccordionLabel: {
        fontSize: 13.5,
        fontWeight: '600',
        letterSpacing: 0.15,
    },
    thoughtAccordionBody: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 13,
        paddingVertical: 10,
    },
    thoughtAccordionScroll: {
        maxHeight: 155,
    },
    thoughtAccordionScrollContent: {
        paddingBottom: 2,
    },
    thoughtAccordionText: {
        fontSize: 13,
        lineHeight: 18.5,
    },
    thinkingSection: {
        gap: 6,
    },
    thinkingToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
    },
    thinkingToggleText: {
        fontSize: 13,
        fontWeight: '500',
    },
    thinkingBox: {
        borderLeftWidth: 2,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
    },
    thinkingBoxText: {
        fontSize: 13,
        lineHeight: 18,
    },
    assistantBody: {
        gap: 12,
        flexShrink: 1,
    },
    assistantText: {
        fontSize: 16,
        lineHeight: 25,
        fontWeight: '400',
        letterSpacing: Platform.OS === 'ios' ? -0.15 : 0.08,
        includeFontPadding: false,
        flexShrink: 1,
    },
    codeBlockWrap: {
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        marginVertical: 4,
    },
    codeBlockHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 13,
        paddingVertical: 9,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    codeHeaderActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
    },
    codeActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    codeBlockLang: {
        fontSize: 12.5,
        fontWeight: '500',
        textTransform: 'lowercase',
    },
    codeBlockCopy: {
        fontSize: 12.5,
        fontWeight: '500',
    },
    codeBlockScrollContent: {
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    codeBlockText: {
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        fontSize: 13.5,
        lineHeight: 20,
        includeFontPadding: false,
    },
    inlineCode: {
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        fontSize: 14,
        lineHeight: 22,
        borderRadius: 5,
    },
    kbdChip: {
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        fontSize: 12.5,
        fontWeight: '600',
        borderRadius: 5,
    },
    qaRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 9,
        marginVertical: 2,
    },
    qaBadge: {
        minWidth: 22,
        height: 22,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 2,
    },
    qaBadgeText: {
        fontSize: 12.5,
        fontWeight: '700',
    },
    mdBlock: {
        gap: 4,
    },
    mdSpacer: {
        height: 9,
    },
    mdHeading: {
        fontWeight: '700',
        letterSpacing: -0.25,
        lineHeight: 25.5,
        marginTop: 8,
        includeFontPadding: false,
    },
    mdListRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 9,
        paddingLeft: 2,
        marginVertical: 1.5,
    },
    mdBullet: {
        fontSize: 16,
        lineHeight: 25,
        width: 12,
        textAlign: 'center',
        fontWeight: '600',
        includeFontPadding: false,
    },
    mdOrderedNum: {
        fontSize: 15.5,
        lineHeight: 25,
        minWidth: 22,
        fontWeight: INLINE_BOLD_WEIGHT,
        fontVariant: ['tabular-nums'],
        includeFontPadding: false,
    },
    mdListText: {
        flex: 1,
        flexShrink: 1,
    },
    mdQuote: {
        borderLeftWidth: 3,
        paddingLeft: 12,
        paddingVertical: 1,
        marginVertical: 2,
    },
    mdRule: {
        height: StyleSheet.hairlineWidth,
        marginVertical: 8,
    },
    mdCheckbox: {
        width: 17,
        height: 17,
        borderRadius: 4,
        borderWidth: 1.5,
        marginTop: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    mdCheckboxTick: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '700',
        lineHeight: 13,
    },
    mdTableWrap: {
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        marginVertical: 6,
    },
    mdTableRow: {
        flexDirection: 'row',
    },
    mdTableCellBox: {
        paddingHorizontal: 12,
        paddingVertical: 9,
        justifyContent: 'center',
    },
    mdTableHeaderText: {
        fontSize: 13.5,
        fontWeight: '600',
        lineHeight: 19,
    },
    mdTableCellText: {
        fontSize: 14,
        fontWeight: '400',
        lineHeight: 20,
    },
    mathBlock: {
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        marginVertical: 6,
    },
    mathBlockScrollContent: {
        paddingHorizontal: 16,
        paddingVertical: 13,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: '100%',
    },
    mathMultiLineWrap: {
        alignItems: 'center',
        gap: 6,
    },
    mathBlockText: {
        fontSize: 15.5,
        fontWeight: '500',
        lineHeight: 23,
        textAlign: 'center',
    },
    mathFracRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    mathFracCol: {
        alignItems: 'center',
        paddingHorizontal: 4,
    },
    mathFracPart: {
        fontSize: 15,
        fontWeight: '500',
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    mathFracBar: {
        width: '100%',
        height: 1.5,
        borderRadius: 1,
    },
    mdCallout: {
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginVertical: 6,
        gap: 7,
    },
    mdCalloutBadge: {
        alignSelf: 'flex-start',
        borderRadius: 6,
        paddingHorizontal: 7,
        paddingVertical: 3,
    },
    mdCalloutLabel: {
        fontSize: 11.5,
        fontWeight: '700',
        letterSpacing: 0.4,
    },
    assistantActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingTop: 2,
    },
    speakingWaveform: {
        width: 16,
        height: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
    },
    speakingWaveformBar: {
        width: 2,
        height: 14,
        borderRadius: 1,
    },
    assistantActionBtn: {
        paddingVertical: 2,
    },
    compactWrap: {
        alignSelf: 'stretch',
        marginVertical: 8,
    },
    quizCard: {
        alignSelf: 'stretch',
        borderRadius: 20,
        borderWidth: StyleSheet.hairlineWidth,
        padding: 16,
        marginVertical: 8,
        gap: 12,
    },
    quizThinTrack: {
        height: 4,
        borderRadius: 2,
        overflow: 'hidden',
        width: '100%',
    },
    quizThinFill: {
        height: '100%',
        borderRadius: 2,
    },
    quizGroupedList: {
        borderRadius: 14,
        overflow: 'hidden',
    },
    quizGroupedRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 13,
        gap: 12,
    },
    quizGroupedIndicator: {
        fontSize: 13,
        fontWeight: '600',
        minWidth: 18,
        textAlign: 'right',
    },
    quizHairline: {
        height: StyleSheet.hairlineWidth,
        marginLeft: 14,
    },
    quizTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    quizBadge: {
        borderRadius: 8,
        paddingHorizontal: 9,
        paddingVertical: 3,
    },
    quizBadgeText: {
        color: '#0088FF',
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 0.1,
    },
    quizResetText: {
        fontSize: 12.5,
        fontWeight: '500',
    },
    quizQuestionText: {
        fontSize: 16.5,
        lineHeight: 23.5,
        fontWeight: '600',
    },
    quizOptionsWrap: {
        gap: 9,
    },
    quizOptionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 11,
        overflow: 'hidden',
    },
    quizLetterCircle: {
        width: 26,
        height: 26,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    quizLetterText: {
        fontSize: 12.5,
        fontWeight: '700',
    },
    quizOptionText: {
        flex: 1,
        fontSize: 14.5,
        lineHeight: 20,
    },
    quizAnswerMark: {
        width: 24,
        height: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    quizConfetti: {
        position: 'absolute',
        left: 10,
        top: 9,
        width: 4,
        height: 6,
        borderRadius: 1,
    },
    quizFeedbackBox: {
        borderRadius: 10,
        paddingHorizontal: 11,
        paddingVertical: 9,
        gap: 3,
    },
    quizFeedbackTitle: {
        fontSize: 13,
        fontWeight: '700',
    },
    quizExplanationText: {
        fontSize: 13.5,
        lineHeight: 19,
    },
    quizStepText: {
        fontSize: 12.5,
        fontWeight: '600',
        letterSpacing: 0.2,
    },
    quizScoreInline: {
        fontSize: 12.5,
        fontWeight: '600',
    },
    quizSegmentsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    quizSegmentPill: {
        flex: 1,
        height: 4,
        borderRadius: 2,
    },
    quizNavRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        marginTop: 2,
    },
    quizSecondaryBtn: {
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 16,
        paddingVertical: 9,
    },
    quizSecondaryBtnText: {
        fontSize: 13.5,
        fontWeight: '600',
    },
    quizPrimaryBtn: {
        borderRadius: 999,
        backgroundColor: '#0088FF',
        paddingHorizontal: 20,
        paddingVertical: 9,
        overflow: 'hidden',
    },
    quizPrimaryBtnText: {
        color: '#FFFFFF',
        fontSize: 13.5,
        fontWeight: '600',
    },
    quizResultsWrap: {
        alignItems: 'center',
        paddingVertical: 14,
        gap: 10,
    },
    quizScoreCircle: {
        width: 82,
        height: 82,
        borderRadius: 41,
        borderWidth: 3.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    quizScoreNum: {
        fontSize: 20,
        fontWeight: '700',
    },
    quizScorePct: {
        fontSize: 12,
        fontWeight: '700',
    },
    quizResultsTitle: {
        fontSize: 18,
        fontWeight: '700',
    },
    quizResultsSub: {
        fontSize: 13.5,
        textAlign: 'center',
        lineHeight: 19,
        paddingHorizontal: 12,
    },
    toolUsedPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    toolUsedIcon: {
        width: 14,
        height: 14,
        borderRadius: 3,
    },
    toolUsedText: {
        fontSize: 12,
        fontWeight: '600',
    },
    imageGenProgressWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginTop: 6,
        marginBottom: 8,
    },
    imageGenAccentLine: {
        width: 2,
        height: 76,
        borderRadius: 2,
    },
    imageGenProgressBody: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        flex: 1,
    },
    imageGenShimmerBox: {
        width: 78,
        height: 78,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    imageGenProgressMeta: {
        flex: 1,
        gap: 4,
    },
    imageGenStepLabel: {
        fontSize: 13.5,
        fontWeight: '600',
    },
    imageGenEtaLabel: {
        fontSize: 12,
    },
    imageGenTrack: {
        height: 4,
        borderRadius: 999,
        overflow: 'hidden',
        marginTop: 4,
        maxWidth: 168,
    },
    imageGenTrackFill: {
        height: '100%',
        borderRadius: 999,
        backgroundColor: '#A855F7',
    },
    imageGenDoneWrap: {
        marginTop: 8,
        marginBottom: 6,
        gap: 6,
    },
    imageGenDotCard: {
        width: '88%',
        aspectRatio: 1,
        borderRadius: 20,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        position: 'relative',
    },
    imageGenAuroraWrap: {
        width: '100%',
        height: '100%',
        padding: 10,
    },
    imageGenStepBadge: {
        position: 'absolute',
        left: 12,
        top: 12,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 11,
        paddingVertical: 5,
    },
    imageGenStepBadgeText: {
        fontSize: 12,
        fontWeight: '600',
    },
    imageGenPctPill: {
        position: 'absolute',
        right: 12,
        bottom: 12,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 11,
        paddingVertical: 6,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    imageGenPctText: {
        fontSize: 13,
        fontWeight: '700',
    },
    imageGenResultFrame: {
        width: '88%',
        aspectRatio: 1,
        borderRadius: 20,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        position: 'relative',
    },
    imageGenResultImg: {
        width: '100%',
        height: '100%',
    },
    imageGenOverlayEdit: {
        position: 'absolute',
        left: 12,
        bottom: 12,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 14,
        paddingVertical: 6,
    },
    imageGenOverlayEditText: {
        fontSize: 13,
        fontWeight: '600',
    },
    imageGenOverlayShare: {
        position: 'absolute',
        right: 12,
        bottom: 12,
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    imageGenHint: {
        fontSize: 12,
    },
    userAttachRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingBottom: 6,
        justifyContent: 'flex-end',
    },
    userAttachChip: {
        width: 96,
        height: 96,
        borderRadius: 16,
        overflow: 'hidden',
    },
    userAttachImg: {
        width: '100%',
        height: '100%',
    },
    userAttachFileInner: {
        flex: 1,
        padding: 7,
        justifyContent: 'space-between',
    },
    userAttachFileName: {
        fontSize: 10.5,
        fontWeight: '500',
    },
    composerAttachStrip: {
        gap: 8,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 4,
    },
    composerAttachTile: {
        width: 74,
        height: 74,
        borderRadius: 16,
        overflow: 'hidden',
        position: 'relative',
    },
    composerAttachImg: {
        width: '100%',
        height: '100%',
    },
    composerAttachFileInner: {
        flex: 1,
        padding: 8,
        justifyContent: 'space-between',
    },
    composerAttachFileName: {
        fontSize: 10.5,
        fontWeight: '500',
    },
    composerAttachRemove: {
        position: 'absolute',
        top: 5,
        right: 5,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: 'rgba(0,0,0,0.62)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    composerAttachAddTile: {
        width: 74,
        height: 74,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    compactCard: {
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 14,
        paddingVertical: 11,
        overflow: 'hidden',
    },
    compactSummaryInner: {
        paddingTop: 8,
    },
    compactMeasureHidden: {
        position: 'absolute',
        left: 13,
        right: 13,
        top: 0,
        opacity: 0,
        zIndex: -1,
    },
    compactCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    compactLabelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    compactPillText: {
        fontSize: 13,
        fontWeight: '500',
    },
    compactSummaryText: {
        fontSize: 13,
        lineHeight: 19,
    },
    interruptedText: {
        fontSize: 12.5,
        fontWeight: '500',
        marginLeft: 2,
    },
    elapsedText: {
        fontSize: 12,
        fontWeight: '400',
        marginLeft: 2,
    },
    finishedTimeText: {
        fontSize: 12,
        fontWeight: '400',
        marginLeft: 'auto',
    },
    stopSquare: {
        width: 12,
        height: 12,
        borderRadius: 2.5,
        backgroundColor: '#FFFFFF',
    },
    composerFadeWrap: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 8,
    },
    composerFloatWrap: {
        position: 'absolute',
        zIndex: 12,
    },
    scrollDownWrap: {
        alignSelf: 'center',
        marginBottom: 10,
    },
    scrollDownBtn: {
        width: 36,
        height: 36,
        borderWidth: 1,
    },
    composerCard: {
        borderRadius: 26,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 11,
        position: 'relative',
    },
    composerCardListening: {
        height: 58,
        borderRadius: 29,
        paddingHorizontal: 12,
        paddingTop: 0,
        paddingBottom: 0,
        justifyContent: 'center',
        overflow: 'hidden',
    },
    voiceBarOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        gap: 10,
    },
    voiceCancelBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    voiceTimerText: {
        fontSize: 15,
        fontWeight: '500',
        fontVariant: ['tabular-nums'],
        minWidth: 44,
    },
    voiceEqRow: {
        flex: 1,
        height: 28,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 4,
    },
    voiceEqBar: {
        width: 3,
        height: 24,
        borderRadius: 1.5,
    },
    voiceStopBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    voiceStopSquare: {
        width: 14,
        height: 14,
        borderRadius: 3.5,
    },
    composerShadow: {
        shadowColor: '#000000',
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1.5,
    },
    composerInput: {
        fontSize: 16.5,
        lineHeight: 22,
        minHeight: 28,
        maxHeight: 112,
        paddingVertical: 0,
        paddingHorizontal: 2,
    },
    inputTapArea: {
        width: '100%',
    },
    composerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 8,
    },
    composerRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    circleAction: {
        width: 38,
        height: 38,
        borderWidth: 1,
    },
    contextRingBtn: {
        width: 38,
        height: 38,
    },
    modePillSlot: {
        position: 'relative',
        height: 38,
        zIndex: 50,
    },
    modePill: {
        height: 38,
        borderWidth: 1,
    },
    modePillText: {
        fontSize: 14.5,
        fontWeight: '400',
        letterSpacing: -0.1,
    },
    modeBackdropOverlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 11,
    },
    modeMorphBox: {
        position: 'absolute',
        right: -20,
        bottom: 0,
        width: 216,
        height: 120,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
        shadowColor: '#000000',
        shadowOpacity: 0.2,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 10,
    },
    modeMorphPanelFace: {
        width: 216,
    },
    modeOptionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 11.5,
        gap: 10,
    },
    modeOptionTextCol: {
        flex: 1,
        gap: 2,
    },
    modeOptionTitle: {
        fontSize: 15,
        fontWeight: '600',
        letterSpacing: -0.15,
    },
    modeOptionDesc: {
        fontSize: 12.5,
        lineHeight: 16.5,
    },
    primaryAction: {
        width: 38,
        height: 38,
    },
    primaryIconStack: {
        width: 22,
        height: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primaryIconLayer: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    ctxSheetContent: {
        gap: 14,
        paddingBottom: 10,
    },
    ctxStatRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    ctxStatLabel: {
        fontSize: 15,
        fontWeight: '600',
    },
    ctxStatPercent: {
        fontSize: 14,
        fontWeight: '600',
    },
    ctxBarTrack: {
        height: 8,
        borderRadius: 4,
        overflow: 'hidden',
    },
    ctxBarFill: {
        height: '100%',
        borderRadius: 4,
    },
    ctxHintText: {
        fontSize: 13.5,
        lineHeight: 19,
    },
    sheetContent: {
        gap: 18,
        paddingBottom: 8,
    },
    sheetTitle: {
        fontSize: 18,
        fontWeight: '700',
    },
    profileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    profileAvatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
    },
    profileFallback: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    profileInitial: {
        fontSize: 19,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    profileMeta: {
        flex: 1,
    },
    profileName: {
        fontSize: 17,
        fontWeight: '700',
    },
    profileEmail: {
        fontSize: 13.5,
        marginTop: 2,
    },
    signOutWrap: {
        width: '100%',
    },
    signOutBtn: {
        height: 48,
        width: '100%',
    },
    signOutText: {
        fontSize: 15.5,
        fontWeight: '600',
    },
    navBarBackdrop: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
    },
    downloaderOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
        flexDirection: 'column',
    },
    downloaderTopBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingBottom: 10,
    },
    downloaderHeaderTitle: {
        fontSize: 17,
        fontWeight: '600',
    },
    downloaderHeaderSpacer: {
        width: 40,
    },
    downloaderBody: {
        flex: 1,
        paddingHorizontal: 16,
        overflow: 'hidden',
    },
    downloaderBackBtn: {
        width: 40,
        height: 40,
    },
    downloaderDoneBtn: {
        height: 36,
    },
    downloaderDoneText: {
        fontSize: 15,
        fontWeight: '600',
    },
});
