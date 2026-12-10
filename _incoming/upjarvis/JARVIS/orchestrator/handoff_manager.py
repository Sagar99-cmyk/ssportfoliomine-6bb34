"""Module 9: Handoff Manager — coordinates typed task transfers and fallbacks across agents/tools."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Awaitable, Callable, TypeVar

T = TypeVar("T")


@dataclass
class HandoffStep:
    source: str
    target: str
    reason: str
    timestamp: str
    ok: bool


class HandoffManager:
    def __init__(self) -> None:
        self._steps: list[HandoffStep] = []

    def record(self, source: str, target: str, reason: str, ok: bool = True) -> None:
        self._steps.append(
            HandoffStep(
                source=source,
                target=target,
                reason=reason,
                timestamp=datetime.now(timezone.utc).isoformat(),
                ok=ok,
            )
        )

    async def transfer(
        self,
        source: str,
        target: str,
        reason: str,
        fn: Callable[[], Awaitable[T]],
        fallback: Callable[[], Awaitable[T]] | None = None,
    ) -> tuple[T, bool]:
        try:
            value = await fn()
            self.record(source, target, reason, ok=True)
            return value, False
        except Exception as exc:
            self.record(source, target, f"{reason} (failed: {exc})", ok=False)
            if fallback is not None:
                value = await fallback()
                self.record(target, f"{target}:Fallback", "Fallback handoff succeeded", ok=True)
                return value, True
            raise

    def trace(self) -> list[dict[str, object]]:
        return [asdict(s) for s in self._steps]
