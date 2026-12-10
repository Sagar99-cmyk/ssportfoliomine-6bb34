import { cleanAssistantText, SpeechMetadata } from './emotionEngine';

export interface ChatActionSummary {
  ok: boolean;
  label: string;
}

export interface ChatSessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  providerName?: string;
  model?: string;
  actionResults?: ChatActionSummary[];
  /** Internal delivery metadata. Never rendered as part of the visible message. */
  speech?: SpeechMetadata | null;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatSessionMessage[];
}

export interface SessionGroup {
  key: 'today' | 'yesterday' | 'previous-7' | 'previous-30' | 'older';
  label: string;
  sessions: ChatSession[];
}

export const SESSIONS_STORAGE_KEY = 'admin_jarvis_chat_sessions_v3';
export const ACTIVE_SESSION_STORAGE_KEY = 'admin_jarvis_active_session_v3';
const LEGACY_CHAT_KEY = 'admin_jarvis_chat_history_v2';
const LEGACY_MIGRATION_KEY = 'admin_jarvis_chat_migrated_v3';

const DAY_MS = 24 * 60 * 60 * 1000;

export function makeId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {
    // ignore
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function deriveSessionTitle(text: string): string {
  const cleaned = cleanAssistantText(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New conversation';
  const sentence = cleaned.split(/(?<=[.!?])\s/)[0] || cleaned;
  const trimmed = sentence.length > 52 ? `${sentence.slice(0, 49).trim()}…` : sentence;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function createSession(title?: string): ChatSession {
  const timestamp = nowIso();
  return {
    id: makeId('session'),
    title: title || 'New conversation',
    createdAt: timestamp,
    updatedAt: timestamp,
    messages: [],
  };
}

export function createMessage(
  role: 'user' | 'assistant',
  content: string,
  extras: Partial<Omit<ChatSessionMessage, 'id' | 'role' | 'content' | 'createdAt'>> = {}
): ChatSessionMessage {
  return {
    id: makeId(role),
    role,
    content: role === 'assistant' ? cleanAssistantText(content) : content.trim(),
    createdAt: nowIso(),
    ...extras,
  };
}

function normalizeMessage(raw: unknown): ChatSessionMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (source.role !== 'user' && source.role !== 'assistant') return null;
  if (typeof source.content !== 'string') return null;

  const rawDate = typeof source.createdAt === 'string' ? source.createdAt : '';
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const createdAt =
    parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : nowIso();

  return {
    id: typeof source.id === 'string' ? source.id : makeId(source.role),
    role: source.role,
    content: source.role === 'assistant' ? cleanAssistantText(source.content) : source.content,
    createdAt,
    providerName: typeof source.providerName === 'string' ? source.providerName : undefined,
    model: typeof source.model === 'string' ? source.model : undefined,
    actionResults: Array.isArray(source.actionResults)
      ? (source.actionResults as ChatActionSummary[]).filter(
          (entry) => entry && typeof entry.label === 'string'
        )
      : undefined,
    speech: source.speech && typeof source.speech === 'object' ? (source.speech as SpeechMetadata) : null,
  };
}

function normalizeSession(raw: unknown): ChatSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const messages = Array.isArray(source.messages)
    ? (source.messages.map(normalizeMessage).filter(Boolean) as ChatSessionMessage[])
    : [];
  if (!messages.length && typeof source.title !== 'string') return null;

  const createdAt =
    typeof source.createdAt === 'string' && !Number.isNaN(new Date(source.createdAt).getTime())
      ? source.createdAt
      : messages[0]?.createdAt || nowIso();
  const updatedAt =
    typeof source.updatedAt === 'string' && !Number.isNaN(new Date(source.updatedAt).getTime())
      ? source.updatedAt
      : messages[messages.length - 1]?.createdAt || createdAt;

  return {
    id: typeof source.id === 'string' ? source.id : makeId('session'),
    title:
      typeof source.title === 'string' && source.title.trim()
        ? source.title.trim().slice(0, 90)
        : deriveSessionTitle(messages.find((m) => m.role === 'user')?.content || 'New conversation'),
    createdAt,
    updatedAt,
    messages,
  };
}

function migrateLegacyTranscript(): ChatSession[] {
  try {
    if (localStorage.getItem(LEGACY_MIGRATION_KEY)) return [];
    const raw = localStorage.getItem(LEGACY_CHAT_KEY);
    localStorage.setItem(LEGACY_MIGRATION_KEY, '1');
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const messages: ChatSessionMessage[] = parsed
      .map((item: Record<string, unknown>, index: number) => {
        const role = item?.role;
        const content = item?.content;
        if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) {
          return null;
        }
        const createdAt = new Date(Date.now() - (parsed.length - index) * 60_000).toISOString();
        return {
          id: typeof item.id === 'string' ? `legacy-${item.id}` : makeId(role),
          role,
          content: role === 'assistant' ? cleanAssistantText(content) : content,
          createdAt,
          providerName: typeof item.providerName === 'string' ? item.providerName : undefined,
          model: typeof item.model === 'string' ? item.model : undefined,
          speech: item.speech && typeof item.speech === 'object' ? (item.speech as SpeechMetadata) : null,
        } as ChatSessionMessage;
      })
      .filter(Boolean) as ChatSessionMessage[];

    if (!messages.length) return [];

    const session = createSession(deriveSessionTitle(messages.find((m) => m.role === 'user')?.content || ''));
    session.messages = messages;
    session.createdAt = messages[0].createdAt;
    session.updatedAt = messages[messages.length - 1].createdAt;
    return [session];
  } catch {
    return [];
  }
}

export function loadSessions(): ChatSession[] {
  try {
    const migrated = migrateLegacyTranscript();
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const sessions = Array.isArray(parsed)
      ? (parsed.map(normalizeSession).filter(Boolean) as ChatSession[])
      : [];
    const merged = [...migrated, ...sessions.filter((s) => !migrated.some((m) => m.id === s.id))];
    return merged.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export function saveSessions(sessions: ChatSession[]): void {
  try {
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Storage may be full or disabled. The in-memory session still works.
  }
}

export function loadActiveSessionId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function pruneSessions(sessions: ChatSession[], retentionDays: number): ChatSession[] {
  if (!retentionDays || retentionDays <= 0) return sessions;
  const cutoff = Date.now() - retentionDays * DAY_MS;
  return sessions.filter((session) => new Date(session.updatedAt).getTime() >= cutoff);
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function calendarDayDiff(iso: string, reference = new Date()): number {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 99999;
  return Math.round((startOfDay(reference) - startOfDay(date)) / DAY_MS);
}

export function groupSessions(sessions: ChatSession[]): SessionGroup[] {
  const buckets: Record<SessionGroup['key'], ChatSession[]> = {
    today: [],
    yesterday: [],
    'previous-7': [],
    'previous-30': [],
    older: [],
  };

  const sorted = [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  for (const session of sorted) {
    const diff = calendarDayDiff(session.updatedAt);
    if (diff <= 0) buckets.today.push(session);
    else if (diff === 1) buckets.yesterday.push(session);
    else if (diff <= 7) buckets['previous-7'].push(session);
    else if (diff <= 30) buckets['previous-30'].push(session);
    else buckets.older.push(session);
  }

  const labels: Record<SessionGroup['key'], string> = {
    today: 'Today',
    yesterday: 'Yesterday',
    'previous-7': 'Previous 7 days',
    'previous-30': 'Previous 30 days',
    older: 'Older',
  };

  return (Object.keys(buckets) as SessionGroup['key'][])
    .map((key) => ({ key, label: labels[key], sessions: buckets[key] }))
    .filter((group) => group.sessions.length > 0);
}

export function searchSessions(sessions: ChatSession[], query: string): ChatSession[] {
  const q = query.trim().toLowerCase();
  if (!q) return sessions;
  return sessions.filter((session) => {
    if (session.title.toLowerCase().includes(q)) return true;
    return session.messages.some((message) => message.content.toLowerCase().includes(q));
  });
}

export function latestUserPreview(session: ChatSession): string {
  const latest = [...session.messages].reverse().find((message) => message.role === 'user');
  if (!latest) return 'No messages yet';
  const text = latest.content.replace(/\s+/g, ' ').trim();
  return text.length > 74 ? `${text.slice(0, 71)}…` : text;
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatLongDate(date = new Date()): string {
  return date
    .toLocaleDateString(undefined, { day: '2-digit', month: 'long', year: 'numeric' })
    .toUpperCase();
}

export function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatSessionStamp(iso: string): string {
  const diff = calendarDayDiff(iso);
  if (diff <= 0) return formatClock(iso);
  if (diff === 1) return `Yesterday, ${formatClock(iso)}`;
  return `${formatSessionDate(iso)}, ${formatClock(iso)}`;
}

export function exportSessionsAsJson(sessions: ChatSession[]): string {
  return JSON.stringify(
    {
      exportedAt: nowIso(),
      version: 3,
      sessions,
    },
    null,
    2
  );
}

export function downloadSessions(sessions: ChatSession[]): void {
  const blob = new Blob([exportSessionsAsJson(sessions)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `jarvis-chat-history-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const WELCOME_TEXT =
  'Hey Sagar, JARVIS is online and synced with your MySQL database. Talk or type naturally, and I will keep your portfolio updated.';
