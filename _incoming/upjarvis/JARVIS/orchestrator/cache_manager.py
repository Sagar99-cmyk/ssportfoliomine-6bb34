"""Module 6: Cache Manager — TTL-based LRU cache for repeated queries and web extractions."""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Any


class CacheManager:
    def __init__(self, max_entries: int = 128) -> None:
        self._max_entries = max_entries
        self._store: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self.hits = 0
        self.misses = 0

    @staticmethod
    def make_key(namespace: str, *parts: str) -> str:
        normalized = "::".join(" ".join(p.lower().split()) for p in parts)
        return f"{namespace}::{normalized}"

    def get(self, key: str) -> Any | None:
        item = self._store.get(key)
        if item is None:
            self.misses += 1
            return None
        expires_at, value = item
        if time.time() > expires_at:
            self._store.pop(key, None)
            self.misses += 1
            return None
        self._store.move_to_end(key)
        self.hits += 1
        return value

    def set(self, key: str, value: Any, ttl_seconds: float = 300.0) -> None:
        if len(self._store) >= self._max_entries:
            self._store.popitem(last=False)
        self._store[key] = (time.time() + ttl_seconds, value)
        self._store.move_to_end(key)

    def stats(self) -> dict[str, int]:
        return {"size": len(self._store), "hits": self.hits, "misses": self.misses}
