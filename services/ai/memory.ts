import { query } from '../../database/connection';
import { completeText } from './router';

export type MemoryType = 'personal' | 'preference' | 'professional' | 'project' | 'conversation' | 'decision';
export type MemoryScope = 'public' | 'admin';

export interface MemoryRecord {
  id: number;
  memoryType: MemoryType;
  scope: MemoryScope;
  title: string;
  content: string;
  source?: string;
  confidence: number;
  tags: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const MAX_MEMORY_LENGTH = 1200;

function parseJson(value: any): any {
  if (value == null) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

function toRecord(row: any): MemoryRecord {
  const tags = parseJson(row.tags);
  return {
    id: Number(row.id),
    memoryType: row.memory_type,
    scope: row.scope === 'public' ? 'public' : 'admin',
    title: row.title,
    content: row.content,
    source: row.source || undefined,
    confidence: Number(row.confidence) || 0.7,
    tags: Array.isArray(tags) ? tags.map(String) : [],
    isActive: Boolean(row.is_active),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function listMemories(
  options: { type?: string; search?: string; limit?: number; scope?: MemoryScope } = {}
): Promise<MemoryRecord[]> {
  const limit = Math.min(Math.max(options.limit || 100, 1), 500);
  const params: any[] = [];
  const where: string[] = [];
  if (options.scope) {
    where.push('scope = ?');
    params.push(options.scope);
  }
  if (options.type) {
    where.push('memory_type = ?');
    params.push(options.type);
  }
  if (options.search) {
    where.push('(title LIKE ? OR content LIKE ? OR source LIKE ?)');
    const like = `%${options.search}%`;
    params.push(like, like, like);
  }
  params.push(limit);
  const rows: any = await query(
    `SELECT * FROM ai_memories ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY updated_at DESC LIMIT ?`,
    params
  );
  return (rows || []).map(toRecord);
}

export async function getMemory(id: number): Promise<MemoryRecord | null> {
  const rows: any = await query('SELECT * FROM ai_memories WHERE id = ? LIMIT 1', [id]);
  return rows?.[0] ? toRecord(rows[0]) : null;
}

export async function createMemory(input: {
  memoryType?: MemoryType;
  scope?: MemoryScope;
  title: string;
  content: string;
  source?: string;
  confidence?: number;
  tags?: string[];
}): Promise<MemoryRecord> {
  const title = String(input.title || '').trim().slice(0, 220);
  const content = String(input.content || '').trim().slice(0, MAX_MEMORY_LENGTH);
  if (!title || !content) throw new Error('Memory title and content are required.');
  const scope: MemoryScope = input.scope === 'public' ? 'public' : 'admin';
  const existing = await findSimilarMemory(title, content, scope);
  if (existing) {
    await query(
      `UPDATE ai_memories SET content=?, confidence=GREATEST(confidence, ?), source=COALESCE(?, source),
       tags=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
      [content, input.confidence ?? 0.75, input.source || null, JSON.stringify(input.tags || []), existing.id]
    );
    return (await getMemory(existing.id))!;
  }
  const result: any = await query(
    `INSERT INTO ai_memories (memory_type, scope, title, content, source, confidence, tags)
     VALUES (?,?,?,?,?,?,?)`,
    [
      input.memoryType || 'personal',
      scope,
      title,
      content,
      input.source || 'conversation',
      Math.min(0.99, Math.max(0.2, input.confidence ?? 0.75)),
      JSON.stringify(input.tags || []),
    ]
  );
  return (await getMemory(Number(result.insertId)))!;
}

export async function updateMemory(
  id: number,
  patch: Partial<{
    memoryType: MemoryType;
    title: string;
    content: string;
    source: string;
    confidence: number;
    tags: string[];
    isActive: boolean;
  }>
): Promise<MemoryRecord | null> {
  const current = await getMemory(id);
  if (!current) return null;
  await query(
    `UPDATE ai_memories SET memory_type=?, title=?, content=?, source=?, confidence=?, tags=?, is_active=?, updated_at=CURRENT_TIMESTAMP
     WHERE id=?`,
    [
      patch.memoryType ?? current.memoryType,
      String(patch.title ?? current.title).slice(0, 220),
      String(patch.content ?? current.content).slice(0, MAX_MEMORY_LENGTH),
      patch.source ?? current.source ?? null,
      Math.min(0.99, Math.max(0.2, patch.confidence ?? current.confidence)),
      JSON.stringify(patch.tags ?? current.tags),
      (patch.isActive ?? current.isActive) ? 1 : 0,
      id,
    ]
  );
  return getMemory(id);
}

export async function deleteMemory(id: number): Promise<boolean> {
  const result: any = await query('DELETE FROM ai_memories WHERE id = ?', [id]);
  return Number(result?.affectedRows) > 0;
}

export async function clearMemories(type?: string): Promise<number> {
  const result: any = type
    ? await query('DELETE FROM ai_memories WHERE memory_type = ?', [type])
    : await query('DELETE FROM ai_memories');
  return Number(result?.affectedRows) || 0;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

async function findSimilarMemory(title: string, content: string, scope: MemoryScope): Promise<MemoryRecord | null> {
  const all = await listMemories({ limit: 500, scope });
  const targetTitle = normalize(title);
  const targetContent = normalize(content);
  return (
    all.find((m) => {
      if (normalize(m.title) === targetTitle) return true;
      const a = new Set(targetContent.split(' ').filter((w) => w.length > 3));
      const b = new Set(normalize(m.content).split(' ').filter((w) => w.length > 3));
      if (!a.size || !b.size) return false;
      let overlap = 0;
      for (const word of a) if (b.has(word)) overlap++;
      return overlap / Math.min(a.size, b.size) > 0.75;
    }) || null
  );
}

/**
 * Lexical retrieval with recency/confidence weighting. Embeddings can be added
 * later without changing callers; this stays deterministic and offline-safe.
 */
export async function searchMemories(
  search: string,
  limit = 6,
  scope: MemoryScope = 'admin'
): Promise<MemoryRecord[]> {
  const terms = normalize(search).split(' ').filter((t) => t.length > 2);
  const all = await listMemories({ limit: 500, scope });
  if (!terms.length) return all.slice(0, limit);
  const scored = all
    .map((m) => {
      const haystack = normalize(`${m.title} ${m.content} ${m.tags.join(' ')} ${m.memoryType}`);
      let score = 0;
      for (const term of terms) {
        if (haystack.includes(term)) score += 1;
        if (normalize(m.title).includes(term)) score += 1.5;
      }
      score += m.confidence * 0.5;
      const ageDays = (Date.now() - new Date(m.updatedAt).getTime()) / 86_400_000;
      score += Math.max(0, 1 - ageDays / 365) * 0.4;
      return { m, score };
    })
    .filter((x) => x.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored.map((x) => x.m);
}

export async function buildMemoryContext(search: string, scope: MemoryScope = 'admin'): Promise<string> {
  try {
    const memories = await searchMemories(search, 6, scope);
    if (!memories.length) return '';
    return [
      'Long-term memory (only use if relevant; do not invent beyond these records):',
      ...memories.map((m) => `- [${m.memoryType}] ${m.title}: ${m.content}`),
    ].join('\n');
  } catch {
    return '';
  }
}

function heuristicMemories(userMessage: string, assistantMessage: string) {
  const text = userMessage.trim();
  const candidates: Array<{ memoryType: MemoryType; title: string; content: string; confidence: number; tags: string[] }> = [];
  const patterns: Array<{ type: MemoryType; re: RegExp; title: string; tag: string }> = [
    { type: 'preference', re: /\b(i prefer|i like|i don'?t like|always use|never use|my preference)\b/i, title: 'User preference', tag: 'preference' },
    { type: 'professional', re: /\b(i (am|work as|study)|my (role|degree|college|job|company)|i graduated|i completed)\b/i, title: 'Professional detail', tag: 'career' },
    { type: 'project', re: /\b(my project|i built|i am building|i'?m building|i created|i developed)\b/i, title: 'Project detail', tag: 'project' },
    { type: 'decision', re: /\b(we decided|i decided|let'?s use|we will use|final decision)\b/i, title: 'Decision', tag: 'decision' },
  ];
  for (const p of patterns) {
    if (p.re.test(text) && text.length >= 12 && text.length <= 500) {
      candidates.push({
        memoryType: p.type,
        title: `${p.title}: ${text.slice(0, 70)}`,
        content: text,
        confidence: 0.68,
        tags: [p.tag],
      });
    }
  }
  if (!candidates.length && /remember (that|this)/i.test(text)) {
    candidates.push({
      memoryType: 'personal',
      title: `Remembered: ${text.replace(/remember (that|this)/i, '').trim().slice(0, 60)}`,
      content: text,
      confidence: 0.72,
      tags: ['explicit'],
    });
  }
  return candidates;
}

export async function extractMemories(input: {
  userMessage: string;
  assistantMessage?: string;
  source?: string;
  scope?: MemoryScope;
}): Promise<MemoryRecord[]> {
  const userMessage = String(input.userMessage || '').slice(0, 2000);
  if (!userMessage.trim()) return [];
  const scope: MemoryScope = input.scope === 'public' ? 'public' : 'admin';

  const heuristic = heuristicMemories(userMessage, input.assistantMessage || '');
  if (heuristic.length) {
    const saved: MemoryRecord[] = [];
    for (const item of heuristic) {
      try {
        saved.push(await createMemory({ ...item, scope, source: input.source || 'conversation' }));
      } catch {
        // Skip malformed memory rather than blocking the conversation.
      }
    }
    return saved;
  }

  if (userMessage.length < 40) return [];

  try {
    const result = await completeText(
      `Extract durable memories from the USER message below. A durable memory is a stable fact, preference, project detail, professional detail or decision that would help in future conversations. Ignore greetings, temporary tasks, one-off questions, secrets, API keys, passwords and anything the user did not state as true.

Return ONLY JSON: {"memories":[{"type":"personal|preference|professional|project|decision","title":"short title","content":"one factual sentence","confidence":0.0-1.0,"tags":["tag"]}]}
Use an empty array when nothing is worth remembering.

USER: ${userMessage}`,
      { task: 'reasoning', maxTokens: 500, temperature: 0.1 }
    );
    const raw = result.text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed?.memories) ? parsed.memories.slice(0, 4) : [];
    const allowed = new Set(['personal', 'preference', 'professional', 'project', 'decision']);
    const saved: MemoryRecord[] = [];
    for (const item of items) {
      if (!item?.title || !item?.content) continue;
      if (String(item.content).length > MAX_MEMORY_LENGTH) continue;
      saved.push(
        await createMemory({
          memoryType: allowed.has(String(item.type)) ? (String(item.type) as MemoryType) : 'personal',
          title: String(item.title),
          content: String(item.content),
          confidence: Number(item.confidence) || 0.7,
          tags: Array.isArray(item.tags) ? item.tags.map(String).slice(0, 6) : [],
          source: input.source || 'conversation',
          scope,
        })
      );
    }
    return saved;
  } catch {
    return [];
  }
}

export async function getMemoryStats(): Promise<{ total: number; active: number; byType: Record<string, number> }> {
  try {
    const rows: any = await query(
      `SELECT memory_type, COUNT(*) AS total, SUM(is_active) AS active FROM ai_memories GROUP BY memory_type`
    );
    const byType: Record<string, number> = {};
    let total = 0;
    let active = 0;
    for (const row of rows || []) {
      byType[row.memory_type] = Number(row.total) || 0;
      total += Number(row.total) || 0;
      active += Number(row.active) || 0;
    }
    return { total, active, byType };
  } catch {
    return { total: 0, active: 0, byType: {} };
  }
}

export async function exportMemories(): Promise<MemoryRecord[]> {
  return listMemories({ limit: 500 });
}

export async function importMemories(records: any[]): Promise<number> {
  let count = 0;
  for (const record of Array.isArray(records) ? records.slice(0, 500) : []) {
    if (!record?.title || !record?.content) continue;
    await createMemory({
      memoryType: record.memoryType || record.type || 'personal',
      title: String(record.title),
      content: String(record.content),
      source: record.source || 'import',
      confidence: Number(record.confidence) || 0.7,
      tags: Array.isArray(record.tags) ? record.tags.map(String) : [],
    });
    count++;
  }
  return count;
}
