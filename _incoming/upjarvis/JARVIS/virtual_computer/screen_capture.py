"""Efficient JPEG screenshot streaming engine for 1024x600 browser viewport."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
from datetime import datetime, timezone
from typing import Awaitable, Callable

from playwright.async_api import Page

logger = logging.getLogger(__name__)


class ScreenCaptureStreamer:
    """Streams JPEG frames at ~3-5 FPS without freezing UI or reprocessing identical frames."""

    def __init__(
        self,
        fps: float = 4.0,
        jpeg_quality: int = 72,
    ) -> None:
        self._interval = 1.0 / max(1.0, fps)
        self._quality = jpeg_quality
        self._running = False
        self._task: asyncio.Task[None] | None = None
        self._last_hash: bytes | None = None
        self.last_capture_time: str = "Never"

    async def capture_once(self, page: Page, force: bool = False) -> str | None:
        if page.is_closed():
            return None
        try:
            raw_bytes = await page.screenshot(
                type="jpeg",
                quality=self._quality,
                animations="allow",
            )
            digest = hashlib.md5(raw_bytes).digest()
            if not force and digest == self._last_hash:
                return None
            self._last_hash = digest
            self.last_capture_time = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
            return base64.b64encode(raw_bytes).decode("ascii")
        except Exception as exc:
            logger.debug("Screenshot capture skipped: %s", exc)
            return None

    def start_loop(
        self,
        page_provider: Callable[[], Page | None],
        on_frame: Callable[[str], Awaitable[None]],
    ) -> None:
        if self._running:
            return
        self._running = True

        async def _loop() -> None:
            while self._running:
                page = page_provider()
                if page is not None:
                    frame = await self.capture_once(page)
                    if frame:
                        await on_frame(frame)
                await asyncio.sleep(self._interval)

        self._task = asyncio.create_task(_loop())

    async def stop_loop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
