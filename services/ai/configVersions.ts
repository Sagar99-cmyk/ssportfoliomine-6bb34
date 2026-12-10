// Versioned assistant configuration: DRAFT → VALIDATE → TEST → PUBLISH →
// MONITOR → ROLLBACK. Every publish archives the previous published row, so a
// rollback is always possible and the last-known-good config is never lost.

import { query } from '../../database/connection';
import { completeText } from './router';
import { getTool } from '../mcp/registry';

export type AssistantScope = 'user' | 'admin';

export interface AssistantConfig {
  systemPrompt: string;
  welcomeMessage?: string;
  quickPrompts?: string[];
  responseLength?: 'short' | 'intermediate' | 'long';
  temperature?: number;
  maxTokens?: number;
  tools?: string[];
  voice?: {
    enabled?: boolean;
    provider?: string;
    voiceId?: string;
    language?: string;
    speed?: number;
  };
  [key: string]: unknown;
}

export interface ConfigVersion {
  id: number;
  assistant: AssistantScope;
  configKey: string;
  version: number;
  status: 'draft' | 'published' | 'archived';
  config: AssistantConfig;
  createdBy: string | null;
  createdAt: string;
  publishedAt: string | null;
}

const CONFIG_KEY = 'assistant';
const publishedCache = new Map<string, AssistantConfig | null>();

function cacheKey(assistant: AssistantScope): string {
  return `${assistant}:${CONFIG_KEY}`;
}

function parseConfig(value: any): AssistantConfig {
  if (!value) return { systemPrompt: '' };
  if (typeof value === 'object') return value as AssistantConfig;
  try {
    return JSON.parse(String(value));
  } catch {
    return { systemPrompt: '' };
  }
}

function toVersion(row: any): ConfigVersion {
  return {
    id: Number(row.id),
    assistant: row.assistant === 'admin' ? 'admin' : 'user',
    configKey: String(row.config_key || CONFIG_KEY),
    version: Number(row.version) || 1,
    status: row.status === 'published' ? 'published' : row.status === 'archived' ? 'archived' : 'draft',
    config: parseConfig(row.config),
    createdBy: row.created_by || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
  };
}

async function rows(sql: string, params: any[] = []): Promise<any[]> {
  const result: any = await query(sql, params);
  return Array.isArray(result) ? result : [];
}

export async function listVersions(assistant: AssistantScope): Promise<ConfigVersion[]> {
  const result = await rows(
    'SELECT * FROM ai_config_versions WHERE assistant = ? AND config_key = ? ORDER BY version DESC',
    [assistant, CONFIG_KEY]
  );
  return result.map(toVersion);
}

export async function getPublishedConfig(assistant: AssistantScope): Promise<AssistantConfig | null> {
  const key = cacheKey(assistant);
  if (publishedCache.has(key)) return publishedCache.get(key) ?? null;
  const result = await rows(
    "SELECT * FROM ai_config_versions WHERE assistant = ? AND config_key = ? AND status = 'published' ORDER BY version DESC LIMIT 1",
    [assistant, CONFIG_KEY]
  );
  const config = result[0] ? toVersion(result[0]).config : null;
  publishedCache.set(key, config);
  return config;
}

function validateConfig(assistant: AssistantScope, config: AssistantConfig): string[] {
  const issues: string[] = [];
  const prompt = String(config.systemPrompt || '');
  if (prompt.trim().length < 20) issues.push('systemPrompt must be at least 20 characters.');
  if (prompt.length > 20000) issues.push('systemPrompt must be 20000 characters or fewer.');

  if (config.quickPrompts !== undefined) {
    if (!Array.isArray(config.quickPrompts)) issues.push('quickPrompts must be an array of strings.');
    else if (config.quickPrompts.length > 8) issues.push('quickPrompts supports at most 8 entries.');
  }
  if (config.responseLength !== undefined && !['short', 'intermediate', 'long'].includes(String(config.responseLength))) {
    issues.push('responseLength must be short, intermediate or long.');
  }
  if (config.temperature !== undefined) {
    const temp = Number(config.temperature);
    if (!Number.isFinite(temp) || temp < 0 || temp > 1.5) issues.push('temperature must be between 0 and 1.5.');
  }
  if (config.maxTokens !== undefined) {
    const max = Number(config.maxTokens);
    if (!Number.isFinite(max) || max < 64 || max > 4096) issues.push('maxTokens must be between 64 and 4096.');
  }
  if (config.tools !== undefined) {
    if (!Array.isArray(config.tools)) issues.push('tools must be an array of tool names.');
    else {
      const allowedRole = assistant === 'admin' ? 'admin' : 'public';
      for (const name of config.tools) {
        const tool = getTool(String(name));
        if (!tool) issues.push(`Unknown tool "${name}".`);
        else if (tool.role === 'admin' && allowedRole !== 'admin') {
          issues.push(`Tool "${name}" is admin-only and cannot be enabled for the public assistant.`);
        }
      }
    }
  }
  return issues;
}

export async function createDraft(input: {
  assistant: AssistantScope;
  config: AssistantConfig;
  createdBy?: string | null;
}): Promise<ConfigVersion> {
  const assistant: AssistantScope = input.assistant === 'admin' ? 'admin' : 'user';
  const config = parseConfig(input.config);
  const issues = validateConfig(assistant, config);
  if (issues.length) throw new Error(`Invalid configuration: ${issues.join(' ')}`);

  const [maxRow] = await rows(
    'SELECT COALESCE(MAX(version), 0) AS maxVersion FROM ai_config_versions WHERE assistant = ? AND config_key = ?',
    [assistant, CONFIG_KEY]
  );
  const version = Number(maxRow?.maxVersion || 0) + 1;
  const result: any = await query(
    `INSERT INTO ai_config_versions (assistant, config_key, version, status, config, created_by)
     VALUES (?, ?, ?, 'draft', ?, ?)`,
    [assistant, CONFIG_KEY, version, JSON.stringify(config), input.createdBy || null]
  );
  const [fresh] = await rows('SELECT * FROM ai_config_versions WHERE id = ? LIMIT 1', [Number(result.insertId)]);
  return toVersion(fresh);
}

export async function getVersion(id: number): Promise<ConfigVersion | null> {
  const [row] = await rows('SELECT * FROM ai_config_versions WHERE id = ? LIMIT 1', [id]);
  return row ? toVersion(row) : null;
}

export async function validateVersion(id: number): Promise<{ ok: boolean; issues: string[]; version: ConfigVersion | null }> {
  const version = await getVersion(id);
  if (!version) return { ok: false, issues: ['Version not found.'], version: null };
  const issues = validateConfig(version.assistant, version.config);
  return { ok: issues.length === 0, issues, version };
}

export async function testVersion(id: number): Promise<{ ok: boolean; sample: string; error?: string }> {
  const version = await getVersion(id);
  if (!version) return { ok: false, sample: '', error: 'Version not found.' };
  const issues = validateConfig(version.assistant, version.config);
  if (issues.length) return { ok: false, sample: '', error: issues.join(' ') };

  try {
    const result = await completeText('Reply with the single word: ready', {
      system: version.config.systemPrompt,
      task: 'chat',
      maxTokens: 32,
      temperature: 0.1,
    });
    return { ok: true, sample: result.text.slice(0, 400) };
  } catch (err: any) {
    return { ok: false, sample: '', error: err?.message || 'Provider test failed.' };
  }
}

export async function publishVersion(
  id: number,
  actor?: { email?: string | null }
): Promise<ConfigVersion | null> {
  const version = await getVersion(id);
  if (!version) throw new Error('Version not found.');
  const issues = validateConfig(version.assistant, version.config);
  if (issues.length) throw new Error(`Cannot publish: ${issues.join(' ')}`);

  await query(
    "UPDATE ai_config_versions SET status = 'archived' WHERE assistant = ? AND config_key = ? AND status = 'published'",
    [version.assistant, CONFIG_KEY]
  );
  await query(
    "UPDATE ai_config_versions SET status = 'published', published_at = CURRENT_TIMESTAMP, created_by = COALESCE(created_by, ?) WHERE id = ?",
    [actor?.email || null, id]
  );
  publishedCache.set(cacheKey(version.assistant), version.config);
  const [fresh] = await rows('SELECT * FROM ai_config_versions WHERE id = ? LIMIT 1', [id]);
  return toVersion(fresh);
}

export async function rollbackTo(
  versionId: number,
  actor?: { email?: string | null }
): Promise<ConfigVersion> {
  const source = await getVersion(versionId);
  if (!source) throw new Error('Version not found.');
  const draft = await createDraft({
    assistant: source.assistant,
    config: source.config,
    createdBy: actor?.email || null,
  });
  const published = await publishVersion(draft.id, actor);
  return published || draft;
}

/** Used by the chat routes: published config wins, else the provided default. */
export async function resolveAssistantConfig(
  assistant: AssistantScope,
  fallback: AssistantConfig
): Promise<AssistantConfig> {
  try {
    const published = await getPublishedConfig(assistant);
    if (published && published.systemPrompt) return { ...fallback, ...published };
  } catch {
    // Fall through to the hardcoded default if the table is unavailable.
  }
  return fallback;
}

export { validateConfig };
