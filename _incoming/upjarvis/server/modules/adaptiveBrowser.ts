import { WebPageSnapshot, WebSearchResult, WebSearchSnapshot } from "../types.ts";
import { CacheManager } from "./cacheManager.ts";

const BLOCKED_HOST_REGEX =
  /^(localhost|127\.|0\.0\.0\.0|169\.254\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|::1|.*\.local|.*\.internal)$/i;

const SENSITIVE_ACTION_REGEX =
  /\b(login|sign in|checkout|buy|purchase|delete|download|\.exe|\.msi|\.ps1|\.bat)\b/i;

export class AdaptiveBrowser {
  private readonly cache: CacheManager;

  constructor(cache: CacheManager) {
    this.cache = cache;
  }

  validatePublicUrl(rawUrl: string): string {
    const cleaned = rawUrl.trim();
    if (!cleaned) {
      throw new Error("Empty URL provided.");
    }
    const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(?!\d+(?:[/?#]|$))/);
    if (
      schemeMatch &&
      schemeMatch[1].toLowerCase() !== "http" &&
      schemeMatch[1].toLowerCase() !== "https"
    ) {
      throw new Error("Only HTTP and HTTPS URLs are permitted.");
    }
    const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Only HTTP and HTTPS URLs are permitted.");
    }
    if (BLOCKED_HOST_REGEX.test(parsed.hostname)) {
      throw new Error(`Blocked restricted host: ${parsed.hostname}`);
    }
    return parsed.toString();
  }

  checkActionPermission(actionHint: string): { allowed: boolean; warning?: string } {
    if (SENSITIVE_ACTION_REGEX.test(actionHint)) {
      return {
        allowed: false,
        warning: `Sensitive browser target (${actionHint}) requires explicit user confirmation before execution.`,
      };
    }
    return { allowed: true };
  }

  private decodeHtmlEntities(input: string): string {
    return input
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
  }

  private stripTags(html: string): string {
    return this.decodeHtmlEntities(
      html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    );
  }

  async fetchPublicWebpage(rawUrl: string): Promise<{ data: WebPageSnapshot; cacheHit: boolean }> {
    const safeUrl = this.validatePublicUrl(rawUrl);
    const cacheKey = CacheManager.makeKey("webpage", safeUrl);
    const cached = this.cache.get<WebPageSnapshot>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(safeUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
        },
        signal: controller.signal,
      });

      const finalUrl = this.validatePublicUrl(res.url || safeUrl);
      const html = await res.text();
      const cleanedHtml = html
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, "");

      const titleMatch = cleanedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? this.stripTags(titleMatch[1]) : finalUrl;

      const headings: string[] = [];
      const headingRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
      let hm: RegExpExecArray | null;
      while ((hm = headingRegex.exec(cleanedHtml)) !== null && headings.length < 10) {
        const txt = this.stripTags(hm[1]);
        if (txt.length > 2) headings.push(txt);
      }

      const paragraphs: string[] = [];
      const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
      let pm: RegExpExecArray | null;
      while ((pm = pRegex.exec(cleanedHtml)) !== null && paragraphs.length < 12) {
        const txt = this.stripTags(pm[1]);
        if (txt.length > 24) paragraphs.push(txt);
      }

      const links: Array<{ title: string; url: string; sensitive: boolean }> = [];
      const seenUrls = new Set<string>();
      const aRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = aRegex.exec(cleanedHtml)) !== null && links.length < 20) {
        try {
          const resolved = new URL(am[1], finalUrl).toString();
          if (!resolved.startsWith("http") || seenUrls.has(resolved)) continue;
          const label = this.stripTags(am[2]).slice(0, 90);
          if (label.length < 2) continue;
          seenUrls.add(resolved);
          const sensitive = SENSITIVE_ACTION_REGEX.test(`${label} ${resolved}`);
          links.push({ title: label, url: resolved, sensitive });
        } catch {
          // Ignore malformed relative href
        }
      }

      const hasForms = /<form\b/i.test(cleanedHtml);
      const summaryText = (
        paragraphs.length > 0 ? paragraphs.join("\n\n") : this.stripTags(cleanedHtml)
      ).slice(0, 3600);

      const snapshot: WebPageSnapshot = {
        kind: "webpage",
        url: finalUrl,
        title,
        headings,
        paragraphs,
        links,
        hasForms,
        summaryText,
      };
      this.cache.set(cacheKey, snapshot, 5 * 60_000);
      return { data: snapshot, cacheHit: false };
    } finally {
      clearTimeout(timeout);
    }
  }

  async searchPublicWeb(query: string): Promise<{ data: WebSearchSnapshot; cacheHit: boolean }> {
    const cleanQuery = query.trim();
    const cacheKey = CacheManager.makeKey("websearch", cleanQuery);
    const cached = this.cache.get<WebSearchSnapshot>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true };
    }

    const results: WebSearchResult[] = [];
    try {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(ddgUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const html = await res.text();
        const resultBlockRegex =
          /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
        let match: RegExpExecArray | null;
        while ((match = resultBlockRegex.exec(html)) !== null && results.length < 8) {
          let href = this.decodeHtmlEntities(match[1]);
          const uddgMatch = href.match(/uddg=([^&]+)/);
          if (uddgMatch) {
            href = decodeURIComponent(uddgMatch[1]);
          }
          const title = this.stripTags(match[2]);
          const snippet = this.stripTags(match[3]);
          if (href.startsWith("http") && title) {
            results.push({ title, url: href, snippet });
          }
        }
      }
    } catch {
      // Fallback below
    }

    if (results.length === 0) {
      try {
        const wikiRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
            cleanQuery
          )}&limit=6&namespace=0&format=json`
        );
        if (wikiRes.ok) {
          const data = (await wikiRes.json()) as [string, string[], string[], string[]];
          const titles = data[1] ?? [];
          const descs = data[2] ?? [];
          const urls = data[3] ?? [];
          for (let i = 0; i < titles.length; i++) {
            if (urls[i]) {
              results.push({
                title: titles[i],
                url: urls[i],
                snippet: descs[i] || `Wikipedia article on ${titles[i]}`,
              });
            }
          }
        }
      } catch {
        // Ignore fallback error
      }
    }

    const snapshot: WebSearchSnapshot = {
      kind: "search",
      url: `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`,
      title: `${cleanQuery} — Web Search`,
      query: cleanQuery,
      results,
    };
    if (results.length > 0) {
      this.cache.set(cacheKey, snapshot, 5 * 60_000);
    }
    return { data: snapshot, cacheHit: false };
  }
}
