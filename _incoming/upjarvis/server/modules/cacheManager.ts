interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const UNSAFE_CACHE_INTENT_REGEX =
  /\b(today|now|current|latest|price|stock|weather|news|score|time|date|my|mine|me|note|remind|schedule|open|click|play|pause|screenshot|shutdown|restart|sleep|aujourd'hui|maintenant|météo|prix|actualité|heure|date|mon|ma|mes|moi|rappelle|planifie)\b/i;

export class CacheManager {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries: number;
  private hits = 0;
  private semanticHits = 0;
  private misses = 0;

  constructor(maxEntries = 120) {
    this.maxEntries = maxEntries;
  }

  static makeKey(namespace: string, ...parts: string[]): string {
    const norm = parts
      .map((p) => p.toLowerCase().replace(/\s+/g, " ").trim())
      .join("::");
    return `${namespace}::${norm}`;
  }

  static normalizeSemanticQuery(query: string): string {
    return query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\b(please|kindly|could you|can you|tell me|what is|explain|define|hey|jarvis|s'il te plait|peux-tu|dis-moi|qu'est-ce que)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  static isSafeForSemanticCache(category: string, query: string): boolean {
    if (
      category === "time_date" ||
      category === "schedule" ||
      category === "note" ||
      category === "media" ||
      category === "screenshot" ||
      category === "system_command" ||
      category === "browser_automation"
    ) {
      return false;
    }
    return !UNSAFE_CACHE_INTENT_REGEX.test(query);
  }

  get<T>(key: string, isSemantic = false): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    if (isSemantic) {
      this.semanticHits += 1;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = 5 * 60 * 1000): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }

  stats() {
    return {
      size: this.store.size,
      hits: this.hits,
      semanticHits: this.semanticHits,
      misses: this.misses,
    };
  }
}
