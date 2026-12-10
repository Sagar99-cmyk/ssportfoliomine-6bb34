"""Module 3: Adaptive Browser — runs Playwright Virtual Computer tools only when browsing is required."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from virtual_computer.permissions import PermissionManager
from .cache_manager import CacheManager

if TYPE_CHECKING:
    from virtual_computer.ai_tools import VirtualComputerTools


class AdaptiveBrowser:
    def __init__(self, tools: VirtualComputerTools, cache: CacheManager) -> None:
        self._tools = tools
        self._cache = cache

    async def execute_browser_action(
        self, action_name: str, args: dict[str, Any]
    ) -> dict[str, Any]:
        if action_name == "open_website":
            url = PermissionManager.validate_url(str(args.get("url", "")))
            key = CacheManager.make_key("vc_open", url)
            cached = self._cache.get(key)
            if cached is not None:
                return {**cached, "cache_hit": True}
            res = await self._tools.invoke("open_website", {"url": url})
            self._cache.set(key, res, ttl_seconds=180.0)
            return res
        return await self._tools.invoke(action_name, args)
