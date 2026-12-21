import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeEventEmitter, NativeModules } from 'react-native';

export const IMAGEGEN_STORAGE_KEY = 'rivo_downloaded_imagegen_models_v1';
export const IMAGEGEN_FILES_STORAGE_KEY = '@rivo_downloaded_imagegen_model_files';
export const IMAGEGEN_DEFAULT_MODEL_ID = 'realistic-vision-v6-q8-imagegen';
export const IMAGEGEN_DEFAULT_FILE = 'realisticVisionV60B1_v51HyperVAE-Q8_0.gguf';
export const IMAGEGEN_LEGACY_MODEL_ID = 'sd-1.5-q4-imagegen';
export const IMAGEGEN_LEGACY_FILE = 'stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf';
export const IMAGEGEN_DEFAULT_STEPS = 25;

export interface InstalledImageGenModel {
    modelId: string;
    filePath: string;
    filename: string;
    sizeBytes: number;
}

export interface ImageGenProgressEvent {
    step: number;
    totalSteps: number;
    etaSec: number;
    progress: number;
    previewUri?: string;
}

export interface ImageGenResult {
    ok: boolean;
    uri?: string;
    steps: number;
    elapsedMs: number;
    errorCode?: 'runtime_missing' | 'model_missing' | 'cancelled' | 'failed';
    errorMessage?: string;
}

const RivoModelDownloader = NativeModules.RivoModelDownloader as
    | {
          isDownloaded?: (
              filename: string,
              expectedBytes: number,
          ) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
      }
    | undefined;

const RivoImageGen = NativeModules.RivoImageGen as
    | {
          generateImage: (options: {
              modelPath: string;
              prompt: string;
              negativePrompt?: string;
              steps: number;
              width: number;
              height: number;
              cfgScale: number;
              seed: number;
          }) => Promise<{ uri?: string; filePath?: string; elapsedMs?: number }>;
          cancelGeneration?: () => Promise<boolean>;
      }
    | undefined;

const NON_IMAGE_TARGET_RE =
    /\b(code|coding|program|programs|script|scripts|function|functions|class|classes|app|apps|website|websites|html|css|json|sql|quiz|quizzes|mcq|mcqs|question|questions|test|tests|table|tables|chart|charts|graph|graphs|summary|summaries|notes|essay|essays|poem|poems|story|stories|email|emails|letter|letters|resume|plan|plans|schedule|roadmap|report|reports|answer|answers|explanation|explanations|formula|formulas|equation|equations|markdown|prompt|prompts|caption|captions|idea|ideas|list|lists|outline|outlines|regex|query|queries|api|apis)\b/i;

const EXPLICIT_IMAGE_VERB_RE =
    /\b(generate|create|make|draw|paint|sketch|render|illustrate|design|imagine|produce|visualize|show me)\b/i;

const IMAGE_NOUN_RE =
    /\b(image|images|picture|pictures|pic|pics|photo|photos|illustration|artwork|art|drawing|painting|portrait|wallpaper|avatar|logo|icon|sketch|poster|scene|sticker|meme)\b/i;

export function isImageGenQuery(prompt: string): boolean {
    const clean = prompt.trim();
    if (!clean) return false;
    if (/^(how to|explain|what is|why|when|can you explain|describe)\b/i.test(clean)) {
        return false;
    }
    const lower = clean.toLowerCase();
    if (/\b(diagram|flowchart|circuit|graph|chart|table|er diagram|uml|sequence diagram)\b/i.test(lower)) {
        return false;
    }
    if (/^(draw|paint|sketch|imagine)\s+\S+/i.test(lower)) {
        return true;
    }
    if (EXPLICIT_IMAGE_VERB_RE.test(lower) && IMAGE_NOUN_RE.test(lower)) {
        return true;
    }
    if (/^(generate|create|make|render)\s+(?:me\s+)?(?:a |an |the )?\S+/i.test(lower)) {
        if (NON_IMAGE_TARGET_RE.test(lower)) return false;
        if (/^generate\s+(?:me\s+)?(?:a |an |the )?/i.test(lower)) return true;
    }
    return false;
}

export function extractImageSubject(prompt: string): string {
    let cleaned = prompt
        .trim()
        .replace(/^(please\s+|can you\s+|could you\s+|rivo\s+)/i, '')
        .replace(
            /^(generate|create|make|draw|paint|sketch|render|illustrate|design|imagine|produce|visualize|show me)\s+/i,
            '',
        )
        .replace(
            /^(?:me\s+)?(?:a|an|the|some)?\s*(?:realistic|cinematic|high[- ]quality|detailed|cute|anime|3d|hd|4k)?\s*(?:image|picture|pic|photo|illustration|artwork|drawing|painting|portrait|wallpaper|sketch|render)\s+(?:of\s+)?/i,
            '',
        )
        .replace(/[.,!?]+$/, '')
        .trim();
    if (!cleaned) cleaned = prompt.trim();
    if (cleaned.length > 34) {
        cleaned = `${cleaned.slice(0, 31).trimEnd()}…`;
    }
    return cleaned;
}

export function estimateImageGenSeconds(steps: number = IMAGEGEN_DEFAULT_STEPS): number {
    return Math.max(12, Math.round(steps * 6));
}

export function formatEta(seconds: number): string {
    const s = Math.max(0, Math.round(seconds));
    if (s >= 60) {
        const m = Math.floor(s / 60);
        const rem = s % 60;
        return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
    }
    return `${s}s`;
}

export async function getInstalledImageGenModel(): Promise<InstalledImageGenModel | null> {
    try {
        const raw = await AsyncStorage.getItem(IMAGEGEN_FILES_STORAGE_KEY);
        const map = raw
            ? (JSON.parse(raw) as Record<
                  string,
                  { filePath?: string; filename?: string; sizeBytes?: number }
              >)
            : {};
        const candidates = [
            { id: IMAGEGEN_DEFAULT_MODEL_ID, file: map[IMAGEGEN_DEFAULT_MODEL_ID]?.filename || IMAGEGEN_DEFAULT_FILE },
            { id: IMAGEGEN_LEGACY_MODEL_ID, file: map[IMAGEGEN_LEGACY_MODEL_ID]?.filename || IMAGEGEN_LEGACY_FILE },
        ];
        for (const candidate of candidates) {
            const entry = map[candidate.id];
            if (RivoModelDownloader?.isDownloaded) {
                const check = await RivoModelDownloader.isDownloaded(candidate.file, 0);
                if (check?.exists && check.filePath) {
                    return {
                        modelId: candidate.id,
                        filePath: check.filePath,
                        filename: candidate.file,
                        sizeBytes: check.sizeBytes || entry?.sizeBytes || 0,
                    };
                }
                continue;
            }
            if (entry?.filePath) {
                return {
                    modelId: candidate.id,
                    filePath: entry.filePath,
                    filename: candidate.file,
                    sizeBytes: entry.sizeBytes || 0,
                };
            }
        }
    } catch {
    }
    return null;
}

export function isImageGenRuntimeAvailable(): boolean {
    return typeof RivoImageGen?.generateImage === 'function';
}

export async function cancelLocalImageGeneration(): Promise<void> {
    try {
        await RivoImageGen?.cancelGeneration?.();
    } catch {
    }
}

export async function generateLocalImage(options: {
    prompt: string;
    steps?: number;
    width?: number;
    height?: number;
    onProgress?: (event: ImageGenProgressEvent) => void;
    isCancelled?: () => boolean;
}): Promise<ImageGenResult> {
    const steps = options.steps ?? IMAGEGEN_DEFAULT_STEPS;
    const width = options.width ?? 512;
    const height = options.height ?? 512;
    const startedAt = Date.now();
    const model = await getInstalledImageGenModel();

    if (!model) {
        return {
            ok: false,
            steps,
            elapsedMs: Date.now() - startedAt,
            errorCode: 'model_missing',
            errorMessage:
                'Realistic Vision V6 Q8 is not downloaded yet. Open Models → Image Generator to download it.',
        };
    }

    if (!isImageGenRuntimeAvailable() || !RivoImageGen) {
        const totalEta = estimateImageGenSeconds(steps);
        const warmupSteps = Math.min(3, steps);
        for (let step = 1; step <= warmupSteps; step += 1) {
            if (options.isCancelled?.()) {
                return {
                    ok: false,
                    steps,
                    elapsedMs: Date.now() - startedAt,
                    errorCode: 'cancelled',
                    errorMessage: 'Generation cancelled.',
                };
            }
            const progress = Math.min(100, Math.round((step / steps) * 100));
            const etaSec = Math.max(1, Math.round(((steps - step) / steps) * totalEta));
            options.onProgress?.({ step, totalSteps: steps, etaSec, progress });
            await new Promise<void>((resolve) => setTimeout(resolve, 260));
        }
        return {
            ok: false,
            steps,
            elapsedMs: Date.now() - startedAt,
            errorCode: 'runtime_missing',
            errorMessage:
                `Model \`${model.filename}\` is downloaded locally, but the native \`stable-diffusion.cpp\` engine (\`RivoImageGen\`) is not yet compiled into this Android build. Once linked, this card will render all ${steps} steps directly on-device.`,
        };
    }

    let sub: { remove: () => void } | null = null;
    try {
        const emitter = new NativeEventEmitter(NativeModules.RivoImageGen);
        sub = emitter.addListener(
            'RivoImageGenProgress',
            (ev: { step?: number; totalSteps?: number; etaSec?: number; previewUri?: string }) => {
                const currentStep = Math.max(0, Math.min(steps, ev.step ?? 0));
                const total = ev.totalSteps || steps;
                const progress = total > 0 ? Math.min(100, Math.round((currentStep / total) * 100)) : 0;
                const fallbackEta = Math.max(
                    0,
                    Math.round(((total - currentStep) / Math.max(1, total)) * estimateImageGenSeconds(total)),
                );
                options.onProgress?.({
                    step: currentStep,
                    totalSteps: total,
                    etaSec: typeof ev.etaSec === 'number' ? ev.etaSec : fallbackEta,
                    progress,
                    previewUri: ev.previewUri,
                });
            },
        );
    } catch {
    }

    try {
        const cleanPrompt = options.prompt.trim();
        const isStylizedPrompt = /\b(anime|manga|cartoon|watercolor|oil painting|painting|sketch|illustration|3d render|pixel art|concept art|cyberpunk|comic)\b/i.test(cleanPrompt);
        const hasQualityCues = /\b(photography|photorealistic|hyperrealistic|dslr|85mm|50mm|35mm|high detail|sharp focus|4k|8k|studio lighting|natural lighting)\b/i.test(cleanPrompt);
        const finalPrompt = isStylizedPrompt
            ? hasQualityCues
                ? cleanPrompt
                : `${cleanPrompt}, high detail, sharp focus`
            : hasQualityCues
              ? cleanPrompt
              : `${cleanPrompt}, realistic photography, natural lighting, sharp focus, high detail`;
        const finalNegativePrompt = isStylizedPrompt
            ? 'deformed, ugly, blurry, low quality, bad anatomy, watermark, text, oversaturated'
            : 'deformed, ugly, blurry, low quality, bad anatomy, watermark, text, oversaturated, red tint, orange tint, monochrome, cartoon, 3d render, painting, illustration';

        const res = await RivoImageGen.generateImage({
            modelPath: model.filePath,
            prompt: finalPrompt,
            negativePrompt: finalNegativePrompt,
            steps,
            width,
            height,
            cfgScale: 5.5,
            seed: -1,
        });
        const rawUri = res?.uri || res?.filePath || '';
        const normalizedUri = rawUri
            ? rawUri.startsWith('file://') || rawUri.startsWith('content://') || rawUri.startsWith('http')
                ? rawUri
                : `file://${rawUri}`
            : '';
        if (!normalizedUri) {
            return {
                ok: false,
                steps,
                elapsedMs: Date.now() - startedAt,
                errorCode: 'failed',
                errorMessage: 'Image generator returned an empty output path.',
            };
        }
        return {
            ok: true,
            uri: normalizedUri,
            steps,
            elapsedMs: res?.elapsedMs ?? Date.now() - startedAt,
        };
    } catch (err: unknown) {
        if (options.isCancelled?.()) {
            return {
                ok: false,
                steps,
                elapsedMs: Date.now() - startedAt,
                errorCode: 'cancelled',
                errorMessage: 'Generation cancelled.',
            };
        }
        return {
            ok: false,
            steps,
            elapsedMs: Date.now() - startedAt,
            errorCode: 'failed',
            errorMessage: err instanceof Error ? err.message : 'Image generation failed.',
        };
    } finally {
        sub?.remove();
    }
}
