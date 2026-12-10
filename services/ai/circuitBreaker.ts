// Per-provider circuit breaker.
//
// Closed → N consecutive failures → Open (cooldown) → Half-open probe →
// Closed on success, Open again with a longer cooldown on failure.
//
// The breaker is process-local on purpose: it is a fast-fail guard, not a
// source of truth. Provider health is still persisted in ai_provider_configs.

interface BreakerState {
  failures: number;
  openedUntil: number;
  openCount: number;
  lastError?: string;
  lastFailureAt: number;
  lastSuccessAt: number;
}

export type BreakerStatus = 'closed' | 'open' | 'half-open';

const FAILURE_THRESHOLD = 3;
const BASE_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 10 * 60 * 1000;

const breakers = new Map<string, BreakerState>();

function stateOf(providerId: string): BreakerState {
  const existing = breakers.get(providerId);
  if (existing) return existing;
  const fresh: BreakerState = { failures: 0, openedUntil: 0, openCount: 0, lastFailureAt: 0, lastSuccessAt: 0 };
  breakers.set(providerId, fresh);
  return fresh;
}

export function getBreakerStatus(providerId: string): BreakerStatus {
  const state = stateOf(providerId);
  if (state.openedUntil > Date.now()) return 'open';
  if (state.openedUntil > 0) return 'half-open';
  return 'closed';
}

export function isCircuitOpen(providerId: string): boolean {
  return getBreakerStatus(providerId) === 'open';
}

export function recordSuccess(providerId: string): void {
  const state = stateOf(providerId);
  state.failures = 0;
  state.openedUntil = 0;
  state.openCount = 0;
  state.lastError = undefined;
  state.lastSuccessAt = Date.now();
}

export function recordFailure(providerId: string, message: string): void {
  const state = stateOf(providerId);
  state.failures += 1;
  state.lastError = String(message || '').slice(0, 300);
  state.lastFailureAt = Date.now();
  if (state.failures >= FAILURE_THRESHOLD) {
    const cooldown = Math.min(BASE_COOLDOWN_MS * 2 ** state.openCount, MAX_COOLDOWN_MS);
    state.openedUntil = Date.now() + cooldown;
    state.openCount += 1;
  }
}

export function resetBreaker(providerId: string): void {
  breakers.delete(providerId);
}

export interface BreakerSnapshot {
  providerId: string;
  status: BreakerStatus;
  failures: number;
  retryInMs: number;
  lastError: string | null;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
}

export function getBreakerSnapshot(): BreakerSnapshot[] {
  return Array.from(breakers.entries()).map(([providerId, state]) => {
    const status = getBreakerStatus(providerId);
    return {
      providerId,
      status,
      failures: state.failures,
      retryInMs: Math.max(0, state.openedUntil - Date.now()),
      lastError: state.lastError || null,
      lastFailureAt: state.lastFailureAt ? new Date(state.lastFailureAt).toISOString() : null,
      lastSuccessAt: state.lastSuccessAt ? new Date(state.lastSuccessAt).toISOString() : null,
    };
  });
}
