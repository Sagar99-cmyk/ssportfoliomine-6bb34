import { HandoffStep } from "../types.ts";

export class HandoffManager {
  private readonly steps: HandoffStep[] = [];

  record(from: string, to: string, reason: string, ok = true): void {
    this.steps.push({
      from,
      to,
      reason,
      timestamp: new Date().toISOString(),
      ok,
    });
  }

  async transfer<T>(
    from: string,
    to: string,
    reason: string,
    fn: () => Promise<T>,
    fallback?: () => Promise<T>
  ): Promise<{ value: T; recovered: boolean }> {
    try {
      const value = await fn();
      this.record(from, to, reason, true);
      return { value, recovered: false };
    } catch (err) {
      this.record(
        from,
        to,
        `${reason} (failed: ${err instanceof Error ? err.message : "error"})`,
        false
      );
      if (fallback) {
        const value = await fallback();
        this.record(to, `${to}:Fallback`, "Fallback handoff succeeded", true);
        return { value, recovered: true };
      }
      throw err;
    }
  }

  getTrace(): HandoffStep[] {
    return [...this.steps];
  }
}
