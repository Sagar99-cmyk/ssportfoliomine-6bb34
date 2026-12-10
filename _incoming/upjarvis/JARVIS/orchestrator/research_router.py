"""Module 4: Research Router — selects quick lookup vs deep multi-step browser research."""

from __future__ import annotations

from typing import Any

from .adaptive_browser import AdaptiveBrowser
from .cache_manager import CacheManager
from .token_optimizer import TokenOptimizer


class ResearchRouter:
    def __init__(
        self,
        browser: AdaptiveBrowser,
        cache: CacheManager,
        optimizer: TokenOptimizer,
    ) -> None:
        self._browser = browser
        self._cache = cache
        self._optimizer = optimizer

    async def fetch_wikipedia(self, query: str, lang: str = "en") -> dict[str, Any]:
        safe_lang = "fr" if lang == "fr" else "en"
        cache_key = CacheManager.make_key("wiki", safe_lang, query)
        cached = self._cache.get(cache_key)
        if cached is not None:
            return {**cached, "cache_hit": True}

        headers = {"User-Agent": "JarvisDesktopAssistant/1.0"}
        try:
            import httpx

            async with httpx.AsyncClient(timeout=10.0) as client:
                s_resp = await client.get(
                    f"https://{safe_lang}.wikipedia.org/w/api.php",
                    params={
                        "action": "opensearch",
                        "search": query,
                        "limit": 1,
                        "namespace": 0,
                        "format": "json",
                    },
                    headers=headers,
                )
                title = query
                if s_resp.status_code == 200:
                    data = s_resp.json()
                    if len(data) > 1 and data[1]:
                        title = data[1][0]
                r_resp = await client.get(
                    f"https://{safe_lang}.wikipedia.org/api/rest_v1/page/summary/{title.replace(' ', '_')}",
                    headers=headers,
                )
                if r_resp.status_code == 200:
                    j = r_resp.json()
                    res = {
                        "found": True,
                        "title": j.get("title", title),
                        "extract": j.get("extract", ""),
                        "url": j.get("content_urls", {}).get("desktop", {}).get("page", ""),
                    }
                    self._cache.set(cache_key, res, ttl_seconds=600.0)
                    return res
        except Exception as exc:
            return {"found": False, "title": query, "extract": str(exc), "url": ""}

        return {"found": False, "title": query, "extract": "No article found.", "url": ""}

    async def run_strategy(
        self, query: str, strategy: str, lang: str = "en"
    ) -> dict[str, Any]:
        if strategy == "none":
            return {"strategy": "none", "sources": [], "excerpts": []}

        wiki = await self.fetch_wikipedia(query, lang)
        sources = []
        excerpts = []
        if wiki.get("found"):
            sources.append({"title": f"Wikipedia · {wiki['title']}", "url": wiki["url"]})
            excerpts.append(self._optimizer.trim_text(wiki["extract"], 900))

        if strategy == "deep_research":
            search_res = await self._browser.execute_browser_action(
                "google_search", {"query": query}
            )
            page_content = await self._browser.execute_browser_action(
                "get_page_content", {}
            )
            if search_res.get("url"):
                sources.append(
                    {"title": search_res.get("title", "Google Search"), "url": search_res["url"]}
                )
            if page_content.get("text"):
                excerpts.append(self._optimizer.trim_text(str(page_content["text"]), 1200))

        return {
            "strategy": strategy,
            "query": query,
            "sources": sources,
            "excerpts": excerpts,
        }
