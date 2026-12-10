// Knowledge engine: versioned sources → chunks → embeddings → retrieval.
//
// Embeddings are optional. If no embedding provider is reachable the engine
// falls back to a deterministic lexical score, so retrieval never breaks the
// chat path. Nothing here trusts the model: text is chunked and indexed on the
// server, and only retrieved snippets are injected into prompts.

import crypto from 'crypto';
import { query } from '../../database/connection';
import { getProviderKeys } from './providers';
import { QuotaError, isQuotaOrAuthError, withKeyRotation } from './keyPool';

const MAX_SOURCE_CHARS = 400_000;
const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 120;
const MAX_CHUNKS = 400;

export interface KnowledgeSource {
  id: number;
  title: string;
  sourceType: string;
  sourceRef: string | null;
  version: number;
  contentHash: string;
  chunkCount: number;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeHit {
  sourceId: number;
  title: string;
  sourceRef: string | null;
  chunkIndex: number;
  content: string;
  score: number;
}

const sha256 = (text: string) => crypto.createHash('sha256').update(text).digest('hex');

export function chunkText(text: string): string[] {
  const clean = String(text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length && chunks.length < MAX_CHUNKS) {
    let end = Math.min(start + CHUNK_SIZE, clean.length);
    if (end < clean.length) {
      // Prefer a paragraph or sentence boundary near the end of the window.
      const window = clean.slice(start, end);
      const boundary = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('. '), window.lastIndexOf('\n'));
      if (boundary > CHUNK_SIZE * 0.5) end = start + boundary + 1;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks;
}

export async function embedText(text: string): Promise<number[] | null> {
  const keys = getProviderKeys('gemini');
  if (!keys.length) return null;

  try {
    const vector = await withKeyRotation('gemini', keys, async (key) => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: { parts: [{ text: String(text).slice(0, 8000) }] } }),
          signal: AbortSignal.timeout(20000),
        }
      );
      const raw = await res.text();
      if (!res.ok) {
        if (isQuotaOrAuthError(res.status, raw)) {
          throw new QuotaError(`Embedding HTTP ${res.status}`, res.status, raw);
        }
        if (res.status === 404) return null; // model unavailable on this account
        throw new Error(`Embedding HTTP ${res.status}: ${raw.slice(0, 200)}`);
      }
      const data: any = JSON.parse(raw);
      const values = data?.embedding?.values;
      return Array.isArray(values) ? values.map(Number) : null;
    });
    return vector || null;
  } catch {
    return null;
  }
}

function parseEmbedding(value: any): number[] | null {
  if (!value) return null;
  if (Array.isArray(value)) return value.map(Number);
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed.map(Number) : null;
  } catch {
    return null;
  }
}

function cosine(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function normalize(text: string): string[] {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2);
}

function lexicalScore(queryTerms: string[], content: string): number {
  const haystack = normalize(content);
  if (!haystack.length) return 0;
  const set = new Set(haystack);
  let hits = 0;
  for (const term of queryTerms) if (set.has(term)) hits++;
  return queryTerms.length ? hits / queryTerms.length : 0;
}

async function rows(sql: string, params: any[] = []): Promise<any[]> {
  const result: any = await query(sql, params);
  return Array.isArray(result) ? result : [];
}

function toSource(row: any): KnowledgeSource {
  return {
    id: Number(row.id),
    title: String(row.title),
    sourceType: String(row.source_type || 'text'),
    sourceRef: row.source_ref || null,
    version: Number(row.version) || 1,
    contentHash: String(row.content_hash),
    chunkCount: Number(row.chunk_count) || 0,
    status: row.status === 'archived' ? 'archived' : 'active',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function listSources(): Promise<KnowledgeSource[]> {
  const result = await rows('SELECT * FROM ai_knowledge_sources ORDER BY updated_at DESC');
  return result.map(toSource);
}

export async function getStats(): Promise<{ sources: number; activeSources: number; chunks: number; embeddedChunks: number }> {
  const [sourceRow] = await rows(
    'SELECT COUNT(*) AS total, SUM(status = \'active\') AS active FROM ai_knowledge_sources'
  );
  const [chunkRow] = await rows(
    'SELECT COUNT(*) AS total, SUM(embedding IS NOT NULL) AS embedded FROM ai_knowledge_chunks'
  );
  return {
    sources: Number(sourceRow?.total || 0),
    activeSources: Number(sourceRow?.active || 0),
    chunks: Number(chunkRow?.total || 0),
    embeddedChunks: Number(chunkRow?.embedded || 0),
  };
}

export interface IngestInput {
  title: string;
  content: string;
  sourceType?: string;
  sourceRef?: string | null;
  createdBy?: string | null;
}

export async function ingestSource(input: IngestInput): Promise<{
  source: KnowledgeSource;
  unchanged: boolean;
  chunksCreated: number;
  embedded: boolean;
}> {
  const title = String(input.title || '').trim().slice(0, 220);
  const content = String(input.content || '').trim().slice(0, MAX_SOURCE_CHARS);
  if (!title) throw new Error('Source title is required.');
  if (!content) throw new Error('Source content is required.');

  const sourceRef = input.sourceRef ? String(input.sourceRef).slice(0, 255) : null;
  const hash = sha256(content);

  if (sourceRef) {
    const existing = await rows(
      "SELECT * FROM ai_knowledge_sources WHERE source_ref = ? AND status = 'active' ORDER BY version DESC LIMIT 1",
      [sourceRef]
    );
    if (existing[0] && String(existing[0].content_hash) === hash) {
      return { source: toSource(existing[0]), unchanged: true, chunksCreated: 0, embedded: false };
    }
  }

  const versionRows = sourceRef
    ? await rows('SELECT COALESCE(MAX(version), 0) AS maxVersion FROM ai_knowledge_sources WHERE source_ref = ?', [sourceRef])
    : [{ maxVersion: 0 }];
  const version = Number(versionRows[0]?.maxVersion || 0) + 1;

  if (sourceRef) {
    await query("UPDATE ai_knowledge_sources SET status = 'archived' WHERE source_ref = ?", [sourceRef]);
  }

  const insert: any = await query(
    `INSERT INTO ai_knowledge_sources (title, source_type, source_ref, version, content, content_hash, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
    [title, input.sourceType || 'text', sourceRef, version, content, hash, input.createdBy || null]
  );
  const sourceId = Number(insert.insertId);

  const chunks = chunkText(content);
  let embeddedCount = 0;
  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const embedding = await embedText(chunk);
    if (embedding) embeddedCount++;
    await query(
      `INSERT INTO ai_knowledge_chunks (source_id, chunk_index, content, content_hash, token_estimate, embedding)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [sourceId, index, chunk, sha256(chunk), Math.ceil(chunk.length / 4), embedding ? JSON.stringify(embedding) : null]
    );
  }

  await query('UPDATE ai_knowledge_sources SET chunk_count = ? WHERE id = ?', [chunks.length, sourceId]);

  const [fresh] = await rows('SELECT * FROM ai_knowledge_sources WHERE id = ? LIMIT 1', [sourceId]);
  return {
    source: toSource(fresh),
    unchanged: false,
    chunksCreated: chunks.length,
    embedded: embeddedCount > 0,
  };
}

export async function deleteSource(id: number): Promise<boolean> {
  const result: any = await query('DELETE FROM ai_knowledge_sources WHERE id = ?', [id]);
  return Number(result?.affectedRows) > 0;
}

export async function reindexSource(id: number): Promise<{ chunksCreated: number; embedded: boolean }> {
  const [source] = await rows('SELECT * FROM ai_knowledge_sources WHERE id = ? LIMIT 1', [id]);
  if (!source) throw new Error('Source not found');
  const chunks = chunkText(String(source.content));
  await query('DELETE FROM ai_knowledge_chunks WHERE source_id = ?', [id]);
  let embeddedCount = 0;
  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const embedding = await embedText(chunk);
    if (embedding) embeddedCount++;
    await query(
      `INSERT INTO ai_knowledge_chunks (source_id, chunk_index, content, content_hash, token_estimate, embedding)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, index, chunk, sha256(chunk), Math.ceil(chunk.length / 4), embedding ? JSON.stringify(embedding) : null]
    );
  }
  await query('UPDATE ai_knowledge_sources SET chunk_count = ? WHERE id = ?', [chunks.length, id]);
  return { chunksCreated: chunks.length, embedded: embeddedCount > 0 };
}

export async function searchKnowledge(search: string, limit = 6): Promise<KnowledgeHit[]> {
  const queryText = String(search || '').trim();
  if (!queryText) return [];
  const safeLimit = Math.min(Math.max(limit, 1), 20);

  const chunks = await rows(
    `SELECT c.id, c.source_id, c.chunk_index, c.content, c.embedding, s.title, s.source_ref
       FROM ai_knowledge_chunks c
       JOIN ai_knowledge_sources s ON s.id = c.source_id
      WHERE s.status = 'active'
      ORDER BY c.id DESC
      LIMIT 800`
  );
  if (!chunks.length) return [];

  const queryEmbedding = await embedText(queryText);
  const terms = normalize(queryText);

  const scored = chunks
    .map((chunk) => {
      const embedding = parseEmbedding(chunk.embedding);
      const semantic = queryEmbedding && embedding ? cosine(queryEmbedding, embedding) : 0;
      const lexical = lexicalScore(terms, `${chunk.title} ${chunk.content}`);
      const score = queryEmbedding && embedding ? semantic * 0.8 + lexical * 0.2 : lexical;
      return { chunk, score };
    })
    .filter((item) => item.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, safeLimit);

  return scored.map(({ chunk, score }) => ({
    sourceId: Number(chunk.source_id),
    title: String(chunk.title),
    sourceRef: chunk.source_ref || null,
    chunkIndex: Number(chunk.chunk_index),
    content: String(chunk.content),
    score: Number(score.toFixed(4)),
  }));
}

export async function buildKnowledgeContext(search: string): Promise<string> {
  try {
    const hits = await searchKnowledge(search, 5);
    if (!hits.length) return '';
    return [
      'KNOWLEDGE BASE EXCERPTS (cite the source title when you use them; do not invent beyond them):',
      ...hits.map((hit, index) => `[${index + 1}] ${hit.title} — ${hit.content.slice(0, 900)}`),
    ].join('\n\n');
  } catch {
    return '';
  }
}
