import { NativeModules } from 'react-native';
import { initLlama, type LlamaContext } from 'llama.rn';
import { releaseLocalModel } from './local-llm';

export const VEENA_FILES = [
    {
        id: 'veena-kavya-q4',
        filename: 'Veena-q4_k_m.gguf',
        bytes: 2472626368,
        url: 'https://huggingface.co/Mungert/Veena-GGUF/resolve/main/Veena-q4_k_m.gguf',
    },
    {
        id: 'veena-snac-decoder',
        filename: 'veena-snac-24khz.onnx',
        bytes: 52600822,
        url: 'https://huggingface.co/onnx-community/snac_24khz-ONNX/resolve/main/onnx/decoder_model.onnx',
    },
] as const;

export const voiceDownloader = NativeModules.RivoModelDownloader as {
    isDownloaded: (filename: string, expectedBytes: number) => Promise<{ exists: boolean; filePath: string; sizeBytes: number }>;
    startDownload: (id: string, url: string, filename: string, name: string, icon: string) => Promise<boolean>;
    getDownloadState: (id: string) => Promise<{ status?: string; bytesWritten?: number; errorMessage?: string }>;
    pauseDownload: (id: string) => Promise<boolean>;
} | undefined;

export const veenaAudio = NativeModules.RivoSpeech as {
    playVeena: (coarse: number[], middle: number[], fine: number[], serial: number) => Promise<void>;
    stop: () => void;
} | undefined;

export async function getVeenaFiles() {
    return Promise.all(VEENA_FILES.map(async (file) => {
        const local = await voiceDownloader?.isDownloaded(file.filename, file.bytes).catch(() => null);
        return { ...file, path: local?.exists && local.sizeBytes === file.bytes ? local.filePath : null };
    }));
}

export async function hasVeenaVoice(): Promise<boolean> {
    return (await getVeenaFiles()).every((file) => file.path);
}

function speechChunks(text: string): string[] {
    const chunks: string[] = [];
    let current = '';
    for (const word of text.replace(/<[^<>]+>/g, '').trim().split(/\s+/u)) {
        if (current && current.length + word.length + 1 > 115) {
            chunks.push(current);
            current = '';
        }
        current = current ? `${current} ${word}` : word;
        if (current.length >= 40 && /[.!?।]$/.test(word)) {
            chunks.push(current);
            current = '';
        }
    }
    if (current) chunks.push(current);
    return chunks;
}

export function decodeVeenaCodes(raw: string): [number[], number[], number[]] {
    const codebookSize = 4096;
    const coarse: number[] = [];
    const middle: number[] = [];
    const fine: number[] = [];
    let frame: number[] = [];
    for (const match of raw.matchAll(/<custom_token_(\d+)>/g)) {
        const token = Number(match[1]) - 10;
        if (token < 0 || token >= 7 * codebookSize) continue;
        const position = Math.floor(token / codebookSize);
        if (position === 0) frame = [];
        if (position !== frame.length) {
            frame = [];
            continue;
        }
        frame.push(token % codebookSize);
        if (frame.length === 7) {
            coarse.push(frame[0]);
            middle.push(frame[1], frame[4]);
            fine.push(frame[2], frame[3], frame[5], frame[6]);
            frame = [];
        }
    }
    return [coarse, middle, fine];
}

let speechContext: LlamaContext | null = null;
let speechJob: Promise<void> | null = null;
let speechVersion = 0;

export async function stopVeena(): Promise<void> {
    speechVersion += 1;
    veenaAudio?.stop();
    await speechContext?.stopCompletion().catch(() => {});
    await speechJob?.catch(() => {});
}

export async function speakWithVeena(text: string, serial: number): Promise<void> {
    const generation = ++speechVersion;
    veenaAudio?.stop();
    await speechContext?.stopCompletion().catch(() => {});
    await speechJob?.catch(() => {});
    if (generation !== speechVersion) return;
    if (!veenaAudio?.playVeena) throw new Error('Update the Android build to use Veena.');
    const audio = veenaAudio;
    const job = (async () => {
        const [model, decoder] = await getVeenaFiles();
        if (!model.path || !decoder.path) throw new Error('Download Veena in Models → Voice to read replies aloud.');
        if (generation !== speechVersion) return;
        await releaseLocalModel();
        if (generation !== speechVersion) return;
        const ctx = await initLlama({
            model: model.path.replace(/^file:\/\//, ''),
            n_ctx: 1024,
            n_batch: 128,
            n_threads: 4,
        });
        const coarse: number[] = [];
        const middle: number[] = [];
        const fine: number[] = [];
        speechContext = ctx;
        try {
            for (const chunk of speechChunks(text)) {
                if (generation !== speechVersion) return;
                const result = await ctx.completion({
                    prompt: `<custom_token_3><spk_kavya> ${chunk}<custom_token_4><custom_token_5><custom_token_1>`,
                    n_predict: Math.min(700, Math.floor(chunk.length * 1.3) * 7 + 21),
                    temperature: 0.4,
                    top_p: 0.9,
                    penalty_repeat: 1.05,
                    stop: ['<custom_token_2>', '<custom_token_6>'],
                });
                if (generation !== speechVersion) return;
                const [c, m, f] = decodeVeenaCodes(result.text);
                if (c.length === 0) throw new Error('Veena could not generate audio for this reply.');
                coarse.push(...c);
                middle.push(...m);
                fine.push(...f);
            }
        } finally {
            speechContext = null;
            await ctx.release();
        }
        if (generation === speechVersion && coarse.length > 0) await audio.playVeena(coarse, middle, fine, serial);
    })();
    speechJob = job;
    try {
        await job;
    } finally {
        if (speechJob === job) speechJob = null;
    }
}
