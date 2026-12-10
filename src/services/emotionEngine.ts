export type Emotion =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'sad'
  | 'empathetic'
  | 'curious'
  | 'serious'
  | 'concerned'
  | 'friendly'
  | 'calm';

export interface SpeechMetadata {
  emotion: Emotion;
  intensity: number;
  speaking_style: string;
}

export interface ParsedAssistantPayload {
  visibleText: string;
  metadata: SpeechMetadata | null;
}

export interface ResolvedSpeech {
  metadata: SpeechMetadata;
  source: 'model' | 'ai' | 'heuristic' | 'disabled';
}

interface EmotionAnalysisInput {
  text: string;
  userMessage?: string;
  previousAssistantText?: string;
  authToken?: string;
}

export const EMOTIONS: Emotion[] = [
  'neutral',
  'happy',
  'excited',
  'sad',
  'empathetic',
  'curious',
  'serious',
  'concerned',
  'friendly',
  'calm',
];

const EMOTION_STYLE: Record<Emotion, string> = {
  neutral: 'natural, even, conversational delivery with no forced emotion',
  happy: 'warm, smiling, lightly upbeat delivery',
  excited: 'energetic, lively delivery with genuine enthusiasm, but never shouting',
  sad: 'gentle, softer, slower delivery with quiet empathy',
  empathetic: 'warm, caring, reassuring, unhurried delivery',
  curious: 'inquisitive, lively delivery with natural questioning intonation',
  serious: 'clear, composed, grounded, and firm delivery',
  concerned: 'careful, sober, reassuring delivery',
  friendly: 'warm, relaxed, conversational delivery',
  calm: 'steady, soft, calm, unhurried delivery',
};

const EMOTION_RATE: Record<Emotion, number> = {
  neutral: 1,
  happy: 1.03,
  excited: 1.06,
  sad: 0.93,
  empathetic: 0.95,
  curious: 1.03,
  serious: 0.98,
  concerned: 0.97,
  friendly: 1.01,
  calm: 0.96,
};

const EMOTION_PITCH: Record<Emotion, number> = {
  neutral: 0,
  happy: 0.05,
  excited: 0.08,
  sad: -0.06,
  empathetic: -0.02,
  curious: 0.04,
  serious: -0.04,
  concerned: -0.03,
  friendly: 0.02,
  calm: -0.03,
};

const EMOTION_WORD_SET = [
  'neutral',
  'happy',
  'happily',
  'excited',
  'excitedly',
  'sad',
  'sadly',
  'empathetic',
  'sympathetic',
  'sympathetically',
  'curious',
  'curiously',
  'serious',
  'seriously',
  'concerned',
  'friendly',
  'calm',
  'calmly',
  'joyful',
  'cheerful',
  'cheerfully',
  'energetic',
  'energetically',
  'gentle',
  'gently',
  'soft',
  'softly',
  'warm',
  'warmly',
  'quiet',
  'quietly',
  'loud',
  'loudly',
  'normal',
  'normally',
  'matter-of-fact',
  'enthusiastic',
  'enthusiastically',
  'playful',
  'playfully',
  'confident',
  'confidently',
  'reassuring',
  'apologetic',
  'hopeful',
  'grateful',
  'proud',
  'amused',
  'surprised',
  'thoughtful',
  'sincere',
  'sincerely',
];

const STAGE_DIRECTION_WORDS = [
  'laughs',
  'laughing',
  'laugh',
  'sighs',
  'sighing',
  'sigh',
  'chuckles',
  'chuckling',
  'chuckle',
  'smiles',
  'smiling',
  'smile',
  'whispers',
  'whispering',
  'whisper',
  'pauses',
  'pausing',
  'pause',
  'exhales',
  'exhaling',
  'exhale',
  'shrugs',
  'shrugging',
  'shrug',
  'nodding',
  'nods',
  'nod',
];

const EMO = EMOTION_WORD_SET.join('|');
const STAGE = STAGE_DIRECTION_WORDS.join('|');

const BRACKETED_EMOTION_RE = new RegExp(
  `[\\[(\{<]\\s*(?:(?:in a|with a|speaking)\\s+)?(?:${EMO}|${STAGE})(?:\\s+[^\\]\\)\\}>]{0,48})?\\s*[\\]\\)\\}>]`,
  'gi'
);
const BRACKETED_STAGE_RE = new RegExp(
  `[\\[(\{<]\\s*(?:${STAGE})(?:\\s+[^\\]\\)\\}>]{0,48})?\\s*[\\]\\)\\}>]`,
  'gi'
);
const STAR_EMOTION_RE = new RegExp(`\\*\\s*(?:${EMO})(?:\\s+[^*]{0,40})?\\s*\\*`, 'gi');
const STAR_STAGE_RE = new RegExp(`\\*\\s*(?:${STAGE})(?:\\s+[^*]{0,40})?\\s*\\*`, 'gi');
const LEADING_LABEL_RE =
  /^\s*(?:emotion|tone|style|delivery|mood|speech(?:\s+style)?|speaking\s+style|voice)\s*:\s*[^\n.]{1,60}[.\-–—:]?\s*/i;
const SPEECH_METADATA_RE = /<<<\s*(?:SPEECH[_\s-]?METADATA|METADATA)\s*([\s\S]*?)\s*(?:SPEECH[_\s-]?METADATA|METADATA)\s*>>>/gi;
const ACTION_BLOCK_RE = /<<<\s*ACTION\s*[\s\S]*?(?:ACTION\s*>>>|$)/gi;
const GENERIC_BLOCK_RE = /<<<[\s\S]*?>>>/g;
const FENCED_CODE_RE = /```(?:json|javascript|js|ts|tsx|html|css|sql|python)?\s*([\s\S]*?)```/gi;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isEmotion(value: unknown): value is Emotion {
  return typeof value === 'string' && (EMOTIONS as string[]).includes(value);
}

export function normalizeSpeechMetadata(raw: unknown): SpeechMetadata | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const emotion = isEmotion(source.emotion) ? source.emotion : 'neutral';
  const parsedIntensity =
    typeof source.intensity === 'number' ? source.intensity : Number(source.intensity);
  const intensity = Number.isFinite(parsedIntensity) ? clamp(parsedIntensity, 0, 1) : 0.4;
  const rawStyle =
    typeof source.speaking_style === 'string'
      ? source.speaking_style
      : typeof source.speakingStyle === 'string'
        ? source.speakingStyle
        : EMOTION_STYLE[emotion];
  const speaking_style = rawStyle.replace(/[\r\n]+/g, ' ').slice(0, 160).trim() || EMOTION_STYLE[emotion];

  return { emotion, intensity, speaking_style };
}

function tryParseJsonObject(value: string): Record<string, unknown> | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Extracts the user-visible text from structured model output, and keeps any
 * internal speech metadata completely separate from it.
 */
export function parseAssistantPayload(raw: string): ParsedAssistantPayload {
  let working = (raw || '').replace(/\r\n/g, '\n').trim();
  let metadata: SpeechMetadata | null = null;

  // 1. Explicit metadata blocks (never shown, never spoken).
  working = working.replace(SPEECH_METADATA_RE, (_match, jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText.trim());
      metadata = normalizeSpeechMetadata(parsed?.speech_metadata ?? parsed);
    } catch {
      // Ignore malformed metadata blocks; they are still removed from visible text.
    }
    return '';
  });

  // 2. A fenced JSON object with response_text / speech_metadata.
  working = working.replace(FENCED_CODE_RE, (match, code: string) => {
    const parsed = tryParseJsonObject(code);
    if (parsed && (typeof parsed.response_text === 'string' || typeof parsed.response === 'string')) {
      metadata = normalizeSpeechMetadata(parsed.speech_metadata) ?? metadata;
      const text = parsed.response_text ?? parsed.response;
      return typeof text === 'string' ? text : '';
    }
    // Non-structured code fences are treated as internal/tool output, matching
    // the existing assistant behaviour of not dumping raw code into the chat.
    return '';
  });

  // 3. A whole-message JSON envelope.
  const wholeJson = tryParseJsonObject(working);
  if (wholeJson) {
    const text = wholeJson.response_text ?? wholeJson.response ?? wholeJson.message;
    if (typeof text === 'string') {
      metadata = normalizeSpeechMetadata(wholeJson.speech_metadata) ?? metadata;
      working = text;
    }
  }

  // 4. A trailing inline metadata object.
  const trailingMetadataMatch = working.match(/\{\s*"speech_metadata"\s*:[\s\S]*\}\s*$/i);
  if (trailingMetadataMatch) {
    const parsed = tryParseJsonObject(trailingMetadataMatch[0]);
    metadata = normalizeSpeechMetadata(parsed?.speech_metadata) ?? metadata;
    working = working.slice(0, trailingMetadataMatch.index).trim();
  }

  // 5. Strip action and remaining control blocks.
  working = working.replace(ACTION_BLOCK_RE, '');
  working = working.replace(GENERIC_BLOCK_RE, '');

  // 6. Strip bracketed emotions, stage directions and leading tone labels.
  working = working.replace(BRACKETED_EMOTION_RE, '');
  working = working.replace(BRACKETED_STAGE_RE, '');
  working = working.replace(STAR_EMOTION_RE, '');
  working = working.replace(STAR_STAGE_RE, '');
  working = working.replace(LEADING_LABEL_RE, '');

  // 7. Remove markdown noise while keeping sentences readable.
  working = working
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*(?:ai|assistant|jarvis|bot)\s*:\s*/i, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // 8. Final safety net: never allow metadata keys or emotion tags to leak.
  if (/speech_metadata|speaking_style|response_text/i.test(working)) {
    working = working
      .replace(/\{[\s\S]*?"(?:speech_metadata|speaking_style)"[\s\S]*?\}/gi, '')
      .replace(/(?:speech_metadata|speaking_style|response_text)\s*:\s*[^,\n}]+/gi, '')
      .replace(BRACKETED_EMOTION_RE, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return { visibleText: working, metadata };
}

/** Backwards-compatible helper used by the existing chatbot actions. */
export function cleanAssistantText(raw: string): string {
  return parseAssistantPayload(raw).visibleText;
}

export function sanitizeForSpeech(raw: string): string {
  return parseAssistantPayload(raw)
    .visibleText.replace(/https?:\/\/\S+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function countMatches(text: string, pattern: RegExp): number {
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

function hasQuestionShape(text: string): boolean {
  if (/\?\s*$/.test(text)) return true;
  return /^(?:would|do|does|can|could|shall|should|may|what|how|why|when|where|who|which|is|are|will)\b/i.test(
    text.trim()
  );
}

function hasNegatedPositive(text: string): boolean {
  return /\b(?:not|never|hardly|no longer)\s+(?:happy|great|good|excited|glad)\b/i.test(text);
}

/**
 * Context-aware, meaning-first heuristic analyzer. It intentionally defaults to
 * neutral and only raises an emotion when several semantic signals agree.
 */
export function analyzeEmotionLocally(input: EmotionAnalysisInput): SpeechMetadata {
  const text = (input.text || '').trim();
  if (!text) {
    return { emotion: 'neutral', intensity: 0.3, speaking_style: EMOTION_STYLE.neutral };
  }

  const combined = `${input.userMessage || ''}\n${text}`.toLowerCase();
  const question = hasQuestionShape(text);
  const exclamation = /!/.test(text);
  const intensifier = /\b(?:really|so|absolutely|incredibly|truly|extremely|finally|deeply)\b/i.test(text);

  const scores: Record<Emotion, number> = {
    neutral: 0.45,
    happy: 0,
    excited: 0,
    sad: 0,
    empathetic: 0,
    curious: 0,
    serious: 0,
    concerned: 0,
    friendly: 0,
    calm: 0,
  };

  const positive = countMatches(
    text,
    /\b(?:congrat\w*|well done|great|wonderful|amazing|fantastic|proud|glad|delighted|love (?:this|that)|good news|success(?:ful)?|achievement|completed|finished|finally|excited|thrilled|celebrate|awesome|excellent|perfect|works? now|it worked)\b/gi
  );
  const sad = countMatches(
    combined,
    /\b(?:sorry|sad|unfortunately|loss|lost|passed away|miss(?:ed)?|struggl\w*|hurt|pain|tough|upset|grief|lonely|hard time|bad news|failed|failure)\b/gi
  );
  const empathy = countMatches(
    text,
    /\b(?:i understand|i'?m here|here for you|that must|i can imagine|sounds (?:really )?(?:hard|tough)|take your time|sending|you'?re not alone|i'?m sorry to hear|hope you'?re okay|wish you)\b/gi
  );
  const serious = countMatches(
    text,
    /\b(?:important|critical|security|must|required|policy|deadline|error|failed|failure|ensure|confirm|note that|warning|risk|sensitive|compliance|verify|careful)\b/gi
  );
  const concern = countMatches(
    combined,
    /\b(?:concern\w*|worried|careful|risk|warning|issue|problem|urgent|attention|be aware|caution)\b/gi
  );
  const friendly = countMatches(
    text,
    /\b(?:hey|hi|hello|good morning|good evening|nice to|happy to help|of course|sure thing|glad to|welcome|thanks|thank you)\b/gi
  );
  const calm = countMatches(
    text,
    /\b(?:take a breath|no rush|whenever you'?re ready|it'?s okay|everything is|calm|steady|slowly|one step at a time)\b/gi
  );
  const taskCompletion = /\b(?:done|created|updated|saved|deleted|added|removed|opened|refreshed|synced)\b/i.test(
    text
  );

  if (positive > 0 && !hasNegatedPositive(text)) {
    const base = 1.1 + Math.min(positive, 3) * 0.55;
    if (exclamation || intensifier) {
      scores.excited += base + 0.6;
      scores.happy += base * 0.55;
    } else {
      scores.happy += base;
      scores.excited += base * 0.28;
    }
  }

  if (sad > 0) {
    scores.sad += 1.2 + Math.min(sad, 3) * 0.45;
    if (empathy > 0) scores.empathetic += 0.9;
  }

  if (empathy > 0) {
    scores.empathetic += 1.5 + Math.min(empathy, 2) * 0.35;
    scores.sad += 0.25;
  }

  if (question) {
    scores.curious += 1.05;
    scores.friendly += 0.2;
  }

  if (serious > 0) {
    scores.serious += 1.05 + Math.min(serious, 3) * 0.35;
    if (concern > 0) scores.concerned += 0.7;
  }

  if (concern > 0) {
    scores.concerned += 1.15 + Math.min(concern, 2) * 0.3;
    scores.serious += 0.35;
  }

  if (friendly > 0) {
    scores.friendly += 0.9;
    scores.happy += 0.25;
  }

  if (calm > 0) {
    scores.calm += 1.0;
  }

  if (taskCompletion) {
    // Operational confirmations should stay composed, not celebratory.
    scores.neutral += 1.15;
    scores.happy *= 0.45;
    scores.excited *= 0.35;
    scores.friendly += 0.2;
  }

  if (input.userMessage && sad > 0) {
    scores.empathetic += 0.4;
  }

  if (input.previousAssistantText) {
    const previous = input.previousAssistantText.toLowerCase();
    if (/\b(?:sorry|sad|loss|difficult|tough|grief)\b/.test(previous) && text.length < 180) {
      scores.empathetic += 0.35;
      scores.sad += 0.25;
    }
    if (/\b(?:excited|congratulations|amazing|success)\b/.test(previous) && positive > 0) {
      scores.happy += 0.2;
    }
  }

  const ranked = (Object.keys(scores) as Emotion[]).sort((a, b) => scores[b] - scores[a]);
  let emotion = ranked[0];

  // Neutral remains the safe default unless another emotion has a meaningful lead.
  if (emotion !== 'neutral' && scores[emotion] < 0.95) {
    emotion = 'neutral';
  }

  // Avoid joy being forced into ordinary operational replies.
  if ((emotion === 'happy' || emotion === 'excited') && scores.neutral > scores[emotion]) {
    emotion = 'neutral';
  }

  const punctuationBoost = exclamation ? 0.08 : 0;
  const lengthBoost = text.length > 220 ? 0.04 : 0;
  const rawIntensity =
    emotion === 'neutral'
      ? 0.3
      : clamp(0.3 + scores[emotion] * 0.09 + punctuationBoost + lengthBoost, 0.28, 0.86);

  return {
    emotion,
    intensity: Number(rawIntensity.toFixed(2)),
    speaking_style: EMOTION_STYLE[emotion],
  };
}

export function buildEmotionAnalysisPayload(input: {
  text: string;
  userMessage?: string;
  previousAssistantText?: string;
}): Record<string, unknown> {
  return {
    response_text: input.text.slice(0, 3500),
    user_message: (input.userMessage || '').slice(0, 1200),
    previous_assistant_text: (input.previousAssistantText || '').slice(0, 800),
    supported_emotions: EMOTIONS,
  };
}

/**
 * Optional, higher-quality contextual emotion pass. Runs only when the backend
 * is reachable; otherwise the local analyzer remains the deterministic fallback.
 */
export async function analyzeEmotionWithAI(input: EmotionAnalysisInput): Promise<SpeechMetadata | null> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6500);
    const res = await fetch('/api/admin/ai/emotion', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(input.authToken ? { Authorization: `Bearer ${input.authToken}` } : {}),
      },
      body: JSON.stringify(buildEmotionAnalysisPayload(input)),
      signal: controller.signal,
    });
    window.clearTimeout(timeout);

    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return normalizeSpeechMetadata(data?.speech_metadata ?? data);
  } catch {
    return null;
  }
}

export async function resolveSpeechMetadata(
  input: EmotionAnalysisInput,
  options: {
    enabled: boolean;
    useAI: boolean;
    maxIntensity: number;
    modelMetadata?: SpeechMetadata | null;
  }
): Promise<ResolvedSpeech> {
  if (!options.enabled) {
    return {
      metadata: { emotion: 'neutral', intensity: 0.35, speaking_style: EMOTION_STYLE.neutral },
      source: 'disabled',
    };
  }

  if (options.modelMetadata) {
    return {
      metadata: {
        ...options.modelMetadata,
        intensity: clamp(
          Math.min(options.modelMetadata.intensity, options.maxIntensity),
          0.2,
          0.95
        ),
      },
      source: 'model',
    };
  }

  if (options.useAI) {
    const aiMetadata = await analyzeEmotionWithAI(input);
    if (aiMetadata) {
      return {
        metadata: {
          ...aiMetadata,
          intensity: clamp(Math.min(aiMetadata.intensity, options.maxIntensity), 0.2, 0.95),
        },
        source: 'ai',
      };
    }
  }

  const local = analyzeEmotionLocally(input);
  return {
    metadata: {
      ...local,
      intensity: clamp(Math.min(local.intensity, options.maxIntensity), 0.2, 0.95),
    },
    source: 'heuristic',
  };
}

export function getEmotionStyle(metadata: SpeechMetadata): string {
  return metadata.speaking_style || EMOTION_STYLE[metadata.emotion];
}

export function getEmotionRateMultiplier(metadata: SpeechMetadata): number {
  const depth = clamp((metadata.intensity - 0.3) / 0.7, 0, 1);
  return 1 + (EMOTION_RATE[metadata.emotion] - 1) * (0.35 + depth * 0.65);
}

export function getEmotionPitchOffset(metadata: SpeechMetadata): number {
  const depth = clamp((metadata.intensity - 0.3) / 0.7, 0, 1);
  return EMOTION_PITCH[metadata.emotion] * (0.35 + depth * 0.65);
}

export function buildGeminiStyleInstruction(
  metadata: SpeechMetadata,
  language: 'AUTO' | 'en-US' | 'hi-IN'
): string {
  const languageHint =
    language === 'hi-IN' ? ' Speak in natural Hindi.' : language === 'en-US' ? ' Speak in natural English.' : '';
  return `Read the text aloud in a ${metadata.emotion} tone with ${getEmotionStyle(metadata)}. Intensity ${metadata.intensity.toFixed(
    2
  )} out of 1.${languageHint} Do not read these instructions, add labels, describe the emotion, or add sounds.`;
}

export function emotionLabel(metadata: SpeechMetadata | null): string {
  if (!metadata) return 'Neutral';
  return metadata.emotion.charAt(0).toUpperCase() + metadata.emotion.slice(1);
}
