// Server-side multi-key pool with quota-aware failover ("N-1" rotation).
//
// Nothing here ever exposes a key to the browser. Keys are discovered from
// environment variables, ordered, cooled down when a provider reports
// quota/auth exhaustion, and remembered (persisted in MySQL when available)
// so a key that ran out isn't hammered again before switching.
//
// Key discovery for base name B (e.g. INWORLD_API_KEY):
//   - B               (e.g. INWORLD_API_KEY=...)
//   - B_1 .. B_16     (e.g. INWORLD_API_KEY_1=..., INWORLD_API_KEY_2=...)
//   - BS              (comma/space separated list, e.g. INWORLD_API_KEYS=a,b,c)
//   - explicitly passed extras
// Original keys are never removed; numbered keys are added alongside.

import { query } from '../../database/connection';

interface KeyState {
  cooldownUntil: number;
  lastReason?: string;
  failures: number;
}

const DEFAULT_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12h for quota/auth
const TRANSIENT_COOLDOWN_MS = 60 * 1000; // 1m for transient
const mem = new Map<string, KeyState>();
const rotationCursor = new Map<string, number>();
let loaded = false;
const SETTING_KEY = 'ai_key_pool';

function memKey(provider: string, key: string): string {
  // Don't store raw secrets in memory map keys beyond what env already holds.
  return `${provider}::${hashKey(key)}`;
}

function hashKey(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function collectKeys(base: string, extras: string[] = []): string[] {
  const out: string[] = [];
  const push = (v?: string | null) => {
    const s = (v || '').trim();
    if (s && !out.includes(s)) out.push(s);
  };
  for (const e of extras) push(e);
  // comma / space separated multi list: BASE + 'S'
  const list = (process.env[`${base}S`] || '').split(/[,\s]+/);
  for (const item of list) push(item);
  push(process.env[base]);
  for (let i = 1; i <= 16; i++) push(process.env[`${base}_${i}`]);
  return out;
}

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const rows: any = await query('SELECT setting_value FROM ai_server_settings WHERE setting_key = ? LIMIT 1', [SETTING_KEY]);
    const raw = rows?.[0]?.setting_value;
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        mem.set(k, { cooldownUntil: Number((v as any)?.cooldownUntil) || 0, failures: Number((v as any)?.failures) || 0, lastReason: (v as any)?.lastReason });
      }
    }
  } catch {
    // persistence optional
  }
}

async function persist(): Promise<void> {
  try {
    const obj: Record<string, KeyState> = {};
    for (const [k, v] of mem.entries()) obj[k] = v;
    await query(
      `INSERT INTO ai_server_settings (setting_key, setting_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
      [SETTING_KEY, JSON.stringify(obj)]
    );
  } catch {
    // best-effort
  }
}

function isCooled(state?: KeyState): boolean {
  return Boolean(state && state.cooldownUntil > Date.now());
}

/** Ordered available keys; cooled-down keys moved to the end; last key kept as N-1 backup. */
export async function availableKeys(provider: string, keys: string[]): Promise<string[]> {
  await ensureLoaded();
  const active: string[] = [];
  const cooled: string[] = [];
  for (const key of keys) {
    if (isCooled(mem.get(memKey(provider, key)))) cooled.push(key);
    else active.push(key);
  }
  // Round-robin the healthy keys so one key is not hammered into quota while
  // others sit idle. The last healthy key is always kept as the N-1 backup.
  if (active.length > 1) {
    const offset = (rotationCursor.get(provider) || 0) % active.length;
    rotationCursor.set(provider, offset + 1);
    return [...active.slice(offset), ...active.slice(0, offset), ...cooled];
  }
  return [...active, ...cooled];
}

export function isQuotaOrAuthError(status: number, body: string): boolean {
  const b = body.toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    status === 402 ||
    /quota|rate.?limit|exhaust|insufficient|credit|no credits|unauthor|invalid.?key|key.*not exist|disabled/.test(b)
  );
}

export async function markExhausted(provider: string, key: string, reason: string, ms = DEFAULT_COOLDOWN_MS): Promise<void> {
  const id = memKey(provider, key);
  const prev = mem.get(id) || { cooldownUntil: 0, failures: 0 };
  mem.set(id, { cooldownUntil: Date.now() + ms, lastReason: reason.slice(0, 200), failures: prev.failures + 1 });
  await persist();
}

export async function markOk(provider: string, key: string): Promise<void> {
  const id = memKey(provider, key);
  if (mem.has(id)) {
    mem.set(id, { cooldownUntil: 0, failures: mem.get(id)!.failures });
    await persist();
  }
}

/** Snapshot for admin (never returns raw secrets). */
export async function keyPoolStats(): Promise<Record<string, { total: number; cooling: number; ready: number }>> {
  await ensureLoaded();
  return { pool: { total: mem.size, cooling: Array.from(mem.values()).filter((v) => isCooled(v)).length, ready: Array.from(mem.values()).filter((v) => !isCooled(v)).length } };
}

/**
 * Try each key in order. `fn(key)` should THROW `QuotaError`/mark via callback
 * OR return a sentinel. We treat `null` return as failure and continue; on
 * quota/auth we cool the key down. Returns first non-null result or null.
 */
export class QuotaError extends Error {
  status: number;
  body: string;
  retryAfterMs: number | null;
  constructor(message: string, status = 429, body = '', retryAfterMs: number | null = null) {
    super(message);
    this.status = status;
    this.body = body;
    this.retryAfterMs = retryAfterMs;
  }
}

export async function withKeyRotation<T>(
  provider: string,
  keys: string[],
  fn: (key: string) => Promise<T | null>
): Promise<T | null> {
  const ordered = await availableKeys(provider, keys);
  if (!ordered.length) return null;
  for (const key of ordered) {
    try {
      const result = await fn(key);
      if (result !== null && result !== undefined) {
        await markOk(provider, key);
        return result;
      }
      // null => transient failure; cool briefly and try next
      await markExhausted(provider, key, 'no result', TRANSIENT_COOLDOWN_MS);
    } catch (err) {
      if (err instanceof QuotaError) {
        await markExhausted(provider, key, err.message, err.retryAfterMs ?? DEFAULT_COOLDOWN_MS);
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        if (isQuotaOrAuthError(0, msg)) await markExhausted(provider, key, msg, DEFAULT_COOLDOWN_MS);
        else await markExhausted(provider, key, msg, TRANSIENT_COOLDOWN_MS);
      }
    }
  }
  return null;
}
