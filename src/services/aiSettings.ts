import { ProviderId } from './adminAiService';

export type ResponseLength = 'concise' | 'balanced' | 'detailed';
export type ChatTheme = 'auto' | 'dark' | 'light';
export type VoiceEngine = 'auto' | 'gemini' | 'inworld' | 'sarvam' | 'cartesia' | 'elevenlabs' | 'browser';

export interface AiSettings {
  /** AI models & providers */
  preferredProvider: ProviderId | 'auto';
  model: string;
  infraProvider: string;

  /** Voice & language */
  voiceEngine: VoiceEngine;
  selectedVoice: string;
  language: 'AUTO' | 'en-US' | 'hi-IN';

  /** Speech configuration */
  speechRate: number;
  pitch: number;
  volume: number;
  autoSpeak: boolean;
  autoListen: boolean;

  /** Automatic emotion detection */
  autoEmotion: boolean;
  aiEmotion: boolean;
  emotionIntensity: number;

  /** Conversation behaviour */
  responseLength: ResponseLength;
  quickPrompts: boolean;
  autoScroll: boolean;
  autoResearch: boolean;
  memoryEnabled: boolean;
  activeSkill: string;
  allowPaidFallback: boolean;

  /** Chat history & memory */
  autoSaveSessions: boolean;
  retentionDays: number;

  /** Interface & animations */
  chatTheme: ChatTheme;
  reducedMotion: boolean;
  visualizerIntensity: number;
  showTimestamps: boolean;
  compactMessages: boolean;

  /** Advanced */
  showDiagnostics: boolean;
  debugMode: boolean;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  preferredProvider: 'auto',
  model: 'google/gemini-3.8-flash',
  infraProvider: 'auto',

  voiceEngine: 'inworld',
  selectedVoice: 'zany-star-3029__sagar_singh',
  language: 'AUTO',

  speechRate: 1,
  pitch: 1,
  volume: 1,
  autoSpeak: true,
  autoListen: true,

  autoEmotion: true,
  aiEmotion: false,
  emotionIntensity: 0.8,

  responseLength: 'balanced',
  quickPrompts: true,
  autoScroll: true,
  autoResearch: true,
  memoryEnabled: true,
  activeSkill: 'general-assistant',
  allowPaidFallback: false,

  autoSaveSessions: true,
  retentionDays: 90,

  chatTheme: 'auto',
  reducedMotion: false,
  visualizerIntensity: 1,
  showTimestamps: true,
  compactMessages: false,

  showDiagnostics: false,
  debugMode: false,
};

export const SETTINGS_STORAGE_KEY = 'admin_jarvis_ai_settings_v3';

export const SKILL_OPTIONS = [
  { slug: 'general-assistant', name: 'General Assistant' },
  { slug: 'portfolio-manager', name: 'Portfolio Manager' },
  { slug: 'resume-analyzer', name: 'Resume Analyzer' },
  { slug: 'project-manager', name: 'Project Manager' },
  { slug: 'skills-manager', name: 'Skills Manager' },
  { slug: 'web-research', name: 'Web Research Agent' },
  { slug: 'coding-assistant', name: 'Coding Assistant' },
  { slug: 'career-advisor', name: 'Career Advisor' },
  { slug: 'document-analyzer', name: 'Document Analyzer' },
  { slug: 'memory-manager', name: 'Memory Manager' },
  { slug: 'voice-assistant', name: 'Voice Assistant' },
  { slug: 'recommendation-engine', name: 'Recommendation Engine' },
] as const;

const RESPONSE_LENGTHS: ResponseLength[] = ['concise', 'balanced', 'detailed'];
const CHAT_THEMES: ChatTheme[] = ['auto', 'dark', 'light'];
const VOICE_ENGINES: VoiceEngine[] = ['auto', 'gemini', 'inworld', 'sarvam', 'browser'];
const LANGUAGES: AiSettings['language'][] = ['AUTO', 'en-US', 'hi-IN'];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function numeric(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? clamp(parsed, min, max) : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return typeof value === 'string' && (allowed as string[]).includes(value) ? (value as T) : fallback;
}

export function normalizeSettings(raw: unknown): AiSettings {
  const source = raw && typeof raw === 'object' ? (raw as Partial<AiSettings>) : {};
  const merged: AiSettings = { ...DEFAULT_AI_SETTINGS, ...source };

  return {
    ...merged,
    preferredProvider: oneOf(
      merged.preferredProvider,
      ['auto', 'openrouter-1', 'openrouter-2', 'groq', 'gemini', 'cohere'],
      DEFAULT_AI_SETTINGS.preferredProvider
    ),
    model: typeof merged.model === 'string' && merged.model.trim() ? merged.model : DEFAULT_AI_SETTINGS.model,
    infraProvider:
      typeof merged.infraProvider === 'string' && merged.infraProvider.trim()
        ? merged.infraProvider
        : DEFAULT_AI_SETTINGS.infraProvider,
    voiceEngine: oneOf(merged.voiceEngine, VOICE_ENGINES, DEFAULT_AI_SETTINGS.voiceEngine),
    selectedVoice:
      typeof merged.selectedVoice === 'string' && merged.selectedVoice.trim()
        ? merged.selectedVoice
        : DEFAULT_AI_SETTINGS.selectedVoice,
    language: oneOf(merged.language, LANGUAGES, DEFAULT_AI_SETTINGS.language),
    speechRate: numeric(merged.speechRate, DEFAULT_AI_SETTINGS.speechRate, 0.7, 1.4),
    pitch: numeric(merged.pitch, DEFAULT_AI_SETTINGS.pitch, 0.7, 1.3),
    volume: numeric(merged.volume, DEFAULT_AI_SETTINGS.volume, 0, 1),
    autoSpeak: Boolean(merged.autoSpeak),
    autoListen: Boolean(merged.autoListen),
    autoEmotion: Boolean(merged.autoEmotion),
    aiEmotion: Boolean(merged.aiEmotion),
    emotionIntensity: numeric(merged.emotionIntensity, DEFAULT_AI_SETTINGS.emotionIntensity, 0.2, 1),
    responseLength: oneOf(merged.responseLength, RESPONSE_LENGTHS, DEFAULT_AI_SETTINGS.responseLength),
    quickPrompts: Boolean(merged.quickPrompts),
    autoScroll: Boolean(merged.autoScroll),
    autoResearch: merged.autoResearch !== undefined ? Boolean(merged.autoResearch) : DEFAULT_AI_SETTINGS.autoResearch,
    memoryEnabled: merged.memoryEnabled !== undefined ? Boolean(merged.memoryEnabled) : DEFAULT_AI_SETTINGS.memoryEnabled,
    activeSkill:
      typeof merged.activeSkill === 'string' && merged.activeSkill.trim()
        ? merged.activeSkill
        : DEFAULT_AI_SETTINGS.activeSkill,
    allowPaidFallback: Boolean(merged.allowPaidFallback),
    autoSaveSessions: Boolean(merged.autoSaveSessions),
    retentionDays: Math.round(numeric(merged.retentionDays, DEFAULT_AI_SETTINGS.retentionDays, 0, 3650)),
    chatTheme: oneOf(merged.chatTheme, CHAT_THEMES, DEFAULT_AI_SETTINGS.chatTheme),
    reducedMotion: Boolean(merged.reducedMotion),
    visualizerIntensity: numeric(merged.visualizerIntensity, DEFAULT_AI_SETTINGS.visualizerIntensity, 0.35, 1.5),
    showTimestamps: Boolean(merged.showTimestamps),
    compactMessages: Boolean(merged.compactMessages),
    showDiagnostics: Boolean(merged.showDiagnostics),
    debugMode: Boolean(merged.debugMode),
  };
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) return normalizeSettings(JSON.parse(raw));
  } catch {
    // Corrupt or unavailable storage: fall back to defaults.
  }
  return { ...DEFAULT_AI_SETTINGS };
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // Storage can be disabled by the browser; settings remain in memory.
  }
}

export function resetAiSettings(): AiSettings {
  try {
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
  } catch {
    // ignore
  }
  return { ...DEFAULT_AI_SETTINGS };
}

export function resolveChatTheme(theme: ChatTheme, adminIsDark: boolean): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return adminIsDark;
}

export interface GeminiVoice {
  id: string;
  name: string;
  description: string;
}

/** Curated Gemini TTS prebuilt voices. The server validates the same allow-list. */
export const GEMINI_VOICES: GeminiVoice[] = [
  { id: 'gemini:Kore', name: 'Kore', description: 'Warm, clear, natural female' },
  { id: 'gemini:Puck', name: 'Puck', description: 'Upbeat, friendly male' },
  { id: 'gemini:Charon', name: 'Charon', description: 'Deep, composed male' },
  { id: 'gemini:Fenrir', name: 'Fenrir', description: 'Confident, energetic male' },
  { id: 'gemini:Aoede', name: 'Aoede', description: 'Bright, expressive female' },
  { id: 'gemini:Leda', name: 'Leda', description: 'Youthful, gentle female' },
  { id: 'gemini:Orus', name: 'Orus', description: 'Firm, professional male' },
  { id: 'gemini:Zephyr', name: 'Zephyr', description: 'Bright, airy female' },
  { id: 'gemini:Callirrhoe', name: 'Callirrhoe', description: 'Easy-going female' },
  { id: 'gemini:Enceladus', name: 'Enceladus', description: 'Soft, breathy male' },
  { id: 'gemini:Iapetus', name: 'Iapetus', description: 'Clear, measured male' },
  { id: 'gemini:Umbriel', name: 'Umbriel', description: 'Relaxed male' },
  { id: 'gemini:Algieba', name: 'Algieba', description: 'Smooth, warm male' },
  { id: 'gemini:Despina', name: 'Despina', description: 'Smooth, calm female' },
  { id: 'gemini:Erinome', name: 'Erinome', description: 'Clear, articulate female' },
  { id: 'gemini:Laomedeia', name: 'Laomedeia', description: 'Upbeat, lively female' },
  { id: 'gemini:Achernar', name: 'Achernar', description: 'Soft, gentle female' },
  { id: 'gemini:Schedar', name: 'Schedar', description: 'Even, steady male' },
  { id: 'gemini:Gacrux', name: 'Gacrux', description: 'Mature, grounded female' },
  { id: 'gemini:Achird', name: 'Achird', description: 'Friendly, conversational male' },
  { id: 'gemini:Sadachbia', name: 'Sadachbia', description: 'Lively, animated male' },
  { id: 'gemini:Sulafat', name: 'Sulafat', description: 'Warm, reassuring female' },
];

export const FALLBACK_VOICES: { id: string; name: string }[] = [
  ...GEMINI_VOICES.map((voice) => ({ id: voice.id, name: `${voice.name} (Gemini TTS)` })),
  { id: 'zany-star-3029__sagar_singh', name: 'Sagar Singh (Inworld Clone)' },
  { id: 'James', name: 'James (Inworld TTS-2)' },
  { id: 'Timothy', name: 'Timothy (Inworld TTS-2)' },
  { id: 'Ashley', name: 'Ashley (Inworld Warm Female)' },
  { id: 'Dennis', name: 'Dennis (Inworld Pro Male)' },
  { id: 'sarvam:abhilash', name: 'Abhilash (Sarvam Indian Male)' },
  { id: 'sarvam:anushka', name: 'Anushka (Sarvam Indian Female)' },
  { id: 'sarvam:karun', name: 'Karun (Sarvam Deep Male)' },
  { id: 'sarvam:manisha', name: 'Manisha (Sarvam Natural Female)' },
  { id: 'sarvam:hitesh', name: 'Hitesh (Sarvam Crisp Male)' },
  { id: 'sarvam:vidya', name: 'Vidya (Sarvam Pro Female)' },
];
