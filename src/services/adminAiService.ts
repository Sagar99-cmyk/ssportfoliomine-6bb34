// Server-side-only multi-provider AI proxy.
//
// SECURITY: This module NEVER reads provider API keys in the browser. No
// OpenRouter / Groq / Gemini / Hugging Face / Cohere / Sarvam key is bundled
// into the frontend, and there are NO direct browser→provider calls. Every
// request goes through the authenticated backend `/api/admin/ai/chat`, which
// holds the keys server-side and applies free-first routing + paid guards.

import { api } from './api';

export type ProviderId = 'openrouter-1' | 'openrouter-2' | 'groq' | 'gemini' | 'cohere' | 'sarvam' | 'huggingface';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderState {
  id: ProviderId;
  name: string;
  model: string;
  status: 'ready' | 'cooldown' | 'exhausted' | 'missing';
  requestsToday: number;
  cooldownUntil: number | null;
  lastError?: string;
}

export interface ChatResponse {
  reply: string;
  providerId: string;
  providerName: string;
  model: string;
  fallbackHistory: string[];
}

const STORAGE_KEY = 'admin_ai_provider_states_v1';

// Display-only provider list. NO API keys are present client-side. Real
// connection status comes from GET /api/admin/ai/providers (server).
const PROVIDER_DISPLAY: Array<{ id: ProviderId; name: string; model: string }> = [
  { id: 'openrouter-1', name: 'OpenRouter Primary', model: 'auto (free-first)' },
  { id: 'openrouter-2', name: 'OpenRouter Backup', model: 'auto (free-first)' },
  { id: 'groq', name: 'Groq', model: 'auto' },
  { id: 'gemini', name: 'Google Gemini', model: 'gemini-3.5-flash-lite' },
  { id: 'cohere', name: 'Cohere', model: 'command-a' },
  { id: 'sarvam', name: 'Sarvam AI', model: 'sarvam-m' },
  { id: 'huggingface', name: 'Hugging Face', model: 'auto' },
];

export function loadProviderStates(): ProviderState[] {
  let saved: Record<string, Partial<ProviderState>> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    // ignore storage errors
  }

  return PROVIDER_DISPLAY.map((cfg) => {
    const prev = saved[cfg.id];
    return {
      id: cfg.id,
      name: cfg.name,
      model: cfg.model,
      // Keys live on the server; the client cannot know configured status here.
      status: (prev?.status as ProviderState['status']) || 'ready',
      requestsToday: prev?.requestsToday ?? 0,
      cooldownUntil: prev?.cooldownUntil ?? null,
      lastError: prev?.lastError,
    };
  });
}

export function resetAllProviderStates(): ProviderState[] {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return loadProviderStates();
}

export interface AiModelOption {
  id: string;
  label: string;
  family: 'Gemini' | 'Claude' | 'Qwen' | 'Llama' | 'OpenAI';
}

// Model catalog is informational only; the backend resolves what is actually
// available + free in its dynamic registry (GET /api/admin/ai/models).
export const OPENROUTER_MODELS: AiModelOption[] = [
  { id: 'openrouter/free', label: 'OpenRouter Free Router', family: 'OpenAI' },
  { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (free)', family: 'Gemini' },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 (free)', family: 'OpenAI' },
  { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (paid)', family: 'Claude' },
  { id: 'openai/gpt-4o-mini', label: 'GPT-4o Mini (paid)', family: 'OpenAI' },
];

export const INFRA_PROVIDERS = [
  { id: 'auto', label: 'Auto (Best Route)' },
  { id: 'Google', label: 'Google' },
  { id: 'DeepInfra', label: 'DeepInfra' },
  { id: 'Together', label: 'Together AI' },
  { id: 'Fireworks', label: 'Fireworks' },
] as const;

export interface StreamChatOptions {
  model?: string;
  infraProvider?: string;
  preferredProviderId?: ProviderId;
  autoResearch?: boolean;
  useMemory?: boolean;
  allowPaid?: boolean;
  skillSlug?: string;
  responseLength?: 'short' | 'intermediate' | 'long';
  onToken?: (token: string, fullText: string) => void;
}

async function readSseStream(res: Response, onToken?: (token: string, fullText: string) => void): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (parsed?.error) throw new Error(String(parsed.error));
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onToken?.(delta, fullText);
        }
      } catch (err) {
        if (err instanceof Error && err.message && !err.message.startsWith('Unexpected')) {
          // Surface server-reported errors instead of silently succeeding.
          throw err;
        }
        // ignore partial JSON chunks
      }
    }
  }
  return fullText;
}

export async function streamChatWithFallback(
  messages: ChatMessage[],
  options: StreamChatOptions = {}
): Promise<ChatResponse> {
  const {
    model = OPENROUTER_MODELS[0].id,
    infraProvider = 'auto',
    autoResearch = true,
    useMemory = true,
    allowPaid = false,
    skillSlug,
    responseLength,
    onToken,
  } = options;

  const baseUrl = api.getApiBaseUrl();
  const token = api.getAuthToken() || '';
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/admin/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ messages, model, infraProvider, autoResearch, useMemory, allowPaid, skillSlug, responseLength }),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not reach the AI backend: ${msg}`);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    let message = `AI request failed (HTTP ${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) message = String(parsed.error);
    } catch {
      if (errText) message = errText.slice(0, 200);
    }
    throw new Error(message);
  }

  const fullText = await readSseStream(res, onToken);
  if (!fullText.trim()) throw new Error('The AI provider returned an empty response. No content was generated.');

  const provider = res.headers.get('X-AI-Provider') || 'server';
  const usedModel = res.headers.get('X-AI-Model') || model;
  return {
    reply: fullText,
    providerId: provider,
    providerName: provider,
    model: usedModel,
    fallbackHistory: [],
  };
}

/** Backwards-compatible alias. Always routed through the secure backend. */
export async function sendChatWithFallback(
  messages: ChatMessage[],
  preferredProviderId?: ProviderId
): Promise<ChatResponse> {
  return streamChatWithFallback(messages, { preferredProviderId });
}
