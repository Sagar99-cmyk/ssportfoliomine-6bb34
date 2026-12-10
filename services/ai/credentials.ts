// Admin-managed provider credentials + audit trail.
//
// Security model:
//   - Secrets are encrypted at rest with AES-256-GCM.
//   - The master key never lives in the database. It is read from
//     AI_CREDENTIAL_KEY (base64/hex, 32 bytes) or, for local development, a
//     git-ignored file at data/ai-credentials.key (0600).
//   - Only masked suffixes ever leave this module. `getDecryptedKeys` is
//     server-only and used by the provider adapters.
//   - Every mutation is written to ai_audit_logs.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { query } from '../../database/connection';
import { setStoredProviderKeys } from './providers';

const ALGORITHM = 'aes-256-gcm';
const KNOWN_PROVIDERS = ['openrouter', 'gemini', 'groq', 'huggingface', 'sarvam', 'cohere'];

let cachedMasterKey: Buffer | null = null;

function resolveMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const fromEnv = process.env.AI_CREDENTIAL_KEY?.trim();
  if (fromEnv) {
    const raw = /^[0-9a-f]{64}$/i.test(fromEnv)
      ? Buffer.from(fromEnv, 'hex')
      : Buffer.from(fromEnv, 'base64');
    cachedMasterKey = raw.length === 32 ? raw : crypto.createHash('sha256').update(fromEnv).digest();
    return cachedMasterKey;
  }

  const keyFile = path.resolve(process.cwd(), 'data', 'ai-credentials.key');
  try {
    if (fs.existsSync(keyFile)) {
      const existing = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64');
      if (existing.length === 32) {
        cachedMasterKey = existing;
        return cachedMasterKey;
      }
    }
  } catch {
    // fall through and regenerate
  }

  const generated = crypto.randomBytes(32);
  try {
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, generated.toString('base64'), { mode: 0o600 });
    console.warn(
      `[Credentials] Generated a local master key at ${keyFile}. ` +
        'Set AI_CREDENTIAL_KEY in production so encrypted keys survive redeploys.'
    );
  } catch {
    console.warn('[Credentials] Could not persist a master key; database credentials will not survive a restart.');
  }
  cachedMasterKey = generated;
  return cachedMasterKey;
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, resolveMasterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string): string {
  const [version, ivB64, tagB64, dataB64] = String(payload).split('.');
  if (version !== 'v1' || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Unrecognised credential ciphertext format');
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, resolveMasterKey(), Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
}

export function fingerprint(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export function maskSecret(secret: string): string {
  const suffix = secret.slice(-4);
  return `••••${suffix}`;
}

export interface CredentialMetadata {
  id: number;
  providerId: string;
  label: string;
  maskedKey: string;
  status: 'active' | 'disabled';
  lastValidatedAt: string | null;
  lastValidationStatus: string | null;
  lastValidationError: string | null;
  lastUsedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  detail?: Record<string, unknown> | null;
  ip?: string | null;
}

function rowToMetadata(row: any): CredentialMetadata {
  return {
    id: Number(row.id),
    providerId: String(row.provider_id),
    label: String(row.label || 'default'),
    maskedKey: `••••${String(row.key_suffix || '')}`,
    status: row.status === 'disabled' ? 'disabled' : 'active',
    lastValidatedAt: row.last_validated_at ? new Date(row.last_validated_at).toISOString() : null,
    lastValidationStatus: row.last_validation_status || null,
    lastValidationError: row.last_validation_error || null,
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
    createdBy: row.created_by || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function listCredentials(providerId?: string): Promise<CredentialMetadata[]> {
  const rows: any = providerId
    ? await query('SELECT * FROM ai_provider_credentials WHERE provider_id = ? ORDER BY created_at ASC', [providerId])
    : await query('SELECT * FROM ai_provider_credentials ORDER BY provider_id ASC, created_at ASC');
  return (rows || []).map(rowToMetadata);
}

function validateKeyShape(apiKey: string): string {
  const key = String(apiKey || '').trim();
  if (key.length < 8) throw new Error('API key is too short.');
  if (key.length > 4096) throw new Error('API key is too long.');
  if (/\s/.test(key)) throw new Error('API key must not contain whitespace.');
  return key;
}

export async function addCredential(input: {
  providerId: string;
  label?: string;
  apiKey: string;
  actorEmail?: string | null;
  ip?: string | null;
}): Promise<CredentialMetadata> {
  const providerId = String(input.providerId || '').trim().toLowerCase();
  if (!KNOWN_PROVIDERS.includes(providerId)) {
    throw new Error(`Unsupported provider "${providerId}".`);
  }
  const apiKey = validateKeyShape(input.apiKey);
  const label = String(input.label || 'default').slice(0, 120);
  const suffix = apiKey.slice(-4);

  await query(
    `INSERT INTO ai_provider_credentials
       (provider_id, label, encrypted_key, key_fingerprint, key_suffix, status, created_by)
     VALUES (?, ?, ?, ?, ?, 'active', ?)
     ON DUPLICATE KEY UPDATE
       label = VALUES(label),
       encrypted_key = VALUES(encrypted_key),
       key_suffix = VALUES(key_suffix),
       status = 'active',
       updated_at = CURRENT_TIMESTAMP`,
    [providerId, label, encryptSecret(apiKey), fingerprint(apiKey), suffix, input.actorEmail || null]
  );

  await audit({
    actorEmail: input.actorEmail,
    action: 'credential.add',
    resourceType: 'ai_provider_credential',
    resourceId: providerId,
    detail: { providerId, label, maskedKey: `••••${suffix}` },
    ip: input.ip,
  });
  await refreshStoredKeyCache();

  const rows: any = await query(
    'SELECT * FROM ai_provider_credentials WHERE provider_id = ? AND key_fingerprint = ? LIMIT 1',
    [providerId, fingerprint(apiKey)]
  );
  if (!rows?.[0]) throw new Error('Credential saved but could not be reloaded.');
  return rowToMetadata(rows[0]);
}

export async function setCredentialStatus(
  id: number,
  status: 'active' | 'disabled',
  actor?: { email?: string | null; ip?: string | null }
): Promise<CredentialMetadata | null> {
  await query('UPDATE ai_provider_credentials SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, id]);
  await audit({
    actorEmail: actor?.email,
    action: status === 'active' ? 'credential.enable' : 'credential.disable',
    resourceType: 'ai_provider_credential',
    resourceId: id,
    ip: actor?.ip,
  });
  await refreshStoredKeyCache();
  const rows: any = await query('SELECT * FROM ai_provider_credentials WHERE id = ? LIMIT 1', [id]);
  return rows?.[0] ? rowToMetadata(rows[0]) : null;
}

export async function rotateCredential(
  id: number,
  apiKey: string,
  actor?: { email?: string | null; ip?: string | null }
): Promise<CredentialMetadata | null> {
  const key = validateKeyShape(apiKey);
  await query(
    `UPDATE ai_provider_credentials
       SET encrypted_key = ?, key_fingerprint = ?, key_suffix = ?, status = 'active',
           last_validation_status = NULL, last_validation_error = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [encryptSecret(key), fingerprint(key), key.slice(-4), id]
  );
  await audit({
    actorEmail: actor?.email,
    action: 'credential.rotate',
    resourceType: 'ai_provider_credential',
    resourceId: id,
    detail: { maskedKey: maskSecret(key) },
    ip: actor?.ip,
  });
  await refreshStoredKeyCache();
  const rows: any = await query('SELECT * FROM ai_provider_credentials WHERE id = ? LIMIT 1', [id]);
  return rows?.[0] ? rowToMetadata(rows[0]) : null;
}

export async function deleteCredential(
  id: number,
  actor?: { email?: string | null; ip?: string | null }
): Promise<boolean> {
  const rows: any = await query('SELECT provider_id FROM ai_provider_credentials WHERE id = ? LIMIT 1', [id]);
  const providerId = rows?.[0]?.provider_id || null;
  await query('DELETE FROM ai_provider_credentials WHERE id = ?', [id]);
  await audit({
    actorEmail: actor?.email,
    action: 'credential.delete',
    resourceType: 'ai_provider_credential',
    resourceId: id,
    detail: { providerId },
    ip: actor?.ip,
  });
  await refreshStoredKeyCache();
  return true;
}

async function checkKey(providerId: string, apiKey: string): Promise<{ ok: boolean; status: number; detail: string }> {
  const timed = (url: string, init: RequestInit) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(12000) });

  try {
    if (providerId === 'gemini') {
      const res = await timed(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { method: 'GET' }
      );
      return { ok: res.ok, status: res.status, detail: res.ok ? 'Key accepted by Gemini' : (await res.text()).slice(0, 300) };
    }
    if (providerId === 'openrouter') {
      const res = await timed('https://openrouter.ai/api/v1/key', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return { ok: res.ok, status: res.status, detail: res.ok ? 'Key accepted by OpenRouter' : (await res.text()).slice(0, 300) };
    }
    if (providerId === 'groq') {
      const res = await timed('https://api.groq.com/openai/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return { ok: res.ok, status: res.status, detail: res.ok ? 'Key accepted by Groq' : (await res.text()).slice(0, 300) };
    }
    if (providerId === 'huggingface') {
      const res = await timed('https://huggingface.co/api/whoami-v2', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return { ok: res.ok, status: res.status, detail: res.ok ? 'Token accepted by Hugging Face' : (await res.text()).slice(0, 300) };
    }
    if (providerId === 'cohere') {
      const res = await timed('https://api.cohere.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return { ok: res.ok, status: res.status, detail: res.ok ? 'Key accepted by Cohere' : (await res.text()).slice(0, 300) };
    }
    if (providerId === 'sarvam') {
      // Sarvam has no free key-introspection endpoint; validate shape only.
      return { ok: true, status: 0, detail: 'Format validated (Sarvam exposes no free key-check endpoint)' };
    }
    return { ok: false, status: 0, detail: 'No validator for this provider' };
  } catch (err) {
    return { ok: false, status: 0, detail: err instanceof Error ? err.message : String(err) };
  }
}

export async function validateCredential(
  id: number,
  actor?: { email?: string | null; ip?: string | null }
): Promise<{ ok: boolean; status: number; detail: string; credential: CredentialMetadata | null }> {
  const rows: any = await query('SELECT * FROM ai_provider_credentials WHERE id = ? LIMIT 1', [id]);
  const row = rows?.[0];
  if (!row) throw new Error('Credential not found');

  let result: { ok: boolean; status: number; detail: string };
  try {
    result = await checkKey(String(row.provider_id), decryptSecret(String(row.encrypted_key)));
  } catch (err) {
    result = { ok: false, status: 0, detail: err instanceof Error ? err.message : String(err) };
  }

  await query(
    `UPDATE ai_provider_credentials
       SET last_validated_at = CURRENT_TIMESTAMP,
           last_validation_status = ?,
           last_validation_error = ?
     WHERE id = ?`,
    [result.ok ? 'ok' : 'failed', result.ok ? null : result.detail.slice(0, 1000), id]
  );
  await audit({
    actorEmail: actor?.email,
    action: 'credential.validate',
    resourceType: 'ai_provider_credential',
    resourceId: id,
    detail: { ok: result.ok, status: result.status },
    ip: actor?.ip,
  });

  const fresh: any = await query('SELECT * FROM ai_provider_credentials WHERE id = ? LIMIT 1', [id]);
  return { ...result, credential: fresh?.[0] ? rowToMetadata(fresh[0]) : null };
}

/** Decrypted, active keys for one provider (server-only). */
export async function getDecryptedKeys(providerId: string): Promise<string[]> {
  const rows: any = await query(
    "SELECT encrypted_key FROM ai_provider_credentials WHERE provider_id = ? AND status = 'active' ORDER BY created_at ASC",
    [providerId]
  );
  const keys: string[] = [];
  for (const row of rows || []) {
    try {
      keys.push(decryptSecret(String(row.encrypted_key)));
    } catch (err) {
      console.warn(`[Credentials] Could not decrypt a ${providerId} key:`, err instanceof Error ? err.message : err);
    }
  }
  return keys;
}

/** Rebuild the in-memory key cache from active DB credentials. */
export async function refreshStoredKeyCache(): Promise<void> {
  try {
    for (const providerId of KNOWN_PROVIDERS) setStoredProviderKeys(providerId, []);
    const rows: any = await query(
      "SELECT provider_id, encrypted_key FROM ai_provider_credentials WHERE status = 'active' ORDER BY created_at ASC"
    );
    const grouped = new Map<string, string[]>();
    for (const row of rows || []) {
      try {
        const providerId = String(row.provider_id);
        const list = grouped.get(providerId) || [];
        list.push(decryptSecret(String(row.encrypted_key)));
        grouped.set(providerId, list);
      } catch {
        // A poisoned row must not break the rest of the pool.
      }
    }
    for (const [providerId, keys] of grouped.entries()) setStoredProviderKeys(providerId, keys);
  } catch (err) {
    console.warn('[Credentials] Could not load stored keys:', err instanceof Error ? err.message : err);
  }
}

export async function audit(event: AuditEvent): Promise<void> {
  try {
    await query(
      `INSERT INTO ai_audit_logs (actor_email, action, resource_type, resource_id, detail, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        event.actorEmail || null,
        event.action,
        event.resourceType,
        event.resourceId === undefined || event.resourceId === null ? null : String(event.resourceId),
        event.detail ? JSON.stringify(event.detail) : null,
        event.ip || null,
      ]
    );
  } catch {
    // Audit must never break the primary operation.
  }
}

export async function listAudit(limit = 100): Promise<any[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows: any = await query(
    'SELECT id, actor_email, action, resource_type, resource_id, detail, ip_address, created_at FROM ai_audit_logs ORDER BY id DESC LIMIT ?',
    [safeLimit]
  );
  return (rows || []).map((row: any) => ({
    id: Number(row.id),
    actorEmail: row.actor_email || null,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id || null,
    detail: typeof row.detail === 'string' ? safeJson(row.detail) : row.detail,
    ip: row.ip_address || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  }));
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
