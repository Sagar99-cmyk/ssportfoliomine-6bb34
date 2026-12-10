import {
  AuditLogEntry,
  EfficiencySnapshot,
  TaskCategory,
  TaskCheckpoint,
} from "../types.ts";

export class EfficiencyMonitor {
  private totalRequests = 0;
  private modelCalls = 0;
  private cacheHits = 0;
  private semanticCacheHits = 0;
  private totalOriginalTokens = 0;
  private totalOptimizedTokens = 0;
  private totalSavedTokens = 0;
  private totalLatencyMs = 0;
  private lastLatencyMs = 0;
  private readonly modelBreakdown: Record<string, number> = {};
  private readonly auditLog: AuditLogEntry[] = [];
  private readonly checkpoints: TaskCheckpoint[] = [];

  recordExecution(params: {
    category: TaskCategory | "voice_live";
    model: string;
    provider: "gemini" | "openrouter" | "cache" | "local";
    cacheHit: boolean;
    semanticCacheHit?: boolean;
    originalTokens: number;
    optimizedTokens: number;
    savedTokens: number;
    latencyMs: number;
    status: "ok" | "blocked" | "recovered" | "error";
    summary: string;
  }): void {
    this.totalRequests += 1;
    if (params.provider === "gemini" || params.provider === "openrouter") {
      this.modelCalls += 1;
    }
    if (params.cacheHit) {
      this.cacheHits += 1;
    }
    if (params.semanticCacheHit) {
      this.semanticCacheHits += 1;
    }

    this.totalOriginalTokens += params.originalTokens;
    this.totalOptimizedTokens += params.optimizedTokens;
    this.totalSavedTokens += params.savedTokens;
    this.totalLatencyMs += params.latencyMs;
    this.lastLatencyMs = params.latencyMs;

    const modelKey = params.model || params.provider;
    this.modelBreakdown[modelKey] = (this.modelBreakdown[modelKey] ?? 0) + 1;

    this.auditLog.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      category: params.category,
      model: modelKey,
      provider: params.provider,
      cacheHit: params.cacheHit,
      savedTokens: params.savedTokens,
      latencyMs: params.latencyMs,
      status: params.status,
      summary: params.summary.slice(0, 120),
    });
    if (this.auditLog.length > 25) {
      this.auditLog.length = 25;
    }
  }

  upsertCheckpoint(
    id: string,
    taskType: string,
    stage: string,
    status: TaskCheckpoint["status"],
    detail: string
  ): void {
    const idx = this.checkpoints.findIndex((c) => c.id === id);
    const next: TaskCheckpoint = {
      id,
      taskType,
      stage,
      status,
      updatedAt: new Date().toISOString(),
      detail: detail.slice(0, 140),
    };
    if (idx >= 0) {
      this.checkpoints[idx] = next;
    } else {
      this.checkpoints.unshift(next);
      if (this.checkpoints.length > 15) {
        this.checkpoints.length = 15;
      }
    }
  }

  getSnapshot(privacyRedactions: number, memoryCount: number): EfficiencySnapshot {
    return {
      totalRequests: this.totalRequests,
      modelCalls: this.modelCalls,
      cacheHits: this.cacheHits,
      semanticCacheHits: this.semanticCacheHits,
      cacheHitRate:
        this.totalRequests > 0
          ? Math.round((this.cacheHits / this.totalRequests) * 100)
          : 0,
      totalOriginalTokens: this.totalOriginalTokens,
      totalOptimizedTokens: this.totalOptimizedTokens,
      totalSavedTokens: this.totalSavedTokens,
      avgLatencyMs:
        this.totalRequests > 0
          ? Math.round(this.totalLatencyMs / this.totalRequests)
          : 0,
      lastLatencyMs: this.lastLatencyMs,
      privacyRedactions,
      memoryCount,
      modelBreakdown: { ...this.modelBreakdown },
      recentAudit: [...this.auditLog],
      recentCheckpoints: [...this.checkpoints],
    };
  }
}
