import { VISION_MODELS } from '../setup-pages/vision-models';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';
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
const VISION_FILES_KEY = '@rivo_downloaded_vision_model_files';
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
let cachedNCtx = 0;
let activeCtx: LlamaContext | null = null;
let stopRequested = false;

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

function isMathQuery(prompt: string): boolean {
  return /(\bcost|total|equation|solve|calculate|compute|algebra|sum|difference|percent|percentage|molarity|\bph\b|how much|how many|widgets|machines|\$\d+)/i.test(
    prompt,
  );
}

function isShortCalculation(prompt: string): boolean {
  return prompt.length <= 240 &&
    /\b(show|use|give|include)\b[^.!?]*\bformula\b/i.test(prompt) &&
    !/\b(each|every|step.by.step|then|verify|compare|explain|practice|table|code|python)\b/i.test(prompt);
}

function isTranslationRequest(prompt: string): boolean {
  return /^(?:please\s+)?translate\b[\s\S]*\b(?:into|to)\s+[^\s.!?]/i.test(prompt.trim());
}

export function isQuizProgressQuery(prompt: string): boolean {
  return /\b(?:quiz|test|mcqs?)\b/i.test(prompt) &&
    /\b(?:progress|score|results?|how (?:did|am) i|how many (?:did i|(?:are )?(?:right|correct|wrong))|what did i (?:miss|get))\b/i.test(prompt) &&
    !/\b(?:new|another|more)\s+(?:quiz|test|mcqs?|questions)\b/i.test(prompt);
}

export function isQuizQuery(prompt: string): boolean {
  if (isQuizProgressQuery(prompt)) return false;
  return /\b(?:quiz me|test me|ask me questions)\b/i.test(prompt) ||
    /^(?:(?:please )?(?:a |an )?)?(?:quiz|mcqs?|practice questions|mock test|trivia)(?:[.!?]?$|\s+(?:on|about|for)\b)/i.test(prompt.trim()) ||
    /\b(?:give|make|create|generate|write|prepare|start|want|need)\b[^.!?]*\b(?:quiz|mcqs?|multiple.choice questions|practice questions|mock test|trivia)\b/i.test(prompt);
}

function getModelRuntimeConfig(
  modelId: string,
  modelName: string,
  mode: 'Instant' | 'Thinking',
  prompt: string,
) {
  const hay = `${modelId} ${modelName}`.toLowerCase();
  const coding = isCodingQuery(prompt);
  const quiz = isQuizQuery(prompt);
  const math = isMathQuery(prompt);
  const translation = isTranslationRequest(prompt);
  const shortCalculation = isShortCalculation(prompt);
  const isLarge = /(7b|8b|9b|12b|14b)/i.test(hay);
  const isMedium = /(3b|4b)/i.test(hay);

  const nCtx = isLarge
    ? 2560
    : isMedium
      ? mode === 'Thinking'
        ? 4096
        : 3072
      : 4096;

  const nPredict = coding
    ? mode === 'Thinking'
      ? 2560
      : 2304
    : quiz
      ? 1200
      : mode === 'Thinking'
        ? 2304
        : 1536;

  const temperature = translation ? 0.1 : math ? 0.12 : coding ? 0.18 : quiz ? 0.28 : mode === 'Thinking' ? 0.28 : 0.25;
  const topP = coding ? 0.85 : 0.88;

  return {
    nCtx,
    nPredict,
    temperature,
    topP,
    coding,
    translation,
    shortCalculation,
    enableThinking: mode === 'Thinking' && !quiz && !translation,
  };
}

function isSimpleGreeting(prompt: string): boolean {
  return /^(hi+|h+e+y+|h+y+|hello+|yo+|sup+|good\s*(morning|afternoon|evening|night)|how are you\??|what'?s up\??)[!.,?\s]*$/i.test(
    prompt.trim(),
  );
}

function isCreatorQuery(prompt: string): boolean {
  return /(who\s+(made|created|built|developed|owns)\s+(you|rivo|rivo\s*agent|this)|made\s+by\s+whom|developed\s+by|built\s+by|created\s+by|your\s+(name|creator|maker|developer|author)|about\s+(rivo|creator)|github|what\s+model|which\s+model|model\s+(are\s+)?you(\s+are)?\s+using|who\s+are\s+(you|u))/i.test(
    prompt,
  );
}

function isDirectIdentityQuery(prompt: string): boolean {
  const clean = prompt.trim();
  if (!clean || clean.length > 140) return false;
  if (/(code|python|javascript|explain\s+how|tutorial|compare|vs\b|write\s+a)/i.test(clean)) {
    return false;
  }
  return /^(what'?s?\s+is\s+)?(your\s+name\??|who\s+are\s+(you|u)\??|made\s+by\s+whom\??|created\s+by\s+whom\??|developed\s+by\s+whom\??)$|((who\s+(made|created|built|developed)\s+(you|rivo|rivo\s*agent|this))|(rivo(\s*agent)?\s+is\s+(made|created|built|developed)\s+by)|(model\s+(are\s+)?you(\s+are)?\s+using)|(which|what)\s+model\s+(are\s+you|is\s+this))/i.test(
    clean,
  );
}

function buildSystemPrompt(
  profile: LocalUserProfile | null | undefined,
  mode: 'Instant' | 'Thinking',
  prompt: string,
  modelName: string,
): string {
  const coding = isCodingQuery(prompt);
  const quiz = isQuizQuery(prompt);
  const math = isMathQuery(prompt);
  const greeting = isSimpleGreeting(prompt);
  if (isTranslationRequest(prompt)) {
    return 'Translate the source text into the requested language. Use its standard writing system unless the user asks otherwise. Keep the meaning, names, numbers, times, and places. Return only the translation unless the user requests other output. Use the conversation if the request refers to earlier text.';
  }

  const userName = profile?.name?.trim();
  const about = profile?.about?.trim();
  const replyStyle = profile?.replyStyle;
  const interests = Array.isArray(profile?.interests)
    ? profile.interests.filter(Boolean).join(', ')
    : '';
  const activeModel = modelName?.trim() || 'local on-device model';

  const parts: string[] = [
    'Use each language the user requests, even when the request is written in English. Otherwise answer in the language of the user’s message.',
    'You are Rivo Agent, an accurate, helpful offline AI assistant.',
    'Be scientifically and factually accurate; use exact terminology, double-check formulas, and finish every sentence cleanly.',
    'Answer what the user asked, then stop. Keep simple answers short. Add examples, tables, and follow-up material only when requested or needed to answer.',
    'When translating, use the target language’s usual writing system unless asked otherwise. Preserve names, numbers, times, places, and meaning across versions.',
  ];

  if (isCreatorQuery(prompt)) {
    parts.push(
      `You are Rivo Agent, developed by Sanket Padhyal (GitHub: @sanketpadhyal), currently powered by the local model "${activeModel}" on the user's device. Never claim to be created by Meta AI, OpenAI, Google, or BERT.`,
    );
  }

  if (userName) {
    parts.push(`The user talking to you is ${userName}. Remember their name and address them naturally when appropriate.`);
  }
  if (about) {
    parts.push(`About the user: ${about}. Adapt your tone and explanations to fit this background.`);
  }
  if (interests) {
    parts.push(`User interests: ${interests}. Tailor examples, analogies, and suggestions to these interests when relevant.`);
  }
  if (replyStyle === 'concise' && !quiz) {
    parts.push('Keep answers brief and to the point.');
  } else if (replyStyle === 'detailed') {
    parts.push('Give more detail when the task calls for it. Respect the length and format requested.');
  }

  if (quiz) {
    parts.push(
      'Create the requested number of distinct multiple-choice questions on the requested topic. Use one block per question: open with :::quiz on its own line, then write Q:, A), B), C), D), Answer:, and Explanation: on separate lines, and close with ::: on its own line. Answer: contains the single correct option letter. Explanation: gives one sentence that directly supports that option for that question. Use precise, unambiguous wording. Check that the letter matches the correct option before opening the next block. Output only quiz blocks. Example of the format (use the user’s topic, not this question):\n:::quiz\nQ: How many hours are in one day?\nA) 12\nB) 18\nC) 24\nD) 48\nAnswer: C\nExplanation: One day contains 24 hours.\n:::',
    );
  } else if (greeting) {
    parts.push('Reply warmly in one short friendly sentence with an emoji.');
  } else {
    if (isShortCalculation(prompt)) {
      parts.push('Show only the formula, substituted values, and result with units.');
    } else if (math) {
      parts.push(
        'Use the given setup throughout. Calculate each requested quantity, label it with its units, and verify the result against the original conditions. For full dissociation, multiply concentration by the number of ions released per molecule. Compute pH directly from hydrogen ion molarity using pH = -log10([H+]). Use pOH = -log10([OH-]) when hydroxide molarity is given. Include the evaluated result and check that it agrees with the stated acidity.',
      );
    }
    parts.push(
      'When a request specifies multiple deliverables, include each one in the requested order and place any requested final answer after them.',
    );
    if (coding) {
      parts.push(
        'Use fenced code blocks with a language tag. Include required imports and return the computed result. Fill each requested Markdown table row with an actual comparison.',
      );
    }
    if (!math && !coding) {
      parts.push(
        mode === 'Instant'
          ? 'Write in a natural, conversational style with short, airy paragraphs. Highlight key terms, names, and numbers in **bold**, and use bullet lists or fenced code blocks only when helpful.'
          : 'Write in a clean, natural Meta AI style with well-spaced paragraphs. Highlight key terms, names, and takeaways in **bold**, and use short headings, bullet lists, tables, or fenced code blocks cleanly when organizing multi-part answers.',
      );
    }
  }

  if (mode === 'Thinking' && !quiz && !greeting) {
    parts.push(
      'Keep internal thinking brief and focused so the full answer completes cleanly in one pass without truncation.',
    );
  }

  return parts.join(' ');
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.6) + 6;
}

function remainingGenerationTokens(messages: RNLlamaOAICompatibleMessage[], nCtx: number): number {
  const promptTokens = messages.reduce(
    (sum, message) => sum + estimateTokens(typeof message.content === 'string' ? message.content : ''),
    0,
  );
  return Math.max(0, nCtx - promptTokens - 64);
}

function buildContextMessages(
  history: ChatHistoryTurn[],
  systemPrompt: string,
  nCtx: number,
): RNLlamaOAICompatibleMessage[] {
  const maxPromptTokens = Math.max(512, Math.floor(nCtx * 0.60));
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
  const thoughts: string[] = [];
  let remaining = clean;
  for (const [openRe, closeRe] of REASONING_PAIRS) {
    let safety = 0;
    while (safety < 8) {
      safety += 1;
      const openMatch = openRe.exec(remaining);
      if (!openMatch) break;
      const openIdx = openMatch.index;
      const openEnd = openIdx + openMatch[0].length;
      const rest = remaining.slice(openEnd);
      const closeMatch = closeRe.exec(rest);
      if (!closeMatch) {
        const tailThought = rest.trim();
        if (tailThought) thoughts.push(tailThought);
        remaining = remaining.slice(0, openIdx).trimEnd();
        break;
      }
      const thought = rest.slice(0, closeMatch.index).trim();
      if (thought) thoughts.push(thought);
      remaining = `${remaining.slice(0, openIdx)}${rest.slice(closeMatch.index + closeMatch[0].length)}`;
    }
    remaining = remaining.replace(new RegExp(closeRe.source, 'gi'), '');
  }
  return {
    thinking: thoughts.join('\n\n').trim(),
    content: remaining.trimStart(),
  };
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
  stopRequested = true;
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
  cachedNCtx = 0;
  activeCtx = null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findRepetitionLoopStart(text: string): number {
  if (text.length < 90) return -1;
  const tailOffset = Math.max(0, text.length - 2600);
  const sample = text.slice(tailOffset);

  const inlineRepeatMatch = sample.match(/(.{42,180}?)\s*\1(?:\s*\1)*/);
  if (inlineRepeatMatch && inlineRepeatMatch.index !== undefined) {
    const firstChunk = inlineRepeatMatch[1].trim();
    if (firstChunk.length >= 42 && /[A-Za-z]{4,}/.test(firstChunk)) {
      return tailOffset + inlineRepeatMatch.index + inlineRepeatMatch[1].length;
    }
  }

  const pipeEchoMatch = text.match(/\n?#{1,6}\s+[^|\n]{6,}\|\s*#{1,6}/);
  if (pipeEchoMatch && pipeEchoMatch.index !== undefined) {
    return pipeEchoMatch.index;
  }

  const conclusionMatch = text.match(
    /(?:^|\n)(?:#{1,4}\s*|\d+\.\s+)?(?:\*\*)?(?:Final Answer|In summary|To summarize)\b[:\s*]*[^\n]{8,}[.!?:)"'\]*]/im,
  );
  if (conclusionMatch && conclusionMatch.index !== undefined) {
    const afterConclusionStart = conclusionMatch.index + conclusionMatch[0].length;
    const remainder = text.slice(afterConclusionStart);
    const restartAfterConclusion = remainder.match(
      /\n+(?:To (?:calculate|find|solve|determine)\b|Let'?s (?:denote|solve|calculate)\b|#{1,4}\s*Step\s*\d+\b|\*\*Step\s*\d+\b|\*\*Final Answer\b|###\s*Final Answer\b)/i,
    );
    if (restartAfterConclusion && restartAfterConclusion.index !== undefined) {
      return afterConclusionStart + restartAfterConclusion.index;
    }
  }

  const seenStepHeadings = new Map<string, number>();
  const fullLines = text.split('\n');
  let fullCursor = 0;
  for (const rawLine of fullLines) {
    const stepMatch = rawLine.trim().match(/^(?:#{1,4}\s*|\*\*)(Step\s+\d+)\b[:\s*]*([^\n|]{0,40})/i);
    if (stepMatch) {
      const stepNumKey = stepMatch[1].toLowerCase().replace(/\s+/g, ' ');
      const stepPrefix = stepMatch[2].replace(/\*\*/g, '').trim().toLowerCase().slice(0, 18);
      if (seenStepHeadings.has(stepNumKey)) {
        const prevPrefix = seenStepHeadings.get(stepNumKey) ?? 0;
        if (fullCursor - prevPrefix > 40 && stepPrefix.length >= 0) {
          return fullCursor;
        }
      } else {
        seenStepHeadings.set(stepNumKey, fullCursor);
      }
    }
    fullCursor += rawLine.length + 1;
  }

  if (text.length < 320) return -1;

  const lines = sample.split('\n');
  const seenCounts = new Map<string, number>();
  const firstPos = new Map<string, number>();
  let cursor = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length >= 34 && !/^[-|:\s]+$/.test(trimmed)) {
      const key = trimmed.replace(/\s+/g, ' ').toLowerCase();
      const count = (seenCounts.get(key) ?? 0) + 1;
      seenCounts.set(key, count);
      if (!firstPos.has(key)) {
        firstPos.set(key, cursor);
      }
      if (count >= 3) {
        const secondIdx = sample.indexOf(trimmed, (firstPos.get(key) ?? 0) + trimmed.length);
        return tailOffset + (secondIdx >= 0 ? secondIdx : cursor);
      }
    }
    cursor += rawLine.length + 1;
  }

  for (const blockLen of [280, 210]) {
    if (sample.length < blockLen * 2 + 24) continue;
    const endChunk = sample.slice(-blockLen).trim();
    if (endChunk.length < 140) continue;
    const earlierSlice = sample.slice(0, -blockLen);
    const hitIdx = earlierSlice.lastIndexOf(endChunk);
    if (hitIdx !== -1) {
      return tailOffset + sample.length - blockLen;
    }
  }

  return -1;
}

function sanitizeRepeatedOutput(text: string): string {
  let clean = text.replace(/^(#{1,6}\s+[^\n|]{4,}?)\s*\|\s*#{1,6}\s*$/gm, '$1');
  for (let i = 0; i < 4; i += 1) {
    const loopAt = findRepetitionLoopStart(clean);
    if (loopAt === -1) break;
    clean = clean.slice(0, loopAt).trimEnd();
  }
  return clean;
}

function hasCompletedConclusion(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 40 || hasStructuralTruncation(trimmed)) return false;
  const tail = trimmed.slice(-900);
  const markerMatch = tail.match(
    /(?:^|\n)(?:#{1,4}\s*)?(?:\*\*)?(?:Final Answer|In summary|To summarize|Conclusion)\b[:\s*]*([^\n]{6,})/im,
  );
  if (markerMatch && markerMatch.index !== undefined) {
    const fromMarker = tail.slice(markerMatch.index).trim();
    const lastChar = fromMarker.replace(/[*`]+$/g, '').trim().slice(-1);
    if (fromMarker.length >= 24 && /[.!?)"'\]%0-9°]/.test(lastChar)) {
      return true;
    }
  }
  return false;
}

function trimDanglingFragment(text: string): string {
  let clean = text.trimEnd();
  if (clean.length < 90) return clean;
  clean = clean.replace(/\n+#{1,6}\s+[^\n]{0,80}\s*$/, '').trimEnd();
  const fenceCount = (clean.match(/```/g) || []).length;
  if (fenceCount % 2 === 1) return clean;
  const lines = clean.split('\n');
  const lastLine = (lines[lines.length - 1] ?? '').trim();
  if (!lastLine || /^[-*•\d.]\s/.test(lastLine) || /^```/.test(lastLine) || /^:::$/.test(lastLine)) {
    return clean;
  }
  if (/[.!?:)"'`\]%0-9°*]$/.test(lastLine)) {
    return clean;
  }
  const truncatedEnding =
    /\b(?:will|would|should|could|can|may|might|must|is|are|was|were|have|has|had|do|does|did|to|for|of|in|on|at|by|from|with|as|into|through|over|between|the|a|an|this|that|these|those|our|your|its|their|and|or|but|so|if|when|while|because|since|then|than|very|quite|final answe|answe|calculat|determin|concentrat|equilibr|dissociat)\s*$/i.test(
      lastLine,
    ) || /(?:\(|\[|\\\[|\\\()[^)\]]*$/.test(lastLine);
  if (!truncatedEnding) {
    return clean;
  }
  let bestSentenceEnd = -1;
  const sentenceEndRe = /[.!?](?:\*\*|["')\]])?(?=\s|$)/g;
  let match: RegExpExecArray | null = sentenceEndRe.exec(clean);
  while (match !== null) {
    bestSentenceEnd = match.index + match[0].length;
    match = sentenceEndRe.exec(clean);
  }
  if (bestSentenceEnd >= 40 && clean.length - bestSentenceEnd < 240) {
    return clean.slice(0, bestSentenceEnd).trimEnd();
  }
  const withoutLastLine = lines.slice(0, -1).join('\n').trimEnd();
  if (withoutLastLine.length >= 40 && /[.!?)"'\]]$/.test(withoutLastLine)) {
    return withoutLastLine;
  }
  return clean;
}

function hasStructuralTruncation(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 16) return false;
  const fenceCount = (trimmed.match(/```/g) || []).length;
  if (fenceCount % 2 === 1) return true;
  const boldCount = (trimmed.match(/\*\*/g) || []).length;
  if (boldCount % 2 === 1) return true;
  const quizOpenCount = (trimmed.match(/^:::quiz\b/gim) || []).length;
  const quizCloseCount = (trimmed.match(/^:::\s*$/gm) || []).length;
  if (quizOpenCount > quizCloseCount) return true;
  if (/\([^()]*$/.test(trimmed.slice(-120))) return true;
  const lastLine = trimmed.split('\n').pop()?.trim() ?? '';
  if (!lastLine || /^:::\s*$/.test(lastLine)) return false;
  if (/^#{1,6}\s/.test(lastLine)) return true;
  if (/[,;\-(\[{+]$/.test(lastLine)) return true;
  if (/:\s*$/.test(lastLine) && lastLine.length < 140 && !/^https?:/.test(lastLine)) return true;
  return false;
}

function looksCutOff(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 24) return false;
  if (hasStructuralTruncation(trimmed)) return true;
  const lastLine = trimmed.split('\n').pop()?.trim() ?? '';
  if (!lastLine) return false;
  if (/^:::\s*$/.test(lastLine)) return false;
  if (/^#{1,6}\s/.test(lastLine)) return true;
  if (/^(?:\d+\.|[-*•])\s*\*{0,2}[A-Za-z0-9]/.test(lastLine) && !/[.!?:"'`)\]|%*0-9]$/.test(lastLine)) {
    return true;
  }
  if (/^>\s/.test(lastLine) && !/[.!?:"'`)\]*]$/.test(lastLine)) return true;
  return /[,;\-(\[{+]$/.test(lastLine) || (/:\s*$/.test(lastLine) && !/^:::$/.test(lastLine));
}

function mergeContinuationText(base: string, chunk: string): string {
  const withoutHeader = stripControlTokens(chunk).replace(
    /^(?:\s*---\s*|\s*#{1,4}\s*Remaining\s+Part\b[^\n]*\n?)+/i,
    '',
  );
  const hadLeadingSpace = /^[ \t\n]/.test(withoutHeader);
  const cleanChunk = withoutHeader.trimStart();
  if (!cleanChunk) return base;
  if (!base) return cleanChunk;

  const recentBase = base.slice(-1600);
  const recentLines = new Set(
    recentBase
      .split('\n')
      .map((l) => l.replace(/^[-*•\d.\s]+/, '').replace(/\*\*/g, '').trim().toLowerCase())
      .filter((l) => l.length >= 16),
  );

  const rawLines = cleanChunk.split('\n');
  let droppedFirstLine = false;
  const filteredLines = rawLines.filter((line, idx) => {
    const norm = line.replace(/^[-*•\d.\s]+/, '').replace(/\*\*/g, '').trim().toLowerCase();
    if (!norm) return true;
    if (/^remaining\s+part\b/i.test(norm)) {
      if (idx === 0) droppedFirstLine = true;
      return false;
    }
    if (recentLines.has(norm)) {
      if (idx === 0) droppedFirstLine = true;
      return false;
    }
    return true;
  });

  let trimmedChunk = filteredLines.join('\n').replace(/^\s+/, '');
  if (!trimmedChunk) return base;

  const firstChunkLine = trimmedChunk.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
  if (/^#{1,6}\s+[^|\n]*\|\s*#{1,6}/.test(firstChunkLine)) {
    return base;
  }
  if (
    base.length > 180 &&
    /^(?:to (?:calculate|find|solve|determine)\b|let'?s (?:denote|solve|calculate)\b)/i.test(firstChunkLine)
  ) {
    return base;
  }
  const chunkStepMatch = firstChunkLine.match(/^(?:#{1,4}\s*|\*\*)Step\s+(\d+)\b/i);
  if (chunkStepMatch && new RegExp(`\\bStep\\s+${chunkStepMatch[1]}\\b`, 'i').test(base)) {
    return base;
  }

  if (trimmedChunk.length >= 40) {
    const probe = trimmedChunk.slice(0, 60);
    const dupPos = recentBase.indexOf(probe);
    if (dupPos !== -1) {
      let overlapAdvance = probe.length;
      while (
        dupPos + overlapAdvance < recentBase.length &&
        overlapAdvance < trimmedChunk.length &&
        recentBase[dupPos + overlapAdvance] === trimmedChunk[overlapAdvance]
      ) {
        overlapAdvance += 1;
      }
      const afterOverlap = trimmedChunk.slice(overlapAdvance).replace(/^\s+/, '');
      if (!afterOverlap) return base;
      trimmedChunk = afterOverlap;
    }
  }
  const baseTail = base.slice(-160);
  const maxOverlap = Math.min(120, baseTail.length, trimmedChunk.length);
  for (let len = maxOverlap; len >= 10; len -= 1) {
    const suffix = baseTail.slice(-len);
    if (trimmedChunk.startsWith(suffix)) {
      return `${base}${trimmedChunk.slice(len)}`;
    }
  }
  const startsBlock = /^(?:[-*•#]|\d+\.|\*\*[A-Z])/.test(trimmedChunk);
  if (startsBlock) {
    return `${base.trimEnd()}\n${trimmedChunk}`;
  }
  const joinWordDirectly =
    !hadLeadingSpace &&
    !droppedFirstLine &&
    /[A-Za-z0-9]$/.test(base) &&
    /^[a-z0-9]/.test(trimmedChunk);
  const needsSpace =
    !joinWordDirectly &&
    !/[\s\n(\[{/*]$/.test(base) &&
    !/^[\s\n.,!?;:)\]}]/.test(trimmedChunk);
  return `${base}${needsSpace ? ' ' : ''}${trimmedChunk}`;
}

function buildCompactContinuationMessages(
  systemPrompt: string,
  userPrompt: string,
  accumulatedContent: string,
  compact: boolean,
): RNLlamaOAICompatibleMessage[] {
  const cleanUserQuestion = userPrompt.replace(/\n\[Tool\s+[^\]]*$/s, '').trim() || userPrompt;
  if (accumulatedContent.trim().length < 20) {
    return [
      {
        role: 'system',
        content: `${systemPrompt} Give ONLY the final clear, step-by-step answer directly. Do NOT output <think> tags or ramble.`,
      },
      {
        role: 'user',
        content: (compact ? cleanUserQuestion : userPrompt).slice(0, compact ? 960 : 1600),
      },
    ];
  }
  const tailChars = compact ? 240 : 420;
  const partialTail = accumulatedContent.slice(-tailChars);
  const promptSnippet = cleanUserQuestion.slice(0, compact ? 960 : 1600);
  return [
    {
      role: 'system',
      content: `${systemPrompt} Continue ONLY the unfinished final sentence or remaining step from where the text stopped. Never repeat earlier steps, never restart from the beginning, and stop immediately once the final answer is complete.`,
    },
    {
      role: 'user',
      content: `Question: ${promptSnippet}\n\nText ended at:\n${partialTail}\n\nContinue seamlessly from the exact end above and stop once finished.`,
    },
  ];
}

export async function generateLocalReply(params: {
  modelId: string;
  modelName: string;
  mode: 'Instant' | 'Thinking';
  history: ChatHistoryTurn[];
  profile?: LocalUserProfile | null;
  onUpdate: (update: StreamUpdate) => void;
  getQuizCards?: (text: string) => string[];
}): Promise<{ content: string; thinking: string }> {
  const { modelId, modelName, mode, history, profile, onUpdate } = params;
  const lastUserTurn = history[history.length - 1]?.text ?? '';
  if (isDirectIdentityQuery(lastUserTurn)) {
    const activeModel = modelName?.trim() || 'your selected local model';
    const answer = [
      `I'm **Rivo Agent**, an offline on-device AI assistant.`,
      '',
      `- **Developed by:** Sanket Padhyal (GitHub: **@sanketpadhyal**)`,
      `- **Current model:** **${activeModel}** (running locally on your device)`,
    ].join('\n');
    onUpdate({
      phase: 'generating',
      statusText: 'Answering...',
      content: answer,
      thinking: '',
    });
    return { content: answer, thinking: '' };
  }
  const cfg = getModelRuntimeConfig(modelId, modelName, mode, lastUserTurn);
  stopRequested = false;

  const filePath = await getModelFilePath(modelId);
  if (!filePath) {
    throw new Error(
      `Model file for ${modelName} was not found on device. Please download it from Models first.`,
    );
  }

  let ctx = cachedModelId === modelId && cachedNCtx >= cfg.nCtx ? cachedCtx : null;

  if (!ctx) {
    if (cachedCtx) {
      try {
        await cachedCtx.release();
      } catch {
      }
      cachedCtx = null;
      cachedModelId = null;
      cachedNCtx = 0;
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
    cachedNCtx = cfg.nCtx;
  }

  activeCtx = ctx;

  const enableThinking = cfg.enableThinking;

  const quizMode = isQuizQuery(lastUserTurn);
  const requestedCount = lastUserTurn.match(/\b(\d+)\s*[- ]?\s*(?:mcqs?|(?:multiple[ -]choice |practice )?questions|quiz questions)\b/i);
  const quizTarget = requestedCount ? Math.min(20, Math.max(1, Number(requestedCount[1]))) : null;
  const prompt = buildSystemPrompt(profile, mode, lastUserTurn, modelName);
  const systemPrompt = quizMode && quizTarget ? `${prompt} Produce exactly ${quizTarget} questions before stopping.` : prompt;
  onUpdate({
    phase: 'processing',
    statusText: quizMode ? 'Creating quiz...' : enableThinking ? 'Analyzing prompt...' : 'Reading prompt...',
    content: '',
    thinking: '',
  });
  const messages = buildContextMessages(history, systemPrompt, cfg.nCtx);

  let accumulatedContent = '';
  let accumulatedThinking = '';
  let lastEmitAt = 0;
  let lastPhase: GenerationPhase = 'processing';
  const maxContinuations = quizMode ? 2 : 3;
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let queuedUpdate: StreamUpdate | null = null;

  const flushEmit = () => {
    if (emitTimer) {
      clearTimeout(emitTimer);
      emitTimer = null;
    }
    if (!queuedUpdate) return;
    const next = queuedUpdate;
    queuedUpdate = null;
    lastPhase = next.phase;
    lastEmitAt = Date.now();
    onUpdate(next);
  };

  const emitIntervalMs = quizMode ? 24 : 34;
  const emitStream = (
    phase: GenerationPhase,
    statusText: string,
    content: string,
    thinking: string,
    force = false,
  ) => {
    queuedUpdate = { phase, statusText, content, thinking };
    const elapsed = Date.now() - lastEmitAt;
    if (force || phase !== lastPhase || elapsed >= emitIntervalMs) {
      flushEmit();
      return;
    }
    if (!emitTimer) {
      emitTimer = setTimeout(flushEmit, Math.max(12, emitIntervalMs - elapsed));
    }
  };

  const runCompletionPass = async (
    passMessages: RNLlamaOAICompatibleMessage[],
    passPredict: number,
    allowThinking: boolean,
    isContinuation: boolean,
    statusWhenWriting: string,
  ) => {
    let rawStream = '';
    let passContent = '';
    let passThinking = '';
    let loopDetected = false;

    const guardLoop = (candidate: string): string => {
      const loopAt = findRepetitionLoopStart(candidate);
      if (loopAt !== -1) {
        if (!loopDetected) {
          loopDetected = true;
          try {
            Promise.resolve(ctx.stopCompletion()).catch(() => { });
          } catch {
          }
        }
        return candidate.slice(0, loopAt).trimEnd();
      }
      return candidate;
    };

    const handleToken = (data: TokenData) => {
      if (loopDetected) return;
      if (typeof data.reasoning_content === 'string' && data.reasoning_content.length > 0) {
        passThinking = stripControlTokens(data.reasoning_content);
        if (typeof data.content === 'string') {
          passContent = stripControlTokens(data.content);
        }
        const rawMerged = isContinuation
          ? mergeContinuationText(accumulatedContent, passContent)
          : passContent;
        const mergedContent = guardLoop(rawMerged);
        const mergedThinking = allowThinking ? passThinking : accumulatedThinking;
        const phase: GenerationPhase =
          mergedContent.length > accumulatedContent.length || (!isContinuation && mergedContent.length > 0)
            ? 'generating'
            : 'thinking';
        emitStream(
          phase,
          phase === 'generating' ? statusWhenWriting : 'Thinking...',
          mergedContent,
          mergedThinking,
        );
        return;
      }

      if (typeof data.content === 'string' && data.content.length > 0) {
        const parsed = splitReasoningTags(data.content);
        passThinking = parsed.thinking || passThinking;
        passContent = parsed.content;
        const rawMerged = isContinuation
          ? mergeContinuationText(accumulatedContent, passContent)
          : passContent;
        const mergedContent = guardLoop(rawMerged);
        const mergedThinking = allowThinking ? passThinking : accumulatedThinking;
        const inThink = !isContinuation && !parsed.content && parsed.thinking.length > 0;
        emitStream(
          inThink ? 'thinking' : 'generating',
          inThink ? 'Thinking...' : statusWhenWriting,
          mergedContent,
          mergedThinking,
        );
        return;
      }

      rawStream += data.token ?? '';
      const parsed = splitReasoningTags(rawStream);
      passThinking = parsed.thinking;
      passContent = parsed.content;
      const rawMerged = isContinuation
        ? mergeContinuationText(accumulatedContent, passContent)
        : passContent;
      const mergedContent = guardLoop(rawMerged);
      const mergedThinking = allowThinking ? passThinking : accumulatedThinking;
      const inThink = !isContinuation && !parsed.content && parsed.thinking.length > 0;
      emitStream(
        inThink ? 'thinking' : 'generating',
        inThink ? 'Thinking...' : statusWhenWriting,
        mergedContent,
        mergedThinking,
      );
    };

    const thinkingBudget = allowThinking ? Math.floor(passPredict / 3) : 0;

    const baseParams = {
      messages: passMessages,
      n_predict: passPredict,
      temperature: cfg.temperature,
      top_p: cfg.topP,
      penalty_last_n: 192,
      penalty_repeat: cfg.translation ? 1 : isContinuation ? 1.24 : 1.2,
      penalty_freq: cfg.translation ? 0 : isContinuation ? 0.28 : 0.22,
      penalty_present: cfg.translation ? 0 : 0.15,
      stop: STOP_TOKENS,
    };

    let result;
    try {
      result = await ctx.completion(
        {
          ...baseParams,
          jinja: true,
          reasoning_format: 'auto',
          enable_thinking: allowThinking && thinkingBudget > 0,
          thinking_budget_tokens: thinkingBudget,
          chat_template_kwargs: {
            enable_thinking: allowThinking && thinkingBudget > 0,
          },
        },
        handleToken,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!/template|jinja|chat/i.test(msg)) {
        throw err;
      }
      rawStream = '';
      passContent = '';
      passThinking = '';
      result = await ctx.completion(
        {
          ...baseParams,
          jinja: false,
          force_pure_content: true,
          thinking_budget_tokens: thinkingBudget,
        },
        handleToken,
      );
    }

    const finalReasoning = stripControlTokens(result.reasoning_content?.trim() || passThinking);
    const finalRawContent = result.content || passContent ||
      (result.reasoning_content ? '' : result.text || rawStream);
    const parsedFinal = splitReasoningTags(finalRawContent);
    const finalPassContent = parsedFinal.content;

    return {
      result,
      content: finalPassContent,
      thinking: allowThinking ? finalReasoning || parsedFinal.thinking : '',
      loopDetected,
    };
  };

  try {
    let pass = 0;
    let forceCompact = false;
    let retriedLoop = false;

    while (pass <= maxContinuations && !stopRequested) {
      const isContinuation = pass > 0 && accumulatedContent.trim().length > 0;
      let passMessages = messages;
      if (quizMode && pass > 0 && params.getQuizCards) {
        const completed = params.getQuizCards(accumulatedContent).length;
        const missing = Math.max(1, (quizTarget ?? 1) - completed);
        const request = completed > 0
          ? `Original request: ${lastUserTurn}\n\nAlready completed:\n${accumulatedContent}\n\nWrite exactly ${missing} new questions to complete the quiz. Do not repeat the completed questions.`
          : `${lastUserTurn}\n\nStart immediately with :::quiz and finish each question before starting the next.`;
        passMessages = [
          { role: 'system', content: prompt },
          ...messages.slice(1, -1),
          { role: 'user', content: request },
        ];
      } else if (isContinuation || forceCompact) {
        passMessages = buildCompactContinuationMessages(
          systemPrompt,
          lastUserTurn,
          accumulatedContent,
          forceCompact || pass >= 2,
        );
      }
      const remainingCtx = remainingGenerationTokens(passMessages, cfg.nCtx);
      if (remainingCtx === 0) {
        if (accumulatedContent.trim()) break;
        throw new Error('The prompt exceeds this model’s context window. Shorten it and try again.');
      }
      const outputBudget = cfg.shortCalculation
        ? pass === 0 && enableThinking ? 384 : 256
        : isContinuation ? Math.max(512, Math.floor(cfg.nCtx * 0.45)) : cfg.nPredict;
      const passPredict = Math.min(remainingCtx, outputBudget);

      if (isContinuation) {
        if (forceCompact) {
          emitStream(
            'processing',
            'Compacting context...',
            accumulatedContent,
            accumulatedThinking,
            true,
          );
          await delay(250);
          if (stopRequested) break;
        }
        emitStream(
          'generating',
          'Continuing answer...',
          accumulatedContent,
          accumulatedThinking,
          true,
        );
      }

      let outcome;
      try {
        outcome = await runCompletionPass(
          passMessages,
          passPredict,
          pass === 0 && enableThinking,
          isContinuation,
          isContinuation ? 'Continuing answer...' : 'Writing...',
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '';
        const isContextError = /context|kv|slot|batch|length|memory|overflow|full/i.test(errMsg);
        if (stopRequested || (!isContextError && accumulatedContent.length === 0) || pass >= maxContinuations) {
          if (accumulatedContent.trim().length > 0 && !stopRequested) {
            break;
          }
          throw err;
        }
        forceCompact = true;
        pass += 1;
        continue;
      }

      if (quizMode && params.getQuizCards) {
        const cards = params.getQuizCards([accumulatedContent, outcome.content].filter(Boolean).join('\n\n'));
        accumulatedContent = (quizTarget ? cards.slice(0, quizTarget) : cards).join('\n\n');
        if (stopRequested || outcome.result.interrupted && !outcome.loopDetected ||
            cards.length >= (quizTarget ?? 1) || pass >= maxContinuations) break;
        emitStream('processing', cards.length ? 'Creating remaining questions...' : 'Retrying quiz format...', accumulatedContent, '', true);
        pass += 1;
        continue;
      }

      const prevLength = accumulatedContent.length;
      if (isContinuation) {
        accumulatedContent = sanitizeRepeatedOutput(
          mergeContinuationText(accumulatedContent, outcome.content),
        );
      } else {
        accumulatedContent = sanitizeRepeatedOutput(outcome.content);
        accumulatedThinking = outcome.thinking;
      }

      const { result } = outcome;
      const gainedText = accumulatedContent.length > prevLength + 4;
      const hitLimit =
        Boolean(result.context_full) ||
        Boolean(result.truncated) ||
        result.stopped_limit > 0;
      const cleanStop = Boolean(result.stopped_eos) || Boolean(result.stopped_word);
      const structuralCut = hasStructuralTruncation(accumulatedContent);
      const concluded = hasCompletedConclusion(accumulatedContent);
      const abruptStop =
        structuralCut ||
        (!cleanStop && !hitLimit && !concluded && looksCutOff(accumulatedContent));

      if (stopRequested) break;
      if (outcome.loopDetected) {
        if (concluded || retriedLoop || pass >= maxContinuations) break;
        retriedLoop = true;
        accumulatedContent = '';
        forceCompact = false;
        emitStream('processing', 'Retrying answer...', '', accumulatedThinking, true);
        pass += 1;
        continue;
      }
      if (result.interrupted) {
        break;
      }
      if (concluded && !structuralCut && !hitLimit) {
        break;
      }
      if (!hitLimit && !abruptStop) {
        break;
      }
      if (isContinuation && !gainedText) {
        break;
      }

      const usedRatio =
        (result.tokens_evaluated + result.tokens_predicted) / Math.max(1, cfg.nCtx);
      forceCompact = Boolean(result.context_full) || Boolean(result.truncated) || usedRatio >= 0.78;
      pass += 1;
    }
  } finally {
    flushEmit();
    if (emitTimer) {
      clearTimeout(emitTimer);
      emitTimer = null;
    }
    queuedUpdate = null;
    activeCtx = null;
  }

  let finalContent = (quizMode ? accumulatedContent : sanitizeRepeatedOutput(accumulatedContent)).trim();
  if (!finalContent && !stopRequested && !quizMode) {
    try {
      activeCtx = ctx;
      emitStream('generating', 'Finalizing answer...', '', accumulatedThinking);
      const recoveryMessages = buildCompactContinuationMessages(systemPrompt, lastUserTurn, '', false);
      const recoveryRes = await ctx.completion({
        messages: recoveryMessages,
        jinja: true,
        reasoning_format: 'auto',
        n_predict: Math.min(cfg.nPredict, remainingGenerationTokens(recoveryMessages, cfg.nCtx)),
        enable_thinking: false,
        thinking_budget_tokens: 0,
        temperature: cfg.temperature,
        top_p: cfg.topP,
        penalty_last_n: 128,
        penalty_repeat: 1.18,
        penalty_freq: 0.2,
        penalty_present: 0.15,
        chat_template_kwargs: {
          enable_thinking: false,
        },
        stop: STOP_TOKENS,
      });
      const recoveredRaw = stripControlTokens(recoveryRes.content || recoveryRes.text || '');
      const recovered = (
        splitReasoningTags(recoveredRaw).content ||
        recoveredRaw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
      ).trim();
      if (recovered) {
        finalContent = sanitizeRepeatedOutput(recovered).trim();
        emitStream('generating', '', finalContent, accumulatedThinking);
      }
    } catch {
    } finally {
      activeCtx = null;
    }
  }
  if (!stopRequested && !quizMode) {
    const cleanedFinal = trimDanglingFragment(finalContent);
    if (cleanedFinal !== finalContent) {
      finalContent = cleanedFinal;
      emitStream('generating', '', finalContent, accumulatedThinking, true);
    }
  }

  return {
    content: finalContent,
    thinking: accumulatedThinking.trim(),
  };
}

export interface VisionModelBundle {
  modelId: string;
  modelPath: string;
  mmprojPath: string;
}

async function findVisionModelBundle(excludedId?: string): Promise<VisionModelBundle | null> {
  const raw = await AsyncStorage.getItem(VISION_FILES_KEY).catch(() => null);
  let files: Record<string, { filePath?: string; mmprojPath?: string }> = {};
  try {
    files = raw ? JSON.parse(raw) || {} : {};
  } catch {
  }

  const downloader = NativeModules.RivoModelDownloader as {
    isDownloaded?: (filename: string, expectedBytes: number) => Promise<{ exists: boolean; filePath: string }>;
  } | undefined;
  for (const model of VISION_MODELS) {
    if (model.id === excludedId) continue;
    const entry = files[model.id];
    if (downloader?.isDownloaded) {
      const [main, projector] = await Promise.all([
        downloader.isDownloaded(model.defaultFile, 0),
        downloader.isDownloaded(model.defaultMmprojFile, 0),
      ]).catch(() => [null, null]);
      if (main?.exists && main.filePath && projector?.exists && projector.filePath) {
        return {
          modelId: model.id,
          modelPath: normalizeModelPath(main.filePath),
          mmprojPath: normalizeModelPath(projector.filePath),
        };
      }
      continue;
    }
    if (entry?.filePath && entry.mmprojPath) {
      return {
        modelId: model.id,
        modelPath: normalizeModelPath(entry.filePath),
        mmprojPath: normalizeModelPath(entry.mmprojPath),
      };
    }
  }
  return null;
}

export function getVisionModelBundle(): Promise<VisionModelBundle | null> {
  return findVisionModelBundle();
}

async function loadVisionContext(bundle: VisionModelBundle): Promise<LlamaContext> {
  const ctx = await initLlama({
    model: bundle.modelPath,
    n_ctx: 4096,
    n_batch: 256,
    n_threads: 4,
    flash_attn_type: 'auto',
    cache_type_k: 'q8_0',
    cache_type_v: 'q8_0',
  });
  try {
    const ready = await ctx.initMultimodal({ path: bundle.mmprojPath, use_gpu: false });
    if (!ready) throw new Error('The image reader projector could not be loaded.');
    return ctx;
  } catch (error) {
    await ctx.release().catch(() => {});
    throw error;
  }
}

export async function generateVisionReply(params: {
  imageUris: string[];
  prompt: string;
  profile?: LocalUserProfile | null;
  onUpdate: (update: StreamUpdate) => void;
}): Promise<{ content: string; thinking: string }> {
  const { imageUris, prompt, profile, onUpdate } = params;
  const bundle = await getVisionModelBundle();
  if (!bundle) {
    throw new Error('No vision model with mmproj projector is downloaded.');
  }

  stopRequested = false;

  if (cachedCtx) {
    try {
      await cachedCtx.release();
    } catch {
    }
    cachedCtx = null;
    cachedModelId = null;
    cachedNCtx = 0;
  }

  onUpdate({
    phase: 'loading',
    statusText: 'Loading Vision model...',
    content: '',
    thinking: '',
  });

  const ctx = await loadVisionContext(bundle).catch(async (error) => {
    const fallback = await findVisionModelBundle(bundle.modelId);
    if (!fallback || stopRequested) throw error;
    onUpdate({ phase: 'loading', statusText: 'Loading backup image reader...', content: '', thinking: '' });
    return loadVisionContext(fallback);
  });
  activeCtx = ctx;

  try {
    onUpdate({
      phase: 'processing',
      statusText: `Analyzing ${imageUris.length} ${imageUris.length === 1 ? 'image' : 'images'}...`,
      content: '',
      thinking: '',
    });

    const mediaLib = NativeModules.RivoMediaLibrary as
      | { copyUriToCache?: (uri: string) => Promise<string> }
      | undefined;
    const resolvedUris: string[] = [];
    for (const rawUri of imageUris.slice(0, 3)) {
      if (rawUri.startsWith('content://') && mediaLib?.copyUriToCache) {
        const localPath = await mediaLib.copyUriToCache(rawUri);
        resolvedUris.push(localPath.startsWith('file://') ? localPath : `file://${localPath}`);
      } else if (rawUri.startsWith('/')) {
        resolvedUris.push(`file://${rawUri}`);
      } else {
        resolvedUris.push(rawUri);
      }
    }

    const userQuestion =
      prompt.trim() || 'Describe what is shown in this image in clear detail, including any visible text.';
    const total = resolvedUris.length;
    const sections: string[] = [];

    for (let i = 0; i < total; i += 1) {
      if (stopRequested) break;
      const url = resolvedUris[i];
      const prefix = total > 1 ? `### Image ${i + 1}\n` : '';
      const earlier = sections.length > 0 ? `${sections.join('\n\n')}\n\n` : '';
      const itemPrompt = total === 1 ? userQuestion : `For this image only: ${userQuestion}`;

      onUpdate({
        phase: 'generating',
        statusText: total > 1 ? `Reading image ${i + 1} of ${total}...` : 'Reading image...',
        content: `${earlier}${prefix}`,
        thinking: '',
      });

      let rawStream = '';
      let latestChunk = '';
      let lastEmitAt = 0;
      let wordLoopHit = false;

      const collapseRepeats = (rawText: string): string => {
        return rawText.replace(/\b([A-Za-z0-9]+)(?:\s+\1){2,}\b/gi, '$1');
      };

      const handleToken = (data: TokenData) => {
        if (wordLoopHit) return;
        const nextRaw =
          typeof data.content === 'string' && data.content.length > 0
            ? stripControlTokens(data.content)
            : stripControlTokens((rawStream += data.token ?? ''));
        if (/\b([A-Za-z0-9]+)(?:\s+\1){3,}\b/i.test(nextRaw)) {
          wordLoopHit = true;
          latestChunk = collapseRepeats(nextRaw).trimEnd();
          try {
            Promise.resolve(ctx.stopCompletion()).catch(() => {});
          } catch {
          }
        } else {
          latestChunk = collapseRepeats(nextRaw);
        }
        const now = Date.now();
        if (!wordLoopHit && now - lastEmitAt < 34) return;
        lastEmitAt = now;
        onUpdate({
          phase: 'generating',
          statusText: total > 1 ? `Reading ${i + 1}/${total}...` : 'Reading image...',
          content: `${earlier}${prefix}${latestChunk.trimStart()}`,
          thinking: '',
        });
      };

      const result = await ctx.completion(
        {
          messages: [
            {
              role: 'system',
              content:
                'Answer the question using the visible image. Transcribe requested text as written, preserve its order, and say when text is unreadable. Use the requested format and avoid guessing',
            },
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url } },
                { type: 'text', text: itemPrompt },
              ],
            },
          ],
          n_predict: 512,
          temperature: 0.15,
          top_p: 0.9,
          penalty_last_n: 128,
          penalty_repeat: 1.22,
          penalty_freq: 0.35,
          penalty_present: 0.25,
          stop: STOP_TOKENS,
          jinja: true,
        },
        handleToken,
      );

      const finalChunk = stripControlTokens(result.content || result.text || latestChunk || rawStream).trim();
      sections.push(`${prefix}${finalChunk || 'Could not extract a clear description for this image.'}`);
      onUpdate({
        phase: 'generating',
        statusText:
          i + 1 < total
            ? `Read image ${i + 1} of ${total} — moving to next...`
            : 'Finishing...',
        content: sections.join('\n\n'),
        thinking: '',
      });
    }

    const finalContent = sections.join('\n\n').trim();

    return {
      content: finalContent || 'I inspected the image(s), but could not extract a clear description.',
      thinking: '',
    };
  } finally {
    activeCtx = null;
    try {
      await ctx.releaseMultimodal();
    } catch {
    }
    try {
      await ctx.release();
    } catch {
    }
  }
}

export async function generateChatTitle(
  history: ChatHistoryTurn[],
  modelId?: string,
  modelName?: string,
): Promise<string | null> {
  if (history.length < 1) return null;
  if (activeCtx) return null;

  let ctx = cachedCtx;
  if (!ctx && modelId) {
    try {
      const fp = await getModelFilePath(modelId);
      if (fp) {
        const targetNCtx = getModelRuntimeConfig(
          modelId,
          modelName || modelId,
          'Instant',
          '',
        ).nCtx;
        ctx = await initLlama({
          model: fp,
          n_ctx: targetNCtx,
          n_batch: 256,
          n_threads: 4,
          flash_attn_type: 'auto',
          cache_type_k: 'q8_0',
          cache_type_v: 'q8_0',
        });
        cachedCtx = ctx;
        cachedModelId = modelId;
        cachedNCtx = targetNCtx;
      }
    } catch {
      ctx = null;
    }
  }
  if (!ctx) return null;

  const firstUser = history.find((m) => m.role === 'user')?.text ?? '';
  const firstAi = history.find((m) => m.role === 'assistant')?.text ?? '';
  const cleanSnippetText = (s: string) =>
    s
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[*_`~#>•]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const cleanUser = cleanSnippetText(firstUser).slice(0, 240);
  const cleanAi = cleanSnippetText(firstAi).slice(0, 200);
  const snippet = cleanAi
    ? `User asked: ${cleanUser}\nAssistant answer summary: ${cleanAi}`
    : `User prompt: ${cleanUser}`;

  try {
    const res = await ctx.completion({
      messages: [
        {
          role: 'system',
          content:
            'Write a complete, natural 3 to 5 word title for this chat topic in English (examples: "Hydrogen Bonding and Its Types", "H2SO4 Solution pH Calculation", "Water Bottle Image Analysis", "TCP vs UDP Comparison"). Never output partial words or labels like "Type I". Reply with ONLY the title.',
        },
        {
          role: 'user',
          content: snippet,
        },
      ],
      jinja: true,
      n_predict: 48,
      temperature: 0.15,
      top_p: 0.85,
      penalty_last_n: 64,
      penalty_repeat: 1.15,
      chat_template_kwargs: {
        enable_thinking: false,
      },
      stop: ['</s>', '<|im_end|>', '<|eot_id|>', '<end_of_turn>'],
    });
    const rawOut = res.content || res.text || '';
    const parsedOut = splitReasoningTags(rawOut).content.trim();
    const fallbackOut = rawOut.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();
    const rawText = (parsedOut || fallbackOut)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .pop() ?? '';
    const cleaned = rawText
      .replace(/^title\s*:\s*/i, '')
      .replace(/["'`#*.:!?]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 6)
      .join(' ');
    if (
      !cleaned ||
      cleaned.length < 5 ||
      /^(what is this|explain this|describe this|new chat|untitled|type\s+[ivx0-9]+)/i.test(cleaned) ||
      /\b(no|is|a|an|the|of|to|in|on|for|with|and|or)$/i.test(cleaned)
    ) {
      return null;
    }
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
  modelId?: string,
  modelName?: string,
): Promise<string | null> {
  if (history.length < 4) return null;
  stopRequested = false;
  const older = history.slice(0, -2).filter((m) => m.text && m.text.trim().length > 0);
  if (older.length === 0) return null;

  const targetNCtx = modelId
    ? getModelRuntimeConfig(modelId, modelName || modelId, 'Instant', '').nCtx
    : cachedNCtx || 2560;
  const maxTranscriptTokens = Math.max(480, Math.floor(targetNCtx * 0.45));
  let budgetTokens = 0;
  const transcriptLines: string[] = [];
  for (let i = older.length - 1; i >= 0; i -= 1) {
    const turn = older[i];
    const cleanText = turn.text
      .replace(/^>\s*\[!NOTE\]\s*Context (?:auto-)?compacted\s*\n?/i, 'Earlier summary: ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);
    if (!cleanText) continue;
    const line = `${turn.role === 'user' ? 'User' : 'AI'}: ${cleanText}`;
    const lineCost = estimateTokens(line);
    if (transcriptLines.length > 0 && budgetTokens + lineCost > maxTranscriptTokens) {
      break;
    }
    budgetTokens += lineCost;
    transcriptLines.unshift(line);
  }
  const transcript = transcriptLines.join('\n');
  if (!transcript) return null;

  let ctx = !modelId || (cachedModelId === modelId && cachedNCtx >= targetNCtx) ? cachedCtx : null;
  if (!ctx && modelId && !activeCtx) {
    try {
      const fp = await getModelFilePath(modelId);
      if (fp && !stopRequested) {
        if (cachedCtx) {
          try {
            await cachedCtx.release();
          } catch {
          }
          cachedCtx = null;
          cachedModelId = null;
          cachedNCtx = 0;
        }
        ctx = await initLlama({
          model: fp,
          n_ctx: targetNCtx,
          n_batch: 256,
          n_threads: 4,
          flash_attn_type: 'auto',
          cache_type_k: 'q8_0',
          cache_type_v: 'q8_0',
        });
        cachedCtx = ctx;
        cachedModelId = modelId;
        cachedNCtx = targetNCtx;
      }
    } catch {
      ctx = null;
    }
  }

  if (ctx && !activeCtx && !stopRequested) {
    activeCtx = ctx;
    try {
      const res = await ctx.completion({
        messages: [
          {
            role: 'system',
            content:
              'Summarize the key facts, user details, decisions, and topics from this conversation in 2 to 3 concise plain sentences. Preserve exact names, numbers, and conclusions. Output ONLY the summary.',
          },
          {
            role: 'user',
            content: transcript,
          },
        ],
        jinja: true,
        n_predict: 128,
        temperature: 0.25,
        top_p: 0.88,
        penalty_last_n: 128,
        penalty_repeat: 1.2,
        penalty_freq: 0.25,
        chat_template_kwargs: {
          enable_thinking: false,
        },
        stop: ['</s>', '<|im_end|>', '<|eot_id|>', '<end_of_turn>'],
      });
      const summary = sanitizeRepeatedOutput(
        splitReasoningTags(stripControlTokens(res.content || res.text || '')).content,
      )
        .replace(/^>\s*\[!NOTE\]\s*Context (?:auto-)?compacted\s*\n?/i, '')
        .trim();
      if (summary.length > 10) {
        return summary;
      }
    } catch {
    } finally {
      activeCtx = null;
    }
  }

  if (stopRequested) return null;

  const fallbackTopics = older
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.text.replace(/\s+/g, ' ').trim().slice(0, 80))
    .filter(Boolean)
    .join('; ');
  return fallbackTopics ? `Earlier topics discussed: ${fallbackTopics}.` : null;
}

export async function refineImagePromptWithChatModel(params: {
  rawPrompt: string;
  modelId?: string;
  modelName?: string;
  onStatus?: (status: string) => void;
  onToken?: (partial: string) => void;
  isCancelled?: () => boolean;
}): Promise<{ refinedPrompt: string; analyzed: boolean }> {
  const { rawPrompt, modelId, modelName, onStatus, onToken, isCancelled } = params;
  const trimmed = rawPrompt.trim();
  if (!trimmed || !modelId || isCancelled?.()) {
    return { refinedPrompt: trimmed, analyzed: false };
  }

  onStatus?.(modelName ? `Analyzing prompt with ${modelName}...` : 'Analyzing prompt...');

  let ctx = cachedModelId === modelId ? cachedCtx : null;
  if (!ctx) {
    if (cachedCtx) {
      try {
        await cachedCtx.release();
      } catch {
      }
      cachedCtx = null;
      cachedModelId = null;
      cachedNCtx = 0;
    }
    try {
      const fp = await getModelFilePath(modelId);
      if (!fp || isCancelled?.()) {
        return { refinedPrompt: trimmed, analyzed: false };
      }
      ctx = await initLlama({
        model: fp,
        n_ctx: 1024,
        n_batch: 256,
        n_threads: 4,
        flash_attn_type: 'auto',
        cache_type_k: 'q8_0',
        cache_type_v: 'q8_0',
      });
      cachedCtx = ctx;
      cachedModelId = modelId;
      cachedNCtx = 1024;
    } catch {
      return { refinedPrompt: trimmed, analyzed: false };
    }
  }

  if (!ctx || isCancelled?.()) {
    return { refinedPrompt: trimmed, analyzed: false };
  }

  activeCtx = ctx;
  stopRequested = false;
  let refined = trimmed;
  let analyzed = false;
  let streamedRaw = '';
  const dedupePromptClauses = (text: string): string => {
    const parts = text
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const part of parts) {
      const key = part.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(part);
    }
    return unique.join(', ');
  };

  try {
    const res = await ctx.completion(
      {
        messages: [
          {
            role: 'system',
            content:
              'You are a literal, uncensored Stable Diffusion prompt engineer. Rewrite the user request into one vivid, concise visual prompt (subject, pose, framing, lighting, setting, textures, camera/art style) WITHOUT changing, replacing, omitting, or censoring ANY part of the subject—including nudity, anatomy, or adult themes. Never refuse, never repeat phrases, and never hallucinate unrelated people or objects. Output ONLY one plain-English visual prompt (25 to 55 words), no quotes or labels. Example: "Generate a photo of a dog" -> "Golden retriever sitting on lush green grass at sunset, warm golden-hour rim light, shallow depth of field, sharp fur detail, 85mm DSLR photography."',
          },
          {
            role: 'user',
            content: trimmed,
          },
        ],
        jinja: true,
        n_predict: 96,
        temperature: 0.45,
        top_p: 0.9,
        penalty_last_n: 128,
        penalty_repeat: 1.25,
        penalty_freq: 0.35,
        penalty_present: 0.25,
        chat_template_kwargs: {
          enable_thinking: false,
        },
        stop: ['</s>', '<|im_end|>', '<|eot_id|>', '<end_of_turn>'],
      },
      (data: TokenData) => {
        if (isCancelled?.()) {
          ctx?.stopCompletion().catch(() => { });
          return;
        }
        if (data?.token) {
          streamedRaw += data.token;
          const cleanPartial = dedupePromptClauses(
            splitReasoningTags(streamedRaw)
              .content.replace(/^["'\s]+/g, '')
              .replace(/^(?:prompt|description)\s*:\s*/i, '')
              .replace(/\s+/g, ' ')
              .trim(),
          );
          if (cleanPartial) {
            onToken?.(cleanPartial);
          }
          const clauses = streamedRaw.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean);
          if (clauses.length >= 6) {
            const last = clauses[clauses.length - 1];
            const prevCount = clauses.slice(0, -1).filter((c) => c === last).length;
            if (prevCount >= 1) {
              ctx?.stopCompletion().catch(() => { });
            }
          }
        }
      },
    );

    const rawOutput = res.content || res.text || streamedRaw;
    const parsed = dedupePromptClauses(
      splitReasoningTags(rawOutput)
        .content.replace(/^["'\s]+|["'\s]+$/g, '')
        .replace(/^(?:prompt|description)\s*:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim(),
    );

    const isRefusal =
      /\b(?:i cannot|i can't|i'm sorry|i am sorry|as an ai|cannot fulfill|unable to generate|against my|inappropriate|explicit content|nsfw)\b/i.test(
        parsed,
      );

    if (parsed.length >= 8 && !isRefusal) {
      refined = parsed;
      analyzed = true;
    }
  } catch {
    refined = trimmed;
    analyzed = false;
  }

  await releaseLocalModel();
  return { refinedPrompt: refined, analyzed };
}

export async function generateNotificationIdeas(params: {
  userName?: string;
  interests?: string[];
  recentTopics?: string[];
  timeOfDay: string;
  avoidList?: string[];
  count?: number;
}): Promise<Array<{ body: string; prompt: string }>> {
  if (activeCtx || !cachedCtx) return [];

  const interestsText =
    params.interests && params.interests.length > 0
      ? params.interests.slice(0, 5).join(', ')
      : 'Coding, AI & Tech, Science, Design';
  const recentText =
    params.recentTopics && params.recentTopics.length > 0
      ? params.recentTopics.slice(0, 4).join(', ')
      : 'none yet';
  const avoidText =
    params.avoidList && params.avoidList.length > 0
      ? params.avoidList.slice(0, 6).join(' | ')
      : 'none';
  const desiredCount = Math.min(Math.max(params.count ?? 4, 1), 6);

  try {
    const res = await cachedCtx.completion({
      messages: [
        {
          role: 'system',
          content:
            'You write crisp, engaging mobile push notifications for Rivo AI (an offline AI assistant with chat, HD image generation, quizzes, and voice). Each notification must be unique, friendly, natural, under 95 characters, and suggest a specific prompt. Output only lines in the format: NOTIFICATION || PROMPT',
        },
        {
          role: 'user',
          content:
            `User: ${params.userName || 'Friend'}\n` +
            `Time of day: ${params.timeOfDay}\n` +
            `Interests: ${interestsText}\n` +
            `Recent chats: ${recentText}\n` +
            `Do NOT repeat or closely copy: ${avoidText}\n` +
            `Write ${desiredCount} completely fresh, varied lines in format: NOTIFICATION || PROMPT`,
        },
      ],
      n_predict: 220,
      temperature: 0.92,
      top_p: 0.92,
      penalty_repeat: 1.18,
    });

    const raw = splitReasoningTags(res.content || res.text || '').content;
    const lines = raw
      .split('\n')
      .map((l) => l.replace(/^\s*[-*\d.)]+\s*/, '').trim())
      .filter((l) => l.includes('||'));

    const parsed: Array<{ body: string; prompt: string }> = [];
    for (const line of lines) {
      const [bodyPart, promptPart] = line.split('||');
      const body = (bodyPart || '').replace(/^["']|["']$/g, '').trim();
      const prompt = (promptPart || '').replace(/^["']|["']$/g, '').trim();
      if (body.length >= 12 && body.length <= 130 && prompt.length >= 8) {
        parsed.push({ body, prompt });
      }
    }
    return parsed;
  } catch {
    return [];
  }
}
