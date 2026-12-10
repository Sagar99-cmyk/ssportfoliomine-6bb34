export type LanguageMode = "auto" | "en" | "fr";
export type VoiceMode = "gemini" | "browser" | "muted";
export type VoicePersona = "Charon" | "Fenrir" | "Kore" | "Puck" | "Zephyr";
export type ActiveTab = "chat" | "live" | "virtual" | "notes" | "media" | "desktop";

export interface WikipediaActionPayload {
  found: boolean;
  title: string;
  description?: string;
  extract: string;
  url: string;
  thumbnail?: string | null;
  lang?: "en" | "fr";
}

export interface SaveNotePayload {
  title: string;
  content: string;
}

export interface OpenWebsitePayload {
  siteName: string;
  url: string;
}

export interface ControlMusicPayload {
  action: "play" | "pause" | "next" | "previous";
  trackHint?: string;
}

export interface TakeScreenshotPayload {
  label: string;
}

export interface SystemCommandPayload {
  command: "shutdown" | "restart" | "sleep";
  linuxCmd: string;
  winCmd: string;
}

export interface VirtualSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface VirtualPageLink {
  title: string;
  url: string;
  sensitive: boolean;
}

export interface VirtualPageData {
  kind: "search" | "webpage";
  url: string;
  title: string;
  query?: string;
  results?: VirtualSearchResult[];
  headings?: string[];
  paragraphs?: string[];
  links?: VirtualPageLink[];
  hasForms?: boolean;
  summaryText?: string;
}

export interface VirtualComputerActionPayload {
  mode: "search" | "open_url";
  target: string;
  pageData: VirtualPageData;
}

export interface VirtualActivityEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
}

export interface StructuredReportPayload {
  title: string;
  executiveSummary: string;
  keyFindings: string[];
  sources: Array<{ title: string; url: string }>;
  nextSteps: string[];
  generatedAt: string;
  proofId?: string;
}

export interface ScheduledTaskPayload {
  id: string;
  title: string;
  dueAtIso: string;
  dueLocalLabel: string;
  timezone: string;
  language: "en" | "fr";
  status: "scheduled" | "completed" | "cancelled";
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

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  language: "en" | "fr";
  actions?: JarvisAction[];
  screenshotUrl?: string;
  error?: boolean;
  requiresConfirmation?: boolean;
  pendingCommand?: string;
  confirmationHandled?: boolean;
}

export interface JarvisNote {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  source: "voice" | "manual";
}

export interface ScreenshotCapture {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: string;
  width: number;
  height: number;
}

export interface AudioTrack {
  id: string;
  title: string;
  artist: string;
  durationSeconds: number;
  kind: "synth" | "local";
  url?: string;
  frequencies?: number[];
}

export interface EfficiencyAuditItem {
  id: string;
  timestamp: string;
  category: string;
  model: string;
  provider: string;
  cacheHit: boolean;
  savedTokens: number;
  latencyMs: number;
  status: "ok" | "blocked" | "recovered" | "error";
  summary: string;
}

export interface EfficiencyCheckpointItem {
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
  recentAudit: EfficiencyAuditItem[];
  recentCheckpoints: EfficiencyCheckpointItem[];
}
