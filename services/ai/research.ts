import crypto from 'crypto';
import { query } from '../../database/connection';
import { completeText } from './router';

export interface ResearchSource {
  title: string;
  url: string;
  snippet: string;
}

export interface ResearchResult {
  query: string;
  summary: string;
  sources: ResearchSource[];
  engines: string[];
  fetchedAt: string;
  fromCache: boolean;
  deep: boolean;
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function decodeHtml(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtml(html: string): string {
  return decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
}

function isPublicUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) return false;
    if (host === '::1' || host === '[::1]') return false;
    if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    if (/^0\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function searchDuckDuckGo(queryText: string): Promise<ResearchSource[]> {
  const attempts = [
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(queryText)}`,
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(queryText)}`,
  ];
  for (const endpoint of attempts) {
    try {
      const res = await fetch(endpoint, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      const results: ResearchSource[] = [];
      const anchorRe = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let match: RegExpExecArray | null;
      while ((match = anchorRe.exec(html)) && results.length < 8) {
        let url = decodeHtml(match[1]);
        if (url.startsWith('//duckduckgo.com/l/?uddg=')) {
          try {
            url = decodeURIComponent(url.split('uddg=')[1].split('&')[0]);
          } catch {
            continue;
          }
        }
        if (!isPublicUrl(url)) continue;
        results.push({ title: stripHtml(match[2]).slice(0, 200), url, snippet: '' });
      }

      if (!results.length) {
        const liteRe = /<a[^>]+class="result-link"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        while ((match = liteRe.exec(html)) && results.length < 8) {
          const url = decodeHtml(match[1]);
          if (!isPublicUrl(url)) continue;
          results.push({ title: stripHtml(match[2]).slice(0, 200), url, snippet: '' });
        }
      }

      const snippetRe = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<td[^>]+class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi;
      let index = 0;
      while ((match = snippetRe.exec(html)) && index < results.length) {
        results[index].snippet = stripHtml(match[1] || match[2] || '').slice(0, 400);
        index++;
      }

      if (results.length) return results;
    } catch {
      // Try the next endpoint.
    }
  }
  return [];
}

async function searchWikipedia(queryText: string): Promise<ResearchSource[]> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(queryText)}&format=json&utf8=1&srlimit=4`,
      { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(12000) }
    );
    if (!res.ok) return [];
    const data: any = await res.json();
    return (data?.query?.search || []).map((item: any) => ({
      title: item.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/ /g, '_'))}`,
      snippet: stripHtml(String(item.snippet || '')).slice(0, 400),
    }));
  } catch {
    return [];
  }
}

async function fetchPageText(url: string): Promise<string> {
  if (!isPublicUrl(url)) return '';
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return '';
    if (!isPublicUrl(res.url)) return '';
    const type = res.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml|text\/plain/i.test(type)) return '';
    const reader = res.body?.getReader();
    if (!reader) return '';
    const decoder = new TextDecoder();
    let html = '';
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value?.length || 0;
      if (bytes > 600_000) break;
      html += decoder.decode(value, { stream: true });
    }
    const text = stripHtml(html);
    return text.slice(0, 12000);
  } catch {
    return '';
  }
}

function hashQuery(text: string): string {
  return crypto.createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
}

function readCache(row: any): ResearchResult {
  const parse = (value: any, fallback: any) => {
    if (value == null) return fallback;
    if (typeof value === 'object') return value;
    try {
      return JSON.parse(String(value));
    } catch {
      return fallback;
    }
  };
  return {
    query: row.query,
    summary: row.summary || '',
    sources: parse(row.sources, []),
    engines: parse(row.results, {}).engines || [],
    fetchedAt: new Date(row.created_at).toISOString(),
    fromCache: true,
    deep: Boolean(parse(row.results, {}).deep),
  };
}

export async function runResearch(rawQuery: string, options: { deep?: boolean; force?: boolean } = {}): Promise<ResearchResult> {
  const searchQuery = String(rawQuery || '').trim().slice(0, 400);
  if (!searchQuery) throw new Error('A research query is required.');
  const deep = Boolean(options.deep);
  const hash = hashQuery(searchQuery);

  if (!options.force) {
    try {
      const rows: any = await query(
        'SELECT * FROM ai_research_cache WHERE query_hash = ? AND created_at > DATE_SUB(NOW(), INTERVAL 6 HOUR) LIMIT 1',
        [hash]
      );
      if (rows?.[0]) return readCache(rows[0]);
    } catch {
      // Cache is optional.
    }
  }

  const engines: string[] = [];
  let sources = await searchDuckDuckGo(searchQuery);
  if (sources.length) engines.push('duckduckgo');
  const wiki = await searchWikipedia(searchQuery);
  if (wiki.length) engines.push('wikipedia');

  const seen = new Set<string>();
  sources = [...sources, ...wiki].filter((s) => {
    if (seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  }).slice(0, deep ? 10 : 6);

  if (!sources.length) {
    throw new Error(
      'The live search engines returned no usable results. No answer was fabricated. Check the network connection or add a dedicated search provider key.'
    );
  }

  const pages = await Promise.all(
    sources.slice(0, deep ? 8 : 4).map(async (source) => {
      const text = await fetchPageText(source.url);
      return { ...source, text: text.slice(0, 5000) };
    })
  );

  const evidence = pages
    .map((page, index) => {
      const body = page.text || page.snippet;
      return `[${index + 1}] ${page.title}\nURL: ${page.url}\n${body.slice(0, 2200)}`;
    })
    .join('\n\n');

  let summary = '';
  try {
    const result = await completeText(
      `Answer the question using ONLY the retrieved sources below. If the sources do not contain the answer, say so plainly. Do not invent facts or URLs. Keep the answer concise (max ~220 words) and cite sources with [1], [2] matching the numbered list. Do not add a separate sources section.

QUESTION: ${searchQuery}

SOURCES:
${evidence}`,
      { task: 'research', maxTokens: 900, temperature: 0.2 }
    );
    summary = result.text.trim();
  } catch {
    summary =
      'Live search completed, but the summarisation model was unavailable. The retrieved sources are listed below. ' +
      pages.map((p, i) => `[${i + 1}] ${p.title} — ${p.url}`).join(' ');
  }

  const result: ResearchResult = {
    query: searchQuery,
    summary,
    sources: pages.map((p) => ({ title: p.title, url: p.url, snippet: p.snippet || p.text.slice(0, 300) })),
    engines,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
    deep,
  };

  try {
    await query(
      `INSERT INTO ai_research_cache (query_hash, query, results, summary, sources)
       VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE results=VALUES(results), summary=VALUES(summary), sources=VALUES(sources), created_at=CURRENT_TIMESTAMP`,
      [
        hash,
        searchQuery,
        JSON.stringify({ engines, deep }),
        result.summary,
        JSON.stringify(result.sources),
      ]
    );
  } catch {
    // Cache write failure should not lose the result.
  }
  return result;
}

export function needsResearch(message: string): boolean {
  const text = message.toLowerCase();
  return /\b(latest|current|today|now|news|price|pricing|release|released|2025|2026|who is|what is happening|compare|comparison|review|documentation|docs|search|research|look up|find out|weather|stock|trending)\b/.test(
    text
  );
}
