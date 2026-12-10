import { query } from '../../database/connection';

export type AiTask =
  | 'chat'
  | 'reasoning'
  | 'coding'
  | 'research'
  | 'resume'
  | 'document'
  | 'indian_language'
  | 'translation'
  | 'stt'
  | 'tts'
  | 'emotion';

export type BillingTier = 'free' | 'free_tier' | 'paid' | 'unknown';

export interface AiModelDefinition {
  key: string;
  providerId: string;
  modelId: string;
  displayName: string;
  capabilities: string[];
  contextWindow?: number;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  inputCost?: number;
  outputCost?: number;
  isFree: boolean;
  billingTier: BillingTier;
  status: 'available' | 'degraded' | 'unavailable';
}

export interface AiProviderDefinition {
  id: string;
  name: string;
  baseUrl: string;
  capabilities: string[];
  envKeys: string[];
  models: AiModelDefinition[];
  configured: boolean;
  freeTierNote: string;
}

export interface ProviderHealth {
  providerId: string;
  name: string;
  configured: boolean;
  enabled: boolean;
  status: 'ok' | 'degraded' | 'unconfigured' | 'error';
  latencyMs?: number;
  modelCount?: number;
  error?: string;
  checkedAt: string;
}

function env(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return '';
}

// Keys added by the admin at runtime (encrypted in MySQL, decrypted only in
// process memory). They are merged with env keys so every adapter benefits
// without knowing where a key came from.
const storedKeysCache = new Map<string, string[]>();

export function setStoredProviderKeys(providerId: string, keys: string[]): void {
  const unique = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  storedKeysCache.set(providerId, unique);
}

export function getStoredProviderKeyCount(providerId: string): number {
  return storedKeysCache.get(providerId)?.length || 0;
}

function envProviderKeys(providerId: string): string[] {
  if (providerId === 'openrouter') {
    return [
      env('OPENROUTER_API_KEY_1', 'VITE_OPENROUTER_API_KEY_1'),
      env('OPENROUTER_API_KEY_2', 'VITE_OPENROUTER_API_KEY_2'),
      env('OPENROUTER_API_KEY'),
    ].filter(Boolean);
  }
  if (providerId === 'gemini') return [env('GEMINI_API_KEY', 'VITE_GEMINI_API_KEY')].filter(Boolean);
  if (providerId === 'groq') return [env('GROQ_API_KEY', 'VITE_GROQ_API_KEY')].filter(Boolean);
  if (providerId === 'huggingface') {
    return [env('HUGGINGFACE_API_KEY', 'HF_API_KEY', 'HUGGINGFACEHUB_API_TOKEN')].filter(Boolean);
  }
  if (providerId === 'sarvam') return [env('SARVAM_API_KEY')].filter(Boolean);
  if (providerId === 'cohere') return [env('COHERE_API_KEY', 'VITE_COHERE_API_KEY')].filter(Boolean);
  return [];
}

export function getProviderKeys(providerId: string): string[] {
  return Array.from(new Set([...envProviderKeys(providerId), ...(storedKeysCache.get(providerId) || [])]));
}

function model(
  providerId: string,
  modelId: string,
  displayName: string,
  capabilities: string[],
  options: Partial<AiModelDefinition> = {}
): AiModelDefinition {
  return {
    key: `${providerId}:${modelId}`,
    providerId,
    modelId,
    displayName,
    capabilities,
    supportsStreaming: options.supportsStreaming ?? true,
    supportsTools: options.supportsTools ?? false,
    supportsVision: options.supportsVision ?? false,
    isFree: options.isFree ?? false,
    billingTier: options.billingTier ?? 'unknown',
    status: options.status ?? 'available',
    contextWindow: options.contextWindow,
    inputCost: options.inputCost,
    outputCost: options.outputCost,
    ...options,
  };
}

const STATIC_MODELS: AiModelDefinition[] = [
  // Gemini — model IDs verified against the live v1beta model list. Free-tier
  // quota depends on the Google project; not guaranteed unlimited.
  model('gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', ['chat', 'coding', 'vision', 'tools'], {
    contextWindow: 1000000,
    supportsTools: true,
    supportsVision: true,
    billingTier: 'free_tier',
  }),
  model('gemini', 'gemini-3.8-flash', 'Gemini 3.8 Flash', ['chat', 'coding', 'vision', 'tools'], {
    contextWindow: 1000000,
    supportsTools: true,
    supportsVision: true,
    billingTier: 'free_tier',
  }),
  model('gemini', 'gemini-pro-latest', 'Gemini Pro (latest)', ['chat', 'reasoning', 'coding', 'vision', 'tools'], {
    contextWindow: 2000000,
    supportsTools: true,
    supportsVision: true,
    billingTier: 'free_tier',
  }),
  model('gemini', 'gemini-3.1-flash-lite', 'Gemini 3.1 Flash Lite', ['chat', 'coding', 'vision'], {
    contextWindow: 1000000,
    supportsVision: true,
    billingTier: 'free_tier',
  }),
  model('gemini', 'gemini-3.8-flash-tts', 'Gemini 3.8 Flash TTS', ['tts'], {
    billingTier: 'free_tier',
  }),
  // OpenRouter — real free variants (rotate on the provider side). Paid models
  // stay excluded unless paid fallback is explicitly enabled.
  model('openrouter', 'openrouter/free', 'OpenRouter Free Router', ['chat', 'coding'], {
    billingTier: 'free',
  }),
  model('openrouter', 'google/gemma-4-31b-it:free', 'Gemma 4 31B (free)', ['chat', 'coding'], {
    contextWindow: 131072,
    billingTier: 'free',
  }),
  model('openrouter', 'nvidia/nemotron-3.5-lightning:free', 'Nemotron 3.5 Lightning (free)', ['chat', 'reasoning'], {
    contextWindow: 131072,
    billingTier: 'free',
  }),
  model('openrouter', 'baidu/ernie-5.5-flash-preview:free', 'ERNIE 5.5 Flash (free)', ['chat'], {
    billingTier: 'free',
  }),
  // Paid (only used when paid fallback is explicitly enabled).
  model('openrouter', 'anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', ['chat', 'reasoning', 'coding'], {
    contextWindow: 200000,
    supportsTools: true,
    billingTier: 'paid',
  }),
  model('openrouter', 'openai/gpt-4o-mini', 'GPT-4o Mini', ['chat', 'coding', 'vision'], {
    contextWindow: 128000,
    supportsVision: true,
    billingTier: 'paid',
  }),
  // Hugging Face — billing is provider-dependent; not guaranteed free. Kept
  // 'unknown' so paid usage can't start while paid fallback is off.
  model('huggingface', 'deepseek-ai/DeepSeek-V3.2', 'DeepSeek V3.2 (HF)', ['chat', 'coding', 'reasoning'], {
    contextWindow: 131072,
    billingTier: 'unknown',
  }),
  model('huggingface', 'Qwen/Qwen3-14B', 'Qwen3 14B (HF)', ['chat', 'coding'], {
    contextWindow: 131072,
    billingTier: 'unknown',
  }),
  model('huggingface', 'meta-llama/Llama-3.3-70B-Instruct', 'Llama 3.3 70B (HF)', ['chat', 'reasoning'], {
    contextWindow: 131072,
    billingTier: 'unknown',
  }),
  // Groq — model IDs verified against the live catalog. Free tier with limits.
  model('groq', 'openai/gpt-oss-120b', 'GPT-OSS 120B (Groq)', ['chat', 'reasoning', 'coding'], {
    contextWindow: 131072,
    billingTier: 'free_tier',
  }),
  model('groq', 'openai/gpt-oss-20b', 'GPT-OSS 20B (Groq)', ['chat', 'coding'], {
    contextWindow: 131072,
    billingTier: 'free_tier',
  }),
  model('groq', 'qwen/qwen3.8-27b', 'Qwen3.8 27B (Groq)', ['chat', 'coding'], {
    contextWindow: 131072,
    billingTier: 'free_tier',
  }),
  model('sarvam', 'sarvam-105b', 'Sarvam 105B', ['chat', 'indian_language'], {
    contextWindow: 32768,
    billingTier: 'paid',
  }),
  model('sarvam', 'sarvam-m', 'Sarvam M', ['chat', 'indian_language'], {
    contextWindow: 32768,
    billingTier: 'paid',
  }),
  model('sarvam', 'sarvam-translate', 'Sarvam Translate', ['translation', 'indian_language'], {
    billingTier: 'paid',
  }),
  model('sarvam', 'saaras:v4', 'Sarvam Saaras v4', ['stt', 'indian_language'], {
    billingTier: 'paid',
  }),
  model('sarvam', 'bulbul:v2', 'Sarvam Bulbul v2', ['tts', 'indian_language'], {
    billingTier: 'paid',
  }),
];

export const PROVIDER_META: Record<
  string,
  { name: string; baseUrl: string; capabilities: string[]; freeTierNote: string }
> = {
  gemini: {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    capabilities: ['chat', 'reasoning', 'vision', 'tts', 'emotion'],
    freeTierNote: 'Gemini free-tier availability and quota depend on the Google project; not unlimited.',
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    capabilities: ['chat', 'reasoning', 'coding', 'tools'],
    freeTierNote: 'Free model variants exist but rotate; paid models are excluded unless paid fallback is enabled.',
  },
  huggingface: {
    name: 'Hugging Face Inference Providers',
    baseUrl: 'https://router.huggingface.co/v1',
    capabilities: ['chat', 'reasoning', 'coding'],
    freeTierNote: 'Hub models are not automatically free to host. Free inference depends on the selected provider and account limits.',
  },
  sarvam: {
    name: 'Sarvam AI',
    baseUrl: 'https://api.sarvam.ai',
    capabilities: ['chat', 'indian_language', 'stt', 'tts', 'translation'],
    freeTierNote: 'Sarvam usage may be billed or credit-limited depending on the account.',
  },
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    capabilities: ['chat', 'reasoning'],
    freeTierNote: 'Groq offers a free tier with rate limits; limits can change.',
  },
  cohere: {
    name: 'Cohere',
    baseUrl: 'https://api.cohere.com/v2',
    capabilities: ['chat'],
    freeTierNote: 'Trial keys are limited; production usage is billed.',
  },
};

export function listStaticProviders(): AiProviderDefinition[] {
  return Object.entries(PROVIDER_META).map(([id, meta]) => ({
    id,
    name: meta.name,
    baseUrl: meta.baseUrl,
    capabilities: meta.capabilities,
    envKeys: providerEnvNames(id),
    models: STATIC_MODELS.filter((m) => m.providerId === id),
    configured: getProviderKeys(id).length > 0,
    freeTierNote: meta.freeTierNote,
  }));
}

function providerEnvNames(id: string): string[] {
  if (id === 'openrouter') return ['OPENROUTER_API_KEY_1', 'OPENROUTER_API_KEY_2'];
  if (id === 'gemini') return ['GEMINI_API_KEY'];
  if (id === 'groq') return ['GROQ_API_KEY'];
  if (id === 'huggingface') return ['HUGGINGFACE_API_KEY'];
  if (id === 'sarvam') return ['SARVAM_API_KEY'];
  if (id === 'cohere') return ['COHERE_API_KEY'];
  return [];
}

export function getStaticModel(key: string): AiModelDefinition | undefined {
  return STATIC_MODELS.find((m) => m.key === key);
}

export function allStaticModels(): AiModelDefinition[] {
  return [...STATIC_MODELS];
}

let registryReady = false;

async function safeQuery<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  try {
    return await query<T>(sql, params);
  } catch (err) {
    console.warn('[AI providers] database unavailable:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function ensureProviderRegistry(): Promise<void> {
  if (registryReady) return;
  registryReady = true;
  await safeQuery(
    `INSERT IGNORE INTO ai_provider_configs (provider_id, display_name, base_url, capabilities, last_status)
     VALUES ${Object.keys(PROVIDER_META)
       .map(() => '(?,?,?,?,?)')
       .join(',')}`,
    Object.entries(PROVIDER_META).flatMap(([id, meta]) => [
      id,
      meta.name,
      meta.baseUrl,
      JSON.stringify(meta.capabilities),
      getProviderKeys(id).length > 0 ? 'unknown' : 'unconfigured',
    ])
  );

  const values: any[] = [];
  const placeholders: string[] = [];
  // Drop previously seeded registry rows so corrected model IDs replace stale ones.
  await safeQuery(`DELETE FROM ai_model_registry WHERE source = 'registry'`).catch(() => null);
  for (const m of STATIC_MODELS) {
    if (!getProviderKeys(m.providerId).length) continue;
    placeholders.push('(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    values.push(
      m.key,
      m.providerId,
      m.modelId,
      m.displayName,
      JSON.stringify([...(m.capabilities || []), `billing:${m.billingTier}`]),
      m.contextWindow ?? null,
      m.supportsStreaming ? 1 : 0,
      m.supportsTools ? 1 : 0,
      m.supportsVision ? 1 : 0,
      m.inputCost ?? null,
      m.outputCost ?? null,
      m.isFree ? 1 : 0,
      m.status,
      'registry',
      new Date()
    );
  }
  if (placeholders.length) {
    await safeQuery(
      `INSERT IGNORE INTO ai_model_registry
       (model_key, provider_id, model_id, display_name, capabilities, context_window,
        supports_streaming, supports_tools, supports_vision, input_cost, output_cost,
        is_free, status, source, last_seen_at)
       VALUES ${placeholders.join(',')}`,
      values
    ).catch(() => null);
  }
}

/**
 * The registry schema stores billing tier in JSON capabilities to stay additive.
 */
export async function upsertModels(models: AiModelDefinition[], source: string): Promise<void> {
  if (!models.length) return;
  for (const m of models) {
    await safeQuery(
      `INSERT INTO ai_model_registry
        (model_key, provider_id, model_id, display_name, capabilities, context_window,
         supports_streaming, supports_tools, supports_vision, input_cost, output_cost,
         is_free, status, source, last_seen_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE display_name=VALUES(display_name), capabilities=VALUES(capabilities),
         context_window=VALUES(context_window), supports_streaming=VALUES(supports_streaming),
         supports_tools=VALUES(supports_tools), supports_vision=VALUES(supports_vision),
         input_cost=VALUES(input_cost), output_cost=VALUES(output_cost), is_free=VALUES(is_free),
         status=VALUES(status), source=VALUES(source), last_seen_at=VALUES(last_seen_at)`,
      [
        m.key,
        m.providerId,
        m.modelId,
        m.displayName,
        JSON.stringify([...(m.capabilities || []), `billing:${m.billingTier}`]),
        m.contextWindow ?? null,
        m.supportsStreaming ? 1 : 0,
        m.supportsTools ? 1 : 0,
        m.supportsVision ? 1 : 0,
        m.inputCost ?? null,
        m.outputCost ?? null,
        m.isFree ? 1 : 0,
        m.status,
        source,
        new Date(),
      ]
    );
  }
}

function capabilitiesOf(raw: any): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function billingOf(caps: string[]): BillingTier {
  const tag = caps.find((c) => c.startsWith('billing:'));
  const value = tag?.split(':')[1];
  if (value === 'free' || value === 'free_tier' || value === 'paid' || value === 'unknown') return value;
  return 'unknown';
}

export async function getRegisteredModels(): Promise<AiModelDefinition[]> {
  const rows = await safeQuery<any[]>(
    `SELECT model_key, provider_id, model_id, display_name, capabilities, context_window,
            supports_streaming, supports_tools, supports_vision, input_cost, output_cost,
            is_free, status
     FROM ai_model_registry ORDER BY provider_id, display_name`
  );
  if (!rows?.length) return allStaticModels().filter((m) => getProviderKeys(m.providerId).length > 0);
  return rows.map((r) => {
    const caps = capabilitiesOf(r.capabilities);
    return {
      key: r.model_key,
      providerId: r.provider_id,
      modelId: r.model_id,
      displayName: r.display_name,
      capabilities: caps.filter((c) => !c.startsWith('billing:')),
      contextWindow: r.context_window ? Number(r.context_window) : undefined,
      supportsStreaming: Boolean(r.supports_streaming),
      supportsTools: Boolean(r.supports_tools),
      supportsVision: Boolean(r.supports_vision),
      inputCost: r.input_cost != null ? Number(r.input_cost) : undefined,
      outputCost: r.output_cost != null ? Number(r.output_cost) : undefined,
      isFree: Boolean(r.is_free),
      billingTier: billingOf(caps),
      status: r.status || 'available',
    };
  });
}

export async function refreshProviderCatalog(providerId: string): Promise<{ models: AiModelDefinition[]; error?: string }> {
  const def = PROVIDER_META[providerId];
  if (!def) return { models: [], error: `Unknown provider: ${providerId}` };
  const keys = getProviderKeys(providerId);
  if (!keys.length) return { models: [], error: `${def.name} is not configured.` };

  try {
    if (providerId === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${keys[0]}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return { models: [], error: `OpenRouter catalog HTTP ${res.status}` };
      const data: any = await res.json();
      const models: AiModelDefinition[] = (data?.data || []).slice(0, 400).map((m: any) => {
        const prompt = Number(m?.pricing?.prompt);
        const completion = Number(m?.pricing?.completion);
        const free = prompt === 0 && completion === 0;
        return model('openrouter', String(m.id), String(m.name || m.id), ['chat'], {
          contextWindow: Number(m?.context_length) || undefined,
          supportsTools: Array.isArray(m?.supported_parameters) && m.supported_parameters.includes('tools'),
          supportsVision: Array.isArray(m?.architecture?.input_modalities)
            ? m.architecture.input_modalities.includes('image')
            : false,
          inputCost: Number.isFinite(prompt) ? prompt * 1_000_000 : undefined,
          outputCost: Number.isFinite(completion) ? completion * 1_000_000 : undefined,
          isFree: free,
          billingTier: free ? 'free' : 'paid',
        });
      });
      await upsertModels(models, 'openrouter-api');
      return { models };
    }

    if (providerId === 'huggingface') {
      const res = await fetch('https://router.huggingface.co/v1/models', {
        headers: { Authorization: `Bearer ${keys[0]}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return { models: [], error: `Hugging Face catalog HTTP ${res.status}` };
      const data: any = await res.json();
      const models: AiModelDefinition[] = (data?.data || []).slice(0, 250).map((m: any) =>
        model('huggingface', String(m.id), String(m.id), ['chat'], {
          billingTier: 'free_tier',
          supportsTools: Boolean(m?.supports_tools),
        })
      );
      await upsertModels(models, 'huggingface-api');
      return { models };
    }

    if (providerId === 'gemini') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(keys[0])}`,
        { signal: AbortSignal.timeout(15000) }
      );
      if (!res.ok) return { models: [], error: `Gemini catalog HTTP ${res.status}` };
      const data: any = await res.json();
      const models: AiModelDefinition[] = (data?.models || [])
        .filter((m: any) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m: any) => {
          const id = String(m.name || '').replace(/^models\//, '');
          const caps = ['chat'];
          if (String(m.description || '').toLowerCase().includes('thinking')) caps.push('reasoning');
          if (String(id).includes('tts')) caps.push('tts');
          return model('gemini', id, String(m.displayName || id), caps, {
            contextWindow: Number(m?.inputTokenLimit) || undefined,
            billingTier: 'free_tier',
          });
        });
      await upsertModels(models, 'gemini-api');
      return { models };
    }

    if (providerId === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${keys[0]}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return { models: [], error: `Groq catalog HTTP ${res.status}` };
      const data: any = await res.json();
      const models: AiModelDefinition[] = (data?.data || []).map((m: any) =>
        model('groq', String(m.id), String(m.id), ['chat'], {
          contextWindow: Number(m?.context_window) || undefined,
          billingTier: 'free_tier',
        })
      );
      await upsertModels(models, 'groq-api');
      return { models };
    }

    return { models: STATIC_MODELS.filter((m) => m.providerId === providerId) };
  } catch (err) {
    return { models: [], error: err instanceof Error ? err.message : String(err) };
  }
}

export async function testProvider(providerId: string): Promise<ProviderHealth> {
  const meta = PROVIDER_META[providerId];
  const keys = getProviderKeys(providerId);
  const started = Date.now();
  if (!meta) {
    return {
      providerId,
      name: providerId,
      configured: false,
      enabled: false,
      status: 'error',
      error: 'Unknown provider',
      checkedAt: new Date().toISOString(),
    };
  }
  if (!keys.length) {
    return {
      providerId,
      name: meta.name,
      configured: false,
      enabled: false,
      status: 'unconfigured',
      error: 'No server-side API key configured',
      checkedAt: new Date().toISOString(),
    };
  }

  let status: ProviderHealth['status'] = 'ok';
  let error: string | undefined;
  let modelCount: number | undefined;

  try {
    if (providerId === 'sarvam') {
      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': keys[0], 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputs: ['ok'],
          target_language_code: 'en-IN',
          speaker: 'abhilash',
          model: 'bulbul:v2',
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        status = 'error';
        error = `Sarvam test HTTP ${res.status}`;
      }
    } else if (providerId === 'gemini') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(keys[0])}`,
        { signal: AbortSignal.timeout(15000) }
      );
      if (!res.ok) {
        status = 'error';
        error = `Gemini test HTTP ${res.status}`;
      } else {
        const data: any = await res.json();
        modelCount = Array.isArray(data?.models) ? data.models.length : undefined;
      }
    } else if (providerId === 'cohere') {
      const res = await fetch('https://api.cohere.com/v2/models', {
        headers: { Authorization: `Bearer ${keys[0]}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        status = 'error';
        error = `Cohere test HTTP ${res.status}`;
      }
    } else {
      const catalog = await refreshProviderCatalog(providerId);
      modelCount = catalog.models.length;
      if (catalog.error) {
        status = 'error';
        error = catalog.error;
      }
    }
  } catch (err) {
    status = 'error';
    error = err instanceof Error ? err.message : String(err);
  }

  const latencyMs = Date.now() - started;
  await safeQuery(
    `UPDATE ai_provider_configs SET last_status=?, last_error=?, last_latency_ms=?, last_checked_at=? WHERE provider_id=?`,
    [status, error || null, latencyMs, new Date(), providerId]
  );
  return {
    providerId,
    name: meta.name,
    configured: true,
    enabled: true,
    status,
    latencyMs,
    modelCount,
    error,
    checkedAt: new Date().toISOString(),
  };
}

export async function getProviderOverview(): Promise<{
  providers: Array<AiProviderDefinition & { enabled: boolean; lastStatus?: string; lastError?: string; lastCheckedAt?: string }>;
  models: AiModelDefinition[];
}> {
  await ensureProviderRegistry();
  const rows = await safeQuery<any[]>(
    `SELECT provider_id, enabled, last_status, last_error, last_checked_at FROM ai_provider_configs`
  );
  const byId = new Map((rows || []).map((r) => [r.provider_id, r]));
  const models = await getRegisteredModels();
  return {
    providers: listStaticProviders().map((p) => {
      const row = byId.get(p.id);
      return {
        ...p,
        configured: p.configured || Boolean(row),
        enabled: row ? Boolean(row.enabled) : true,
        lastStatus: row?.last_status,
        lastError: row?.last_error,
        lastCheckedAt: row?.last_checked_at ? new Date(row.last_checked_at).toISOString() : undefined,
      };
    }),
    models,
  };
}

export async function setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
  const meta = PROVIDER_META[providerId];
  if (!meta) throw new Error(`Unknown provider: ${providerId}`);
  await query(
    `INSERT INTO ai_provider_configs (provider_id, display_name, enabled, base_url, capabilities, last_status)
     VALUES (?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), updated_at=CURRENT_TIMESTAMP`,
    [providerId, meta.name, enabled ? 1 : 0, meta.baseUrl, JSON.stringify(meta.capabilities), 'unknown']
  );
}

export async function getEnabledProviderIds(): Promise<Set<string>> {
  const rows = await safeQuery<any[]>(`SELECT provider_id, enabled FROM ai_provider_configs`);
  if (!rows) return new Set(Object.keys(PROVIDER_META));
  return new Set(rows.filter((r) => Boolean(r.enabled)).map((r) => r.provider_id));
}
