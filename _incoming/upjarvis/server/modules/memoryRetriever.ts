import fs from "fs";
import path from "path";
import { MemorySnippet } from "../types.ts";

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9àâäéèêëïîôöùûüç\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "what",
  "when",
  "where",
  "how",
  "jarvis",
  "please",
  "les",
  "des",
  "pour",
  "avec",
  "dans",
  "que",
  "qui",
  "est",
]);

export class MemoryRetriever {
  private readonly storePath: string;
  private memories: MemorySnippet[] = [];

  constructor(dataDir = path.resolve(process.cwd(), "data")) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.storePath = path.resolve(dataDir, "jarvis_memories.json");
    if (!this.storePath.startsWith(dataDir + path.sep)) {
      throw new Error("Invalid memory storage path.");
    }
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, "utf-8"));
        if (Array.isArray(parsed)) {
          this.memories = parsed as MemorySnippet[];
        }
      }
    } catch {
      this.memories = [];
    }
  }

  private persist(): void {
    try {
      fs.writeFileSync(
        this.storePath,
        JSON.stringify(this.memories.slice(-80), null, 2),
        "utf-8"
      );
    } catch {
      // Non-fatal persistence error
    }
  }

  rememberFact(title: string, content: string, source: "note" | "session" = "session"): void {
    const cleanTitle = title.trim().slice(0, 80);
    const cleanContent = content.trim().slice(0, 320);
    if (!cleanTitle || !cleanContent) return;

    const existingIdx = this.memories.findIndex(
      (m) => m.title.toLowerCase() === cleanTitle.toLowerCase()
    );
    const entry: MemorySnippet = {
      id: existingIdx >= 0 ? this.memories[existingIdx].id : `mem-${Date.now()}`,
      title: cleanTitle,
      content: cleanContent,
      source,
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      this.memories[existingIdx] = entry;
    } else {
      this.memories.push(entry);
    }

    if (this.memories.length > 80) {
      this.memories = this.memories.slice(-80);
    }
    this.persist();
  }

  retrieveRelevant(
    query: string,
    externalNotes: Array<{ title: string; content: string; updatedAt?: string }> = [],
    maxResults = 3
  ): MemorySnippet[] {
    const queryTerms = tokenize(query).filter((t) => !STOP_WORDS.has(t));
    if (queryTerms.length === 0) return [];

    const combined: MemorySnippet[] = [
      ...this.memories,
      ...externalNotes.slice(0, 20).map((n, idx) => ({
        id: `ext-note-${idx}`,
        title: n.title,
        content: n.content.slice(0, 300),
        source: "note" as const,
        updatedAt: n.updatedAt || new Date().toISOString(),
      })),
    ];

    const scored = combined
      .map((item) => {
        const hayTerms = new Set(tokenize(`${item.title} ${item.content}`));
        let matches = 0;
        for (const qt of queryTerms) {
          if (hayTerms.has(qt)) matches += 1;
        }
        return { item, matches };
      })
      .filter((entry) => entry.matches > 0)
      .sort((a, b) => b.matches - a.matches);

    const unique: MemorySnippet[] = [];
    const seen = new Set<string>();
    for (const s of scored) {
      const key = `${s.item.title.toLowerCase()}::${s.item.content.slice(0, 60).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(s.item);
      if (unique.length >= maxResults) break;
    }
    return unique;
  }

  count(): number {
    return this.memories.length;
  }
}
