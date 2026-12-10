import {
  REPORT_RESPONSE_SCHEMA,
  StructuredReport,
} from "../types.ts";
import { ModelRouter } from "./modelRouter.ts";
import { ResearchBundle } from "./researchRouter.ts";

export class ReportOptimizer {
  private readonly modelRouter: ModelRouter;

  constructor(modelRouter: ModelRouter) {
    this.modelRouter = modelRouter;
  }

  async buildReport(
    query: string,
    research: ResearchBundle,
    lang: "en" | "fr"
  ): Promise<StructuredReport> {
    const sources: Array<{ title: string; url: string }> = [];
    const seen = new Set<string>();

    if (research.wikipedia?.found && research.wikipedia.url) {
      seen.add(research.wikipedia.url);
      sources.push({
        title: `Wikipedia · ${research.wikipedia.title}`,
        url: research.wikipedia.url,
      });
    }
    for (const r of research.searchResults) {
      if (r.url && !seen.has(r.url)) {
        seen.add(r.url);
        sources.push({ title: r.title, url: r.url });
      }
    }

    const contextBlocks = [
      research.wikipedia?.found
        ? `Wikipedia (${research.wikipedia.title}): ${research.wikipedia.extract}`
        : "",
      ...research.pageExtracts.map(
        (p) => `Source [${p.title}] (${p.url}): ${p.excerpt}`
      ),
      research.searchResults.length > 0
        ? `Search Snippets:\n${research.searchResults
            .map((s) => `- ${s.title}: ${s.snippet}`)
            .join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const prompt = [
      `Synthesize a concise, factual structured report for: "${query}".`,
      lang === "fr"
        ? "Write every field strictly in French."
        : "Write every field strictly in English.",
      "Base findings only on the collected sources below.",
      contextBlocks || "No external web excerpts available; provide a clear factual overview.",
    ].join("\n\n");

    try {
      const routed = await this.modelRouter.generateWithFallback({
        complexity: "deep",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        systemInstruction:
          "You are the JARVIS Report Optimizer. Return crisp executive JSON reports.",
        responseMimeType: "application/json",
        responseSchema: REPORT_RESPONSE_SCHEMA,
      });

      const parsed = JSON.parse(routed.text || "{}") as Partial<StructuredReport>;
      if (parsed.title && parsed.executiveSummary) {
        return {
          title: parsed.title,
          executiveSummary: parsed.executiveSummary,
          keyFindings: Array.isArray(parsed.keyFindings)
            ? parsed.keyFindings.slice(0, 6)
            : [],
          sources: sources.slice(0, 6),
          nextSteps: Array.isArray(parsed.nextSteps)
            ? parsed.nextSteps.slice(0, 4)
            : [],
          generatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // Deterministic synthesis fallback from collected research snippets
    }

    const findings: string[] = [];
    if (research.wikipedia?.found && research.wikipedia.extract) {
      findings.push(research.wikipedia.extract.slice(0, 260));
    }
    for (const s of research.searchResults.slice(0, 3)) {
      if (s.snippet) findings.push(`${s.title}: ${s.snippet}`);
    }

    return {
      title: query,
      executiveSummary:
        findings[0] ||
        (lang === "fr"
          ? `Synthèse structurée pour ${query}.`
          : `Structured synthesis for ${query}.`),
      keyFindings:
        findings.length > 0
          ? findings
          : [
              lang === "fr"
                ? "Recherche effectuée via le routeur adaptatif."
                : "Research completed via adaptive router.",
            ],
      sources: sources.slice(0, 6),
      nextSteps: [
        lang === "fr"
          ? "Ouvrir les sources citées dans le PC virtuel pour vérification approfondie."
          : "Inspect the cited sources in Virtual PC for deeper verification.",
      ],
      generatedAt: new Date().toISOString(),
    };
  }
}
