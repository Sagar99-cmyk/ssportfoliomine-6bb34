import { ComplexityTier, MemorySnippet, OptimizedContext } from "../types.ts";

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export class TokenOptimizer {
  optimizeHistory(
    history: Array<{ role: "user" | "model"; text: string }>,
    complexity: ComplexityTier
  ): OptimizedContext {
    const cleanTurns = history.map((t) => ({
      role: t.role,
      text: cleanText(t.text),
    }));

    const originalTokens = cleanTurns.reduce(
      (sum, t) => sum + estimateTokens(t.text),
      0
    );

    // Keep fewer turns verbatim for simple commands, more for deep research
    const verbatimWindow = complexity === "simple" ? 3 : complexity === "standard" ? 5 : 6;
    const recent = cleanTurns.slice(-verbatimWindow);
    const older = cleanTurns.slice(0, Math.max(0, cleanTurns.length - verbatimWindow));

    let summaryNote: string | undefined;
    if (older.length > 0) {
      const condensed = older
        .slice(-4)
        .map((t) => `${t.role === "user" ? "U" : "A"}: ${t.text.slice(0, 90)}`)
        .join(" | ");
      summaryNote = `Earlier context summary: ${condensed}`;
    }

    const optimizedTokens =
      recent.reduce((sum, t) => sum + estimateTokens(t.text), 0) +
      (summaryNote ? estimateTokens(summaryNote) : 0);

    return {
      history: recent,
      summaryNote,
      originalTokens,
      optimizedTokens,
      savedTokens: Math.max(0, originalTokens - optimizedTokens),
    };
  }

  buildResponseDirective(complexity: ComplexityTier): string {
    if (complexity === "simple") {
      return "Response budget: concise and direct (1-2 sentences, zero filler).";
    }
    if (complexity === "standard") {
      return "Response budget: balanced clarity (2-4 crisp sentences or short bullets).";
    }
    return "Response budget: structured synthesis with verified citations.";
  }

  formatMemoryContext(memories: MemorySnippet[]): string | undefined {
    if (memories.length === 0) return undefined;
    const lines = memories.map(
      (m) => `- ${m.title}: ${this.trimContextText(m.content, 160)}`
    );
    return `Relevant saved memory:\n${lines.join("\n")}`;
  }

  trimContextText(text: string, maxChars = 1600): string {
    const normalized = cleanText(text);
    if (normalized.length <= maxChars) return normalized;
    return `${normalized.slice(0, maxChars - 3)}...`;
  }
}
