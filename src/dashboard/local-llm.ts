import AsyncStorage from '@react-native-async-storage/async-storage';
import { initLlama, type LlamaContext, type RNLlamaOAICompatibleMessage, type TokenData } from 'llama.rn';
import type { LocalUserProfile } from '../setup-pages/user-profile';

export type GenerationPhase = 'loading' | 'processing' | 'thinking' | 'generating';

export interface StreamUpdate {
  phase: GenerationPhase;
  statusText: string;
  content: string;
  thinking: string;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface DownloadedFileMeta {
  filePath?: string;
  fileName?: string;
  sizeBytes?: number;
}

const CHAT_FILES_KEY = '@rivo_downloaded_model_files';
const STOP_TOKENS = [
  '</s>',
  '<|end|>',
  '<|im_end|>',
  '<|eot_id|>',
  '<|end_of_text|>',
  '<end_of_turn>',
  '<|endoftext|>',
  '[/INST]',
  '<|user|>',
  '<|assistant|>',
];
const CONTROL_TOKEN_RE = /<\|(?:im_end|im_start|eot_id|end_of_text|endoftext|end|begin_of_text|start_header_id|end_header_id|assistant|user|system|channel)\|?>|<\/?s>|<end_of_turn>|<start_of_turn>|\[\/?INST\]|<<\/?SYS>>/g;
const REASONING_PAIRS: Array<[RegExp, RegExp]> = [
  [/<think>/i, /<\/think>/i],
  [/<thought>/i, /<\/thought>/i],
  [/<\|thought\|>/i, /<\|\/thought\|>/i],
  [/<reasoning>/i, /<\/reasoning>/i],
];

let cachedModelId: string | null = null;
let cachedCtx: LlamaContext | null = null;
let activeCtx: LlamaContext | null = null;

function normalizeModelPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('file://')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function stripControlTokens(text: string): string {
  return text.replace(CONTROL_TOKEN_RE, '');
}

function isCodingQuery(prompt: string): boolean {
  return /(```|function\s|const\s|let\s|var\s|class\s|import\s|export\s|def\s|return\s|select\s.*from|react|typescript|javascript|python|kotlin|swift|java|c\+\+|html|css|sql|bug|error|stack trace|debug|refactor|algorithm|regex|api\s)/i.test(
    prompt,
  );
}

function getModelRuntimeConfig(
  modelId: string,
  modelName: string,
  mode: 'Instant' | 'Thinking',
  prompt: string,
) {
  const hay = `${modelId} ${modelName}`.toLowerCase();
  const coding = isCodingQuery(prompt);
  const isLarge = /(7b|8b|9b|12b|14b)/i.test(hay);
  const isMedium = /(3b|4b)/i.test(hay);

  const nCtx = isLarge
    ? 2048
    : isMedium
      ? mode === 'Thinking'
        ? 4096
        : 2048
      : mode === 'Thinking'
        ? 4096
        : 3072;

  const nPredict = coding
    ? mode === 'Thinking'
      ? 1536
      : 1024
    : mode === 'Thinking'
      ? 1536
      : 768;

  const temperature = coding ? 0.2 : mode === 'Thinking' ? 0.5 : 0.55;
  const topP = coding ? 0.9 : 0.9;

  return {
    nCtx,
    nPredict,
    temperature,
    topP,
    coding,
    enableThinking: mode === 'Thinking',
  };
}

function isSimpleGreeting(prompt: string): boolean {
  return /^(hi+|h+e+y+|h+y+|hello+|yo+|sup+|good\s*(morning|afternoon|evening|night)|how are you\??|what'?s up\??)[!.,?\s]*$/i.test(
    prompt.trim(),
  );
}

function buildSystemPrompt(
  profile: LocalUserProfile | null | undefined,
  mode: 'Instant' | 'Thinking',
  prompt: string,
): string {
  const coding = isCodingQuery(prompt);
  const greeting = isSimpleGreeting(prompt);
  const userName = profile?.name?.trim();
  const interests = Array.isArray(profile?.interests)
    ? profile.interests.filter(Boolean).join(', ')
    : '';

  const parts: string[] = [
    'You are Rivo AI, made by Sanket Padhyal (GitHub: @sanketpadhyal).',
  ];

  if (userName && !greeting) {
    parts.push(`The user is ${userName}.`);
  }
  if (interests && !greeting) {
    parts.push(`Interests: ${interests}.`);
  }

  if (coding) {
    parts.push(
      'Format clearly like ChatGPT: use fenced code blocks with the language tag, concise bullet points, and a short comparison table when comparing approaches.',
    );
  } else if (greeting) {
    parts.push('Reply warmly in one short friendly sentence with an emoji.');
  } else if (mode === 'Instant') {
    parts.push(
      'Answer directly and cleanly. Use Markdown tables for comparisons, bullet points for lists, > [!TIP] for key takeaways, and fenced code blocks with language tags for code.',
    );
  } else {
    parts.push(
      'Answer thoroughly and clearly like ChatGPT. Use headings, bullet points, Markdown tables for comparisons, > [!TIP] or > [!IMPORTANT] callouts for key notes, checklists for revision steps, and fenced code blocks with language tags for code.',
    );
  }

  return parts.join(' ');
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.6) + 6;
}

function buildContextMessages(
  history: ChatHistoryTurn[],
  systemPrompt: string,
  nCtx: number,
): RNLlamaOAICompatibleMessage[] {
  const maxPromptTokens = Math.max(512, Math.floor(nCtx * 0.72));
  let usedTokens = estimateTokens(systemPrompt);
  const selected: RNLlamaOAICompatibleMessage[] = [];

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    const cost = estimateTokens(turn.text);
    if (selected.length > 0 && usedTokens + cost > maxPromptTokens) {
      break;
    }
    usedTokens += cost;
    selected.unshift({
      role: turn.role,
      content: turn.text,
    });
  }

  return [{ role: 'system', content: systemPrompt }, ...selected];
}

function splitReasoningTags(raw: string): { thinking: string; content: string } {
  const clean = stripControlTokens(raw);
  for (const [openRe, closeRe] of REASONING_PAIRS) {
    const openMatch = openRe.exec(clean);
    if (!openMatch) continue;
    const openIdx = openMatch.index;
    const openEnd = openIdx + openMatch[0].length;
    const rest = clean.slice(openEnd);
    const closeMatch = closeRe.exec(rest);
    if (!closeMatch) {
      return {
        thinking: rest.trimStart(),
        content: clean.slice(0, openIdx).trim(),
      };
    }
    const thinking = rest.slice(0, closeMatch.index).trim();
    const before = clean.slice(0, openIdx);
    const after = rest.slice(closeMatch.index + closeMatch[0].length);
    return {
      thinking,
      content: `${before}${after}`.trimStart(),
    };
  }
  return { thinking: '', content: clean };
}

export async function getModelFilePath(modelId: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(CHAT_FILES_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, DownloadedFileMeta>;
    const entry = map?.[modelId];
    if (entry?.filePath) {
      return normalizeModelPath(entry.filePath);
    }
    return null;
  } catch {
    return null;
  }
}

export async function stopLocalGeneration(): Promise<void> {
  if (!activeCtx) return;
  try {
    await activeCtx.stopCompletion();
  } catch {
  }
}

export async function releaseLocalModel(): Promise<void> {
  if (cachedCtx) {
    try {
      await cachedCtx.release();
    } catch {
    }
  }
  cachedCtx = null;
  cachedModelId = null;
  activeCtx = null;
}

export async function generateLocalReply(params: {
  modelId: string;
  modelName: string;
  mode: 'Instant' | 'Thinking';
  history: ChatHistoryTurn[];
  profile?: LocalUserProfile | null;
  onUpdate: (update: StreamUpdate) => void;
}): Promise<{ content: string; thinking: string }> {
  const { modelId, modelName, mode, history, profile, onUpdate } = params;
  const lastUserTurn = history[history.length - 1]?.text ?? '';
  const cfg = getModelRuntimeConfig(modelId, modelName, mode, lastUserTurn);

  const filePath = await getModelFilePath(modelId);
  if (!filePath) {
    throw new Error(
      `Model file for ${modelName} was not found on device. Please download it from Models first.`,
    );
  }

  let ctx = cachedModelId === modelId ? cachedCtx : null;

  if (!ctx) {
    if (cachedCtx) {
      try {
        await cachedCtx.release();
      } catch {
      }
      cachedCtx = null;
      cachedModelId = null;
    }

    onUpdate({
      phase: 'loading',
      statusText: `Loading ${modelName}...`,
      content: '',
      thinking: '',
    });

    let lastPct = -1;
    ctx = await initLlama(
      {
        model: filePath,
        n_ctx: cfg.nCtx,
        n_batch: 256,
        n_threads: 4,
        flash_attn_type: 'auto',
        cache_type_k: 'q8_0',
        cache_type_v: 'q8_0',
      },
      (progress) => {
        const pct = Math.max(0, Math.min(100, Math.round(progress)));
        if (pct !== lastPct) {
          lastPct = pct;
          onUpdate({
            phase: 'loading',
            statusText: `Loading ${modelName} · ${pct}%`,
            content: '',
            thinking: '',
          });
        }
      },
    );

    cachedCtx = ctx;
    cachedModelId = modelId;
  }

  activeCtx = ctx;

  const enableThinking = cfg.enableThinking && !isSimpleGreeting(lastUserTurn);

  onUpdate({
    phase: 'processing',
    statusText: enableThinking ? 'Analyzing prompt...' : 'Reading prompt...',
    content: '',
    thinking: '',
  });

  const systemPrompt = buildSystemPrompt(profile, mode, lastUserTurn);
  const messages = buildContextMessages(history, systemPrompt, cfg.nCtx);

  let rawStream = '';
  let latestContent = '';
  let latestThinking = '';
  let lastEmitAt = 0;
  let lastPhase: GenerationPhase = 'processing';

  const emitStream = (phase: GenerationPhase, statusText: string, force = false) => {
    const now = Date.now();
    if (!force && phase === lastPhase && now - lastEmitAt < 42) {
      return;
    }
    lastPhase = phase;
    lastEmitAt = now;
    onUpdate({
      phase,
      statusText,
      content: latestContent,
      thinking: latestThinking,
    });
  };

  const handleToken = (data: TokenData) => {
    if (typeof data.reasoning_content === 'string' && data.reasoning_content.length > 0) {
      latestThinking = stripControlTokens(data.reasoning_content);
      if (typeof data.content === 'string') {
        latestContent = stripControlTokens(data.content);
      }
      const phase: GenerationPhase = latestContent.length > 0 ? 'generating' : 'thinking';
      emitStream(phase, phase === 'generating' ? 'Writing...' : 'Thinking...');
      return;
    }

    if (typeof data.content === 'string' && data.content.length > 0) {
      const parsed = splitReasoningTags(data.content);
      latestThinking = parsed.thinking || latestThinking;
      latestContent = parsed.content;
      const inThink = !parsed.content && parsed.thinking.length > 0;
      emitStream(inThink ? 'thinking' : 'generating', inThink ? 'Thinking...' : 'Writing...');
      return;
    }

    rawStream += data.token ?? '';
    const parsed = splitReasoningTags(rawStream);
    latestThinking = parsed.thinking;
    latestContent = parsed.content;
    const inThink = !parsed.content && parsed.thinking.length > 0;
    emitStream(inThink ? 'thinking' : 'generating', inThink ? 'Thinking...' : 'Writing...');
  };

  const baseParams = {
    messages,
    n_predict: cfg.nPredict,
    temperature: cfg.temperature,
    top_p: cfg.topP,
    penalty_repeat: 1.08,
    stop: STOP_TOKENS,
  };

  let result;
  try {
    result = await ctx.completion(
      {
        ...baseParams,
        jinja: true,
        chat_template_kwargs: {
          enable_thinking: enableThinking,
        },
      },
      handleToken,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!/template|jinja|chat/i.test(msg)) {
      activeCtx = null;
      throw err;
    }
    rawStream = '';
    latestContent = '';
    latestThinking = '';
    result = await ctx.completion(
      {
        ...baseParams,
        jinja: false,
        force_pure_content: true,
      },
      handleToken,
    );
  }

  activeCtx = null;

  const finalReasoning = stripControlTokens(result.reasoning_content?.trim() || latestThinking);
  const finalRawContent = result.content || result.text || latestContent || rawStream;
  const parsedFinal = splitReasoningTags(finalRawContent);

  return {
    content: (parsedFinal.content || stripControlTokens(finalRawContent)).trim(),
    thinking: (finalReasoning || parsedFinal.thinking).trim(),
  };
}

export async function generateChatTitle(
  history: ChatHistoryTurn[],
): Promise<string | null> {
  if (!cachedCtx || history.length < 2) return null;
  if (activeCtx) return null;

  const snippet = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text.slice(0, 180)}`)
    .join('\n');

  try {
    const res = await cachedCtx.completion({
      messages: [
        {
          role: 'system',
          content:
            'Summarize what you are helping the user do in 2 to 4 words as a short topic label (for example: "Building C++ Calculator", "Explaining TCP vs UDP", "Planning Exam Study", "Casual Check-In"). Do not repeat the user command. Reply with only the label.',
        },
        {
          role: 'user',
          content: snippet,
        },
      ],
      jinja: true,
      n_predict: 12,
      temperature: 0.3,
      top_p: 0.9,
      chat_template_kwargs: {
        enable_thinking: false,
      },
      stop: ['\n', '.', '</s>', '<|im_end|>', '<|eot_id|>', '<end_of_turn>'],
    });
    const raw = splitReasoningTags(res.content || res.text || '').content;
    const cleaned = raw
      .replace(/["'`#*.:!?]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 4)
      .join(' ');
    if (!cleaned || cleaned.length < 3) return null;
    return cleaned;
  } catch {
    return null;
  }
}

export function getContextStats(
  modelId: string,
  modelName: string,
  mode: 'Instant' | 'Thinking',
  history: ChatHistoryTurn[],
): { usedTokens: number; maxTokens: number; percent: number } {
  const lastUserTurn = history[history.length - 1]?.text ?? '';
  const cfg = getModelRuntimeConfig(modelId, modelName, mode, lastUserTurn);
  const usedTokens = history.reduce((sum, turn) => sum + estimateTokens(turn.text), 0);
  const percent = Math.max(0, Math.min(100, Math.round((usedTokens / cfg.nCtx) * 100)));
  return {
    usedTokens,
    maxTokens: cfg.nCtx,
    percent,
  };
}

export async function compactChatHistory(
  history: ChatHistoryTurn[],
): Promise<string | null> {
  if (history.length < 4) return null;
  const older = history.slice(0, -2);
  const transcript = older
    .map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text.slice(0, 260)}`)
    .join('\n');

  if (cachedCtx && !activeCtx) {
    try {
      const res = await cachedCtx.completion({
        messages: [
          {
            role: 'system',
            content:
              'Summarize the key facts, decisions, and topics from this conversation in 2 to 3 concise sentences.',
          },
          {
            role: 'user',
            content: transcript,
          },
        ],
        jinja: true,
        n_predict: 120,
        temperature: 0.3,
        top_p: 0.9,
        chat_template_kwargs: {
          enable_thinking: false,
        },
        stop: ['</s>', '<|im_end|>', '<|eot_id|>', '<end_of_turn>'],
      });
      const summary = splitReasoningTags(res.content || res.text || '').content.trim();
      if (summary.length > 10) {
        return summary;
      }
    } catch {
    }
  }

  const fallbackTopics = older
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.text.trim().slice(0, 80))
    .join('; ');
  return fallbackTopics ? `Earlier topics discussed: ${fallbackTopics}.` : null;
}
