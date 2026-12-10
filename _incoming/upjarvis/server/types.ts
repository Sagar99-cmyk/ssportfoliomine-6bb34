import { Type } from "@google/genai";

export type TaskCategory =
  | "chat"
  | "time_date"
  | "schedule"
  | "quick_lookup"
  | "deep_research"
  | "browser_automation"
  | "note"
  | "media"
  | "screenshot"
  | "system_command"
  | "report";

export type ComplexityTier = "simple" | "standard" | "deep";
export type ResearchStrategy = "none" | "quick_lookup" | "deep_research";

export interface InputRouteResult {
  category: TaskCategory;
  complexity: ComplexityTier;
  language: "en" | "fr";
  requiresBrowser: boolean;
  requiresResearch: ResearchStrategy;
  extractedQuery: string;
  extractedUrl?: string;
  permissionSensitive: boolean;
  permissionReason?: string;
}

export interface OptimizedContext {
  history: Array<{ role: "user" | "model"; text: string }>;
  summaryNote?: string;
  originalTokens: number;
  optimizedTokens: number;
  savedTokens: number;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebPageSnapshot {
  kind: "webpage";
  url: string;
  title: string;
  headings: string[];
  paragraphs: string[];
  links: Array<{ title: string; url: string; sensitive: boolean }>;
  hasForms: boolean;
  summaryText: string;
}

export interface WebSearchSnapshot {
  kind: "search";
  url: string;
  title: string;
  query: string;
  results: WebSearchResult[];
}

export interface StructuredReport {
  title: string;
  executiveSummary: string;
  keyFindings: string[];
  sources: Array<{ title: string; url: string }>;
  nextSteps: string[];
  generatedAt: string;
  proofId?: string;
}

export interface ScheduledTaskItem {
  id: string;
  title: string;
  dueAtIso: string;
  dueLocalLabel: string;
  timezone: string;
  language: "en" | "fr";
  status: "scheduled" | "completed" | "cancelled";
  createdAt: string;
}

export interface HandoffStep {
  from: string;
  to: string;
  reason: string;
  timestamp: string;
  ok: boolean;
}

export interface UsageMetrics {
  provider: "gemini" | "openrouter" | "cache" | "local";
  model: string;
  thinkingLevel: string;
  cacheHit: boolean;
  originalTokens: number;
  optimizedTokens: number;
  savedTokens: number;
  latencyMs: number;
}

export interface ProofReceipt {
  id: string;
  timestamp: string;
  category: TaskCategory;
  query: string;
  summary: string;
  references: Array<{ title: string; url: string }>;
  handoffs: HandoffStep[];
  permissionChecked: boolean;
  permissionNote?: string;
  recoveryUsed: boolean;
  recoveryNote?: string;
  usage: UsageMetrics;
  report?: StructuredReport;
}

export interface JarvisAction {
  type:
    | "wikipedia"
    | "save_note"
    | "open_website"
    | "control_music"
    | "take_screenshot"
    | "system_command"
    | "virtual_computer"
    | "report"
    | "schedule";
  payload: Record<string, unknown>;
}

export const REPORT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    executiveSummary: { type: Type.STRING },
    keyFindings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    nextSteps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["title", "executiveSummary", "keyFindings", "nextSteps"],
};

export interface MemorySnippet {
  id: string;
  title: string;
  content: string;
  source: "note" | "session";
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  category: TaskCategory | "voice_live";
  model: string;
  provider: "gemini" | "openrouter" | "cache" | "local";
  cacheHit: boolean;
  savedTokens: number;
  latencyMs: number;
  status: "ok" | "blocked" | "recovered" | "error";
  summary: string;
}

export interface TaskCheckpoint {
  id: string;
  taskType: string;
  stage: string;
  status: "running" | "completed" | "recovered" | "failed";
  updatedAt: string;
  detail: string;
}

export interface EfficiencySnapshot {
  totalRequests: number;
  modelCalls: number;
  cacheHits: number;
  semanticCacheHits: number;
  cacheHitRate: number;
  totalOriginalTokens: number;
  totalOptimizedTokens: number;
  totalSavedTokens: number;
  avgLatencyMs: number;
  lastLatencyMs: number;
  privacyRedactions: number;
  memoryCount: number;
  modelBreakdown: Record<string, number>;
  recentAudit: AuditLogEntry[];
  recentCheckpoints: TaskCheckpoint[];
}

