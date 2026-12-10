import { query } from '../../database/connection';
import {
  AiModelDefinition,
  AiTask,
  ensureProviderRegistry,
  getEnabledProviderIds,
  getProviderKeys,
  getRegisteredModels,
} from './providers';
import { withKeyRotation, QuotaError, isQuotaOrAuthError } from './keyPool';
import { isCircuitOpen, recordFailure, recordSuccess } from './circuitBreaker';

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionOptions {
  messages: ChatTurn[];
  task?: AiTask;
  maxTokens?: number;
  temperature?: number;
  preferredProviderId?: string;
  preferredModelKey?: string;
  lastUsed?: { providerId: string; model: string };
  allowPaidOverride?: boolean;
  signal?: AbortSignal;
  responseLength?: 'short' | 'intermediate' | 'long';
}

export interface ChatCompletionResult {
  text: string;
  providerId: string;
  providerName: string;
  model: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number; estimatedCost: number };
  fallbackHistory: string[];
  billingTier: string;
}

export interface ServerAiSettings {
  freeFirst: boolean;
  allowPaidFallback: boolean;
  dailyRequestLimit: number;
  monthlyRequestLimit: number;
}

const DEFAULT_SETTINGS: ServerAiSettings = {
  freeFirst: true,
  allowPaidFallback: false,
  dailyRequestLimit: 300,
  monthlyRequestLimit: 4000,
};

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  huggingface: 'Hugging Face',
  sarvam: 'Sarvam AI',
  groq: 'Groq',
  cohere: 'Cohere',
};

function safeJson(value: any): any {
  if (value == null) return value;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return value;
  }
}

export async function getServerSettings(): Promise<ServerAiSettings> {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const rows: any = await query('SELECT setting_key, setting_value FROM ai_server_settings');
    for (const row of rows || []) {
      const raw = safeJson(row.setting_value);
      if (row.setting_key === 'freeFirst') settings.freeFirst = raw !== false;
      if (row.setting_key === 'allowPaidFallback') settings.allowPaidFallback = raw === true;
      if (row.setting_key === 'dailyRequestLimit') settings.dailyRequestLimit = Number(raw) || 300;
      if (row.setting_key === 'monthlyRequestLimit') settings.monthlyRequestLimit = Number(raw) || 4000;
    }
  } catch {
    // Keep safe defaults when the database is unavailable.
  }
  return settings;
}

export async function updateServerSettings(patch: Partial<ServerAiSettings>): Promise<ServerAiSettings> {
  const current = await getServerSettings();
  const next = { ...current, ...patch };
  for (const [key, value] of Object.entries(next)) {
    await query(
      `INSERT INTO ai_server_settings (setting_key, setting_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)`,
      [key, JSON.stringify(value)]
    );
  }
  return next;
}

export async function getUsageSummary(): Promise<{
  todayRequests: number;
  monthRequests: number;
  todayCost: number;
  monthCost: number;
  totalRequests: number;
  byProvider: Array<{ providerId: string; requests: number; tokens: number; cost: number }>;
  recent: any[];
  settings: ServerAiSettings;
}> {
  const settings = await getServerSettings();
  const summary = {
    todayRequests: 0,
    monthRequests: 0,
    todayCost: 0,
    monthCost: 0,
    totalRequests: 0,
    byProvider: [] as Array<{ providerId: string; requests: number; tokens: number; cost: number }>,
    recent: [] as any[],
    settings,
  };
  try {
    const rows: any = await query(
      `SELECT
         SUM(CASE WHEN DATE(created_at)=CURDATE() THEN 1 ELSE 0 END) AS today_requests,
         SUM(CASE WHEN DATE_FORMAT(created_at,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') THEN 1 ELSE 0 END) AS month_requests,
         SUM(CASE WHEN DATE(created_at)=CURDATE() THEN estimated_cost ELSE 0 END) AS today_cost,
         SUM(CASE WHEN DATE_FORMAT(created_at,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') THEN estimated_cost ELSE 0 END) AS month_cost,
         COUNT(*) AS total_requests
       FROM ai_usage_events`
    );
    const r = rows?.[0] || {};
    summary.todayRequests = Number(r.today_requests) || 0;
    summary.monthRequests = Number(r.month_requests) || 0;
    summary.todayCost = Number(r.today_cost) || 0;
    summary.monthCost = Number(r.month_cost) || 0;
    summary.totalRequests = Number(r.total_requests) || 0;

    const byProvider: any = await query(
      `SELECT provider_id, COUNT(*) AS requests, SUM(total_tokens) AS tokens, SUM(estimated_cost) AS cost
       FROM ai_usage_events
       WHERE DATE_FORMAT(created_at,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')
       GROUP BY provider_id ORDER BY requests DESC`
    );
    summary.byProvider = (byProvider || []).map((r: any) => ({
      providerId: r.provider_id,
      requests: Number(r.requests) || 0,
      tokens: Number(r.tokens) || 0,
      cost: Number(r.cost) || 0,
    }));

    const recent: any = await query(
      `SELECT provider_id, model_id, task_type, total_tokens, estimated_cost, status, latency_ms, created_at
       FROM ai_usage_events ORDER BY id DESC LIMIT 30`
    );
    summary.recent = recent || [];
  } catch {
    // Return zeroes rather than fake metrics.
  }
  return summary;
}

export async function logUsage(input: {
  providerId: string;
  modelId?: string;
  taskType?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCost?: number;
  status?: string;
  error?: string;
  latencyMs?: number;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO ai_usage_events
       (provider_id, model_id, task_type, prompt_tokens, completion_tokens, total_tokens,
        estimated_cost, status, error, latency_ms)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        input.providerId,
        input.modelId || null,
        input.taskType || 'chat',
        input.promptTokens || 0,
        input.completionTokens || 0,
        input.totalTokens || 0,
        input.estimatedCost || 0,
        input.status || 'success',
        input.error ? input.error.slice(0, 2000) : null,
        input.latencyMs || null,
      ]
    );
  } catch (err) {
    console.warn('[AI usage] could not persist usage event:', err instanceof Error ? err.message : err);
  }
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Read `Retry-After` (seconds or HTTP date) and `x-ratelimit-reset-*` hints so
 * a 429 cools the key for exactly as long as the provider asked, not a blind
 * 12 hours.
 */
function retryAfterMs(res: Response): number | null {
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 6 * 60 * 60 * 1000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, Math.min(date - Date.now(), 6 * 60 * 60 * 1000));
  }
  const reset = res.headers.get('x-ratelimit-reset-requests') || res.headers.get('x-ratelimit-reset-tokens');
  if (reset) {
    const match = reset.match(/^(\d+(?:\.\d+)?)s$/);
    if (match) return Math.min(Number(match[1]) * 1000, 6 * 60 * 60 * 1000);
  }
  return null;
}

function textOfMessages(messages: ChatTurn[]): string {
  return messages.map((m) => m.content).join('\n');
}

function scoreModel(
  m: AiModelDefinition,
  task: AiTask,
  opts: ChatCompletionOptions,
  settings: ServerAiSettings
): number {
  let score = 0;
  if (opts.preferredModelKey && m.key === opts.preferredModelKey) score += 100;
  if (opts.preferredProviderId && m.providerId === opts.preferredProviderId) score += 40;
  if (opts.lastUsed?.providerId === m.providerId && opts.lastUsed?.model === m.modelId) score += 25;
  if (m.capabilities.includes(task)) score += 30;
  if (task === 'chat' && m.capabilities.includes('chat')) score += 20;
  if (task === 'coding' && (m.capabilities.includes('coding') || m.capabilities.includes('reasoning'))) score += 20;
  if (task === 'reasoning' && m.capabilities.includes('reasoning')) score += 25;
  if (task === 'indian_language' && m.providerId === 'sarvam') score += 60;
  if (task === 'translation' && m.providerId === 'sarvam') score += 60;
  if (m.billingTier === 'free') score += settings.freeFirst ? 35 : 5;
  if (m.billingTier === 'free_tier') score += settings.freeFirst ? 20 : 5;
  if (m.billingTier === 'paid') score -= settings.freeFirst ? 10 : 0;
  if (m.status === 'degraded') score -= 10;
  if (m.status === 'unavailable') score -= 1000;
  return score;
}

async function callGemini(
  model: AiModelDefinition,
  messages: ChatTurn[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const keys = getProviderKeys('gemini');
  if (!keys.length) throw new Error('Gemini API key missing');
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));

  const result = await withKeyRotation('gemini', keys, async (key) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.modelId)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
        signal: signal || AbortSignal.timeout(60000),
      }
    );
    const raw = await res.text();
    if (!res.ok) {
      if (isQuotaOrAuthError(res.status, raw)) {
        throw new QuotaError(`Gemini HTTP ${res.status}: ${raw.slice(0, 300)}`, res.status, raw, retryAfterMs(res));
      }
      throw new Error(`Gemini HTTP ${res.status}: ${raw.slice(0, 300)}`);
    }
    const data: any = JSON.parse(raw);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
    if (!text) throw new Error('Gemini returned an empty response');
    return {
      text,
      promptTokens: Number(data?.usageMetadata?.promptTokenCount) || estimateTokens(textOfMessages(messages)),
      completionTokens: Number(data?.usageMetadata?.candidatesTokenCount) || estimateTokens(text),
    };
  });
  if (!result) throw new Error('Gemini request failed for every configured key');
  return result;
}

async function callOpenAiCompatible(
  providerId: string,
  model: AiModelDefinition,
  messages: ChatTurn[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const keys = getProviderKeys(providerId);
  if (!keys.length) throw new Error(`${PROVIDER_LABELS[providerId] || providerId} API key missing`);

  const endpoints: Record<string, string> = {
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    huggingface: 'https://router.huggingface.co/v1/chat/completions',
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    sarvam: 'https://api.sarvam.ai/v1/chat/completions',
  };

  let lastError = '';
  const result = await withKeyRotation(providerId, keys, async (key) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    };
    if (providerId === 'sarvam') {
      delete headers.Authorization;
      headers['api-subscription-key'] = key;
    }
    if (providerId === 'openrouter') {
      headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
      headers['X-Title'] = 'Sagar Portfolio AI';
    }

    const res = await fetch(endpoints[providerId], {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model.modelId,
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: signal || AbortSignal.timeout(60000),
    });
    const raw = await res.text();
    if (!res.ok) {
      lastError = `${PROVIDER_LABELS[providerId] || providerId} HTTP ${res.status}: ${raw.slice(0, 300)}`;
      if (isQuotaOrAuthError(res.status, raw)) {
        throw new QuotaError(lastError, res.status, raw, retryAfterMs(res));
      }
      throw new Error(lastError);
    }
    const data: any = JSON.parse(raw);
    const message = data?.choices?.[0]?.message || {};
    const text = String(message.content || message.reasoning || message.reasoning_content || '').trim();
    if (!text) throw new Error(`${PROVIDER_LABELS[providerId] || providerId} returned an empty response`);
    return {
      text,
      promptTokens: Number(data?.usage?.prompt_tokens) || estimateTokens(textOfMessages(messages)),
      completionTokens: Number(data?.usage?.completion_tokens) || estimateTokens(text),
    };
  });

  if (!result) throw new Error(lastError || `${PROVIDER_LABELS[providerId] || providerId} request failed`);
  return result;
}

async function callCohere(
  model: AiModelDefinition,
  messages: ChatTurn[],
  maxTokens: number,
  temperature: number,
  signal?: AbortSignal
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const keys = getProviderKeys('cohere');
  if (!keys.length) throw new Error('Cohere API key missing');
  let lastError = '';
  const result = await withKeyRotation('cohere', keys, async (key) => {
    const res = await fetch('https://api.cohere.com/v2/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model.modelId, messages, max_tokens: maxTokens, temperature }),
      signal: signal || AbortSignal.timeout(60000),
    });
    const raw = await res.text();
    if (!res.ok) {
      lastError = `Cohere HTTP ${res.status}: ${raw.slice(0, 300)}`;
      if (isQuotaOrAuthError(res.status, raw)) throw new QuotaError(lastError, res.status, raw, retryAfterMs(res));
      throw new Error(lastError);
    }
    const data: any = JSON.parse(raw);
    const text = (data?.message?.content || []).map((c: any) => c?.text || '').join('').trim();
    if (!text) throw new Error('Cohere returned an empty response');
    const usage = data?.usage?.tokens || {};
    return {
      text,
      promptTokens: Number(usage.input_tokens) || estimateTokens(textOfMessages(messages)),
      completionTokens: Number(usage.output_tokens) || estimateTokens(text),
    };
  });
  if (!result) throw new Error(lastError || 'Cohere request failed');
  return result;
}

export async function completeChat(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
  await ensureProviderRegistry();
  const settings = await getServerSettings();
  const task: AiTask = options.task || 'chat';
  const allowPaid = options.allowPaidOverride ?? settings.allowPaidFallback;
  const enabled = await getEnabledProviderIds();
  const models = (await getRegisteredModels()).filter((m) => enabled.has(m.providerId) && getProviderKeys(m.providerId).length);
  const maxTokens = Math.min(Math.max(options.maxTokens || (options.responseLength === 'short' ? 600 : options.responseLength === 'long' ? 3000 : 1500), 64), 4096);
  const temperature = Math.max(0, Math.min(Number(options.temperature ?? 0.5), 1.5));

  if (!models.length) {
    throw new Error('No AI provider is configured. Add a server-side API key for Gemini, OpenRouter, Hugging Face, Sarvam or Groq.');
  }

  const filtered = models.filter((m) => {
    if (!allowPaid && m.billingTier === 'paid') return false;
    if (task === 'indian_language' || task === 'translation') {
      return m.providerId === 'sarvam' || m.capabilities.includes(task);
    }
    return m.capabilities.includes(task) || m.capabilities.includes('chat');
  });

  if (!filtered.length) {
    throw new Error(
      'No eligible model. Paid fallback is disabled and no free/free-tier model supports this task. Enable paid fallback in AI Control Center → Usage.'
    );
  }

  filtered.sort((a, b) => scoreModel(b, task, options, settings) - scoreModel(a, task, options, settings));
  const ranked = filtered.slice(0, 8);
  // Fast-fail providers whose circuit is open, unless every candidate is open —
  // then keep one so a half-open probe can still recover the provider.
  const healthy = ranked.filter((model) => !isCircuitOpen(model.providerId));
  const candidates = healthy.length ? healthy : ranked.slice(0, 1);
  const skipped = ranked.filter((model) => !candidates.includes(model)).map((model) => model.providerId);

  const fallbackHistory: string[] = [];
  for (let attempt = 0; attempt < candidates.length; attempt++) {
    const model = candidates[attempt];
    const started = Date.now();
    try {
      let result: { text: string; promptTokens: number; completionTokens: number };
      if (model.providerId === 'gemini') {
        result = await callGemini(model, options.messages, maxTokens, temperature, options.signal);
      } else if (model.providerId === 'cohere') {
        result = await callCohere(model, options.messages, maxTokens, temperature, options.signal);
      } else {
        result = await callOpenAiCompatible(
          model.providerId,
          model,
          options.messages,
          maxTokens,
          temperature,
          options.signal
        );
      }

      const latency = Date.now() - started;
      recordSuccess(model.providerId);
      const estimatedCost =
        ((model.inputCost || 0) * result.promptTokens + (model.outputCost || 0) * result.completionTokens) / 1_000_000;
      const usage = {
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        totalTokens: result.promptTokens + result.completionTokens,
        estimatedCost: Number(estimatedCost.toFixed(6)),
      };
      await logUsage({
        providerId: model.providerId,
        modelId: model.modelId,
        taskType: task,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        estimatedCost: usage.estimatedCost,
        status: 'success',
        latencyMs: latency,
      });
      return {
        text: result.text,
        providerId: model.providerId,
        providerName: PROVIDER_LABELS[model.providerId] || model.providerId,
        model: model.modelId,
        usage,
        fallbackHistory,
        billingTier: model.billingTier,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - started;
      recordFailure(model.providerId, message);
      fallbackHistory.push(`${model.providerId}/${model.modelId}: ${message.slice(0, 140)}`);
      await logUsage({
        providerId: model.providerId,
        modelId: model.modelId,
        taskType: task,
        status: 'error',
        error: message,
        latencyMs: latency,
      });
      // Jittered exponential backoff between providers so a shared outage is
      // not retried in lock-step by every concurrent request.
      if (attempt < candidates.length - 1) {
        const backoff = Math.min(200 * 2 ** attempt, 2000) + Math.random() * 250;
        await new Promise((resolve) => setTimeout(resolve, backoff));
      }
    }
  }

  const skippedNote = skipped.length ? ` Circuit breaker open for: ${Array.from(new Set(skipped)).join(', ')}.` : '';
  throw new Error(`All eligible AI models failed. ${fallbackHistory.join(' | ')}${skippedNote}`);
}

export async function completeText(
  prompt: string,
  options: Omit<ChatCompletionOptions, 'messages'> & { system?: string } = {}
): Promise<ChatCompletionResult> {
  const messages: ChatTurn[] = [];
  if (options.system) messages.push({ role: 'system', content: options.system });
  messages.push({ role: 'user', content: prompt });
  return completeChat({ ...options, messages });
}
