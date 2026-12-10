import { ResearchStrategy, WebPageSnapshot, WebSearchResult } from "../types.ts";
import { AdaptiveBrowser } from "./adaptiveBrowser.ts";
import { CacheManager } from "./cacheManager.ts";
import { TokenOptimizer } from "./tokenOptimizer.ts";

export interface ResearchBundle {
  strategy: ResearchStrategy;
  query: string;
  wikipedia?: {
    found: boolean;
    title: string;
    description?: string;
    extract: string;
    url: string;
    thumbnail?: string | null;
    lang: "en" | "fr";
  };
  searchResults: WebSearchResult[];
  pageExtracts: Array<{ title: string; url: string; excerpt: string }>;
  cacheHit: boolean;
}

export class ResearchRouter {
  private readonly browser: AdaptiveBrowser;
  private readonly cache: CacheManager;
  private readonly optimizer: TokenOptimizer;

  constructor(
    browser: AdaptiveBrowser,
    cache: CacheManager,
    optimizer: TokenOptimizer
  ) {
    this.browser = browser;
    this.cache = cache;
    this.optimizer = optimizer;
  }

  async fetchWikipediaSummary(query: string, lang: "en" | "fr") {
    const safeLang: "en" | "fr" = lang === "fr" ? "fr" : "en";
    const cacheKey = CacheManager.makeKey("wiki", safeLang, query);
    const cached = this.cache.get<ResearchBundle["wikipedia"]>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true };
    }

    const headers = {
      "User-Agent": "JarvisVoiceAssistant/1.0 (https://localhost)",
      Accept: "application/json",
    };

    try {
      const searchUrl = `https://${safeLang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        query
      )}&limit=1&namespace=0&format=json`;
      const searchRes = await fetch(searchUrl, { headers });
      let resolvedTitle = query;

      if (searchRes.ok) {
        const searchData = (await searchRes.json()) as [string, string[], string[], string[]];
        if (Array.isArray(searchData?.[1]) && searchData[1].length > 0) {
          resolvedTitle = searchData[1][0];
        }
      }

      const summaryUrl = `https://${safeLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        resolvedTitle.replace(/\s+/g, "_")
      )}`;
      const summaryRes = await fetch(summaryUrl, { headers });

      if (!summaryRes.ok) {
        return {
          data: {
            found: false,
            title: query,
            extract: `No Wikipedia article found for "${query}" in ${safeLang.toUpperCase()}.`,
            url: `https://${safeLang}.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(query)}`,
            lang: safeLang,
          },
          cacheHit: false,
        };
      }

      const data = (await summaryRes.json()) as {
        title?: string;
        description?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
        thumbnail?: { source?: string };
      };

      const result = {
        found: true,
        title: data.title ?? resolvedTitle,
        description: data.description ?? "",
        extract: data.extract ?? "",
        url:
          data.content_urls?.desktop?.page ??
          `https://${safeLang}.wikipedia.org/wiki/${encodeURIComponent(resolvedTitle)}`,
        thumbnail: data.thumbnail?.source ?? null,
        lang: safeLang,
      };
      this.cache.set(cacheKey, result, 10 * 60_000);
      return { data: result, cacheHit: false };
    } catch (err) {
      return {
        data: {
          found: false,
          title: query,
          extract: `Wikipedia lookup failed: ${err instanceof Error ? err.message : "Network error"}`,
          url: `https://${safeLang}.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(query)}`,
          lang: safeLang,
        },
        cacheHit: false,
      };
    }
  }

  async executeResearch(
    query: string,
    strategy: ResearchStrategy,
    lang: "en" | "fr"
  ): Promise<ResearchBundle> {
    if (strategy === "none") {
      return {
        strategy,
        query,
        searchResults: [],
        pageExtracts: [],
        cacheHit: false,
      };
    }

    if (strategy === "quick_lookup") {
      const [wikiRes, webRes] = await Promise.all([
        this.fetchWikipediaSummary(query, lang),
        this.browser.searchPublicWeb(query),
      ]);
      return {
        strategy,
        query,
        wikipedia: wikiRes.data,
        searchResults: webRes.data.results.slice(0, 4),
        pageExtracts: [],
        cacheHit: wikiRes.cacheHit || webRes.cacheHit,
      };
    }

    // Deep research: search + fetch top 3 distinct public sources concurrently
    const [wikiRes, webRes] = await Promise.all([
      this.fetchWikipediaSummary(query, lang),
      this.browser.searchPublicWeb(query),
    ]);

    const topTargets = webRes.data.results.slice(0, 3);
    const settledPages = await Promise.allSettled(
      topTargets.map((r) => this.browser.fetchPublicWebpage(r.url))
    );

    const pageExtracts: Array<{ title: string; url: string; excerpt: string }> = [];
    let anyPageCacheHit = false;

    for (const settled of settledPages) {
      if (settled.status === "fulfilled") {
        const snap: WebPageSnapshot = settled.value.data;
        if (settled.value.cacheHit) anyPageCacheHit = true;
        if (snap.summaryText) {
          pageExtracts.push({
            title: snap.title,
            url: snap.url,
            excerpt: this.optimizer.trimContextText(snap.summaryText, 950),
          });
        }
      }
    }

    return {
      strategy: "deep_research",
      query,
      wikipedia: wikiRes.data,
      searchResults: webRes.data.results.slice(0, 6),
      pageExtracts,
      cacheHit: wikiRes.cacheHit || webRes.cacheHit || anyPageCacheHit,
    };
  }
}
