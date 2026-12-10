"""Smooth Playwright mouse and keyboard controller isolated inside the virtual Chromium page."""

from __future__ import annotations

import asyncio
from typing import Callable, Awaitable

from playwright.async_api import Page


class VirtualInputController:
    """Executes realistic mouse movement, clicks, scrolling, and keyboard actions inside Playwright."""

    def __init__(
        self,
        on_cursor_move: Callable[[float, float], Awaitable[None]] | None = None,
    ) -> None:
        self.cursor_x: float = 512.0
        self.cursor_y: float = 300.0
        self._on_cursor_move = on_cursor_move

    async def _emit_cursor(self) -> None:
        if self._on_cursor_move:
            await self._on_cursor_move(self.cursor_x, self.cursor_y)

    async def move_to(self, page: Page, target_x: float, target_y: float, steps: int = 12) -> None:
        start_x, start_y = self.cursor_x, self.cursor_y
        for step in range(1, steps + 1):
            t = step / steps
            # Smooth cubic ease-out interpolation
            eased = 1 - (1 - t) ** 3
            self.cursor_x = start_x + (target_x - start_x) * eased
            self.cursor_y = start_y + (target_y - start_y) * eased
            await page.mouse.move(self.cursor_x, self.cursor_y)
            await self._emit_cursor()
            await asyncio.sleep(0.018)

    async def click_at(
        self,
        page: Page,
        x: float,
        y: float,
        button: str = "left",
        click_count: int = 1,
    ) -> None:
        await self.move_to(page, x, y)
        await page.mouse.click(x, y, button=button, click_count=click_count)

    async def click_selector(self, page: Page, selector: str) -> tuple[float, float]:
        locator = page.locator(selector).first
        await locator.wait_for(state="visible", timeout=8000)
        box = await locator.bounding_box()
        if not box:
            await locator.click()
            return self.cursor_x, self.cursor_y
        cx = box["x"] + box["width"] / 2
        cy = box["y"] + box["height"] / 2
        await self.click_at(page, cx, cy)
        return cx, cy

    async def type_text(self, page: Page, text: str, delay_ms: int = 45) -> None:
        await page.keyboard.type(text, delay=delay_ms)

    async def press_key(self, page: Page, key: str) -> None:
        await page.keyboard.press(key)

    async def shortcut(self, page: Page, combo: str) -> None:
        """Execute shortcuts like 'Control+c', 'Control+v', 'Control+a'."""
        await page.keyboard.press(combo)

    async def scroll(self, page: Page, direction: str = "down", amount: int = 420) -> None:
        delta_y = amount if direction.lower() == "down" else -amount
        await page.mouse.wheel(0, delta_y)
