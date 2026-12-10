"""Isolated Playwright Chromium worker optimized for 8GB RAM Windows 11 laptops."""

from __future__ import annotations

import logging
import time
from typing import Any
from urllib.parse import quote_plus

from bs4 import BeautifulSoup
from playwright.async_api import Browser, BrowserContext, Page, Playwright, async_playwright

from .config import CONFIG
from .database import HistoryDatabase
from .input_controller import VirtualInputController
from .permissions import PermissionManager
from .screen_capture import ScreenCaptureStreamer
from .websocket_manager import WebSocketManager

logger = logging.getLogger(__name__)


class BrowserWorker:
    """Manages a single isolated Chromium browser, visible cursor, and page extraction."""

    def __init__(
        self,
        ws_manager: WebSocketManager,
        db: HistoryDatabase,
        permissions: PermissionManager,
    ) -> None:
        self._ws = ws_manager
        self._db = db
        self._permissions = permissions
        self._playwright: Playwright | None = None
        self._browser: Browser | None = None
        self._context: BrowserContext | None = None
        self._page: Page | None = None
        self._streamer = ScreenCaptureStreamer(
            fps=CONFIG.stream_fps,
            jpeg_quality=CONFIG.jpeg_quality,
        )
        self.input_ctrl = VirtualInputController(on_cursor_move=self._on_cursor_move)

        self.status: str = "stopped"
        self.current_action: str = "Idle"
        self.current_task: str = "None"
        self.task_started_at: float | None = None

    @property
    def page(self) -> Page | None:
        return self._page

    async def _on_cursor_move(self, x: float, y: float) -> None:
        await self._ws.broadcast_json("cursor", {"x": x, "y": y})

    async def emit_status(self, action: str, detail: str = "", task_id: int | None = None) -> None:
        self.current_action = action
        url = self._page.url if self._page and not self._page.is_closed() else ""
        title = ""
        if self._page and not self._page.is_closed():
            try:
                title = await self._page.title()
            except Exception:
                title = ""

        entry = self._db.log_activity(action=action, detail=detail, url=url, task_id=task_id)
        duration = (
            round(time.monotonic() - self.task_started_at, 1)
            if self.task_started_at is not None
            else 0.0
        )
        await self._ws.broadcast_json(
            "activity",
            {
                "entry": entry,
                "status": {
                    "browser_status": self.status,
                    "current_task": self.current_task,
                    "current_website": url,
                    "page_title": title,
                    "current_action": self.current_action,
                    "task_duration": duration,
                    "last_screenshot": self._streamer.last_capture_time,
                },
            },
        )

    async def start(self) -> None:
        if self._page and not self._page.is_closed():
            return
        self.status = "starting"
        await self.emit_status("Initializing browser", "Launching isolated Chromium instance")

        self._playwright = await async_playwright().start()
        self._browser = await self._playwright.chromium.launch(
            headless=True,
            args=list(CONFIG.chromium_args),
        )
        # Isolated incognito context: never touches personal Chrome profile or saved passwords
        self._context = await self._browser.new_context(
            viewport={
                "width": CONFIG.viewport_width,
                "height": CONFIG.viewport_height,
            },
            ignore_https_errors=False,
        )
        self._page = await self._context.new_page()
        self._page.on("load", lambda: None)

        self.status = "ready"
        self._streamer.start_loop(
            page_provider=lambda: self._page,
            on_frame=lambda img: self._ws.broadcast_frame(
                img, self.input_ctrl.cursor_x, self.input_ctrl.cursor_y
            ),
        )
        await self.emit_status("Browser ready", "Isolated 1024x600 viewport active")

    async def stop(self) -> None:
        await self._streamer.stop_loop()
        for resource in (self._context, self._browser):
            if resource:
                try:
                    await resource.close()
                except Exception:
                    pass
        if self._playwright:
            try:
                await self._playwright.stop()
            except Exception:
                pass
        self._page = None
        self._context = None
        self._browser = None
        self._playwright = None
        self.status = "stopped"
        await self.emit_status("Browser stopped", "All isolated resources released")

    async def restart(self) -> None:
        await self.stop()
        await self.start()

    async def capture_snapshot(self) -> str | None:
        if not self._page:
            return None
        frame = await self._streamer.capture_once(self._page, force=True)
        if frame:
            await self._ws.broadcast_frame(
                frame, self.input_ctrl.cursor_x, self.input_ctrl.cursor_y
            )
        return frame

    async def open_website(self, url: str) -> dict[str, Any]:
        if not self._page:
            await self.start()
        assert self._page is not None
        safe_url = self._permissions.validate_url(url)
        await self.emit_status("Opening website", safe_url)
        await self._page.goto(safe_url, wait_until="domcontentloaded", timeout=20000)
        await self.capture_snapshot()
        title = await self._page.title()
        await self.emit_status("Website loaded", title or safe_url)
        return {"url": self._page.url, "title": title}

    async def google_search(self, query: str) -> dict[str, Any]:
        if not self._page:
            await self.start()
        assert self._page is not None
        await self.emit_status("Opening Google", "https://www.google.com")
        await self._page.goto("https://www.google.com", wait_until="domcontentloaded", timeout=20000)

        # Handle consent dialog gracefully if present
        for consent_sel in ("button:has-text('Accept all')", "button:has-text('I agree')"):
            try:
                btn = self._page.locator(consent_sel).first
                if await btn.is_visible(timeout=1200):
                    await self.input_ctrl.click_selector(self._page, consent_sel)
                    break
            except Exception:
                pass

        search_selectors = ("textarea[name='q']", "input[name='q']")
        clicked = False
        for sel in search_selectors:
            try:
                await self.emit_status("Moving cursor", f"Targeting search field {sel}")
                await self.input_ctrl.click_selector(self._page, sel)
                clicked = True
                break
            except Exception:
                continue

        if not clicked:
            # Fallback to direct search URL if Google blocks automation box
            direct = f"https://www.google.com/search?q={quote_plus(query)}"
            await self._page.goto(direct, wait_until="domcontentloaded", timeout=20000)
        else:
            await self.emit_status("Typing search query", query)
            await self.input_ctrl.type_text(self._page, query)
            await self.emit_status("Pressing Enter", "Submitting search")
            await self.input_ctrl.press_key(self._page, "Enter")
            await self.emit_status("Waiting for website", "Loading search results")
            await self._page.wait_for_load_state("domcontentloaded", timeout=15000)

        await self.capture_snapshot()
        content = await self.get_page_content()
        await self.emit_status("Reading search results", f"Extracted {len(content.get('links', []))} links")
        return content

    async def click_element(self, selector: str) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        needs_confirm, reason = self._permissions.requires_confirmation("click_element", selector)
        if needs_confirm:
            approved = await self._permissions.request_approval("click_element", reason)
            if not approved:
                await self.emit_status("Action denied", f"User denied click on {selector}")
                return {"executed": False, "reason": "Denied by user"}

        await self.emit_status("Clicking element", selector)
        x, y = await self.input_ctrl.click_selector(self._page, selector)
        await self._page.wait_for_timeout(450)
        await self.capture_snapshot()
        return {"executed": True, "x": x, "y": y, "url": self._page.url}

    async def click_coordinates(self, x: float, y: float, button: str = "left", clicks: int = 1) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Clicking coordinates", f"({int(x)}, {int(y)}) [{button}]")
        await self.input_ctrl.click_at(self._page, x, y, button=button, click_count=clicks)
        await self._page.wait_for_timeout(350)
        await self.capture_snapshot()
        return {"executed": True, "x": x, "y": y}

    async def type_text(self, text: str) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Typing text", text[:60])
        await self.input_ctrl.type_text(self._page, text)
        await self.capture_snapshot()
        return {"typed": len(text)}

    async def press_key(self, key: str) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        needs_confirm, reason = self._permissions.requires_confirmation("press_key", key)
        if needs_confirm and key.lower() == "enter":
            # Only gate Enter if active element is a submit/password/checkout form control
            active_tag = await self._page.evaluate(
                "() => (document.activeElement?.getAttribute('type') || '') + ' ' + (document.activeElement?.closest('form')?.innerText?.slice(0, 60) || '')"
            )
            gate, why = self._permissions.requires_confirmation("submit", str(active_tag))
            if gate:
                approved = await self._permissions.request_approval("press_key", why)
                if not approved:
                    return {"executed": False, "reason": "Denied by user"}

        await self.emit_status("Pressing key", key)
        await self.input_ctrl.press_key(self._page, key)
        await self._page.wait_for_timeout(350)
        await self.capture_snapshot()
        return {"key": key}

    async def scroll_page(self, direction: str = "down", amount: int = 450) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Scrolling page", f"{direction} ({amount}px)")
        await self.input_ctrl.scroll(self._page, direction=direction, amount=amount)
        await self._page.wait_for_timeout(250)
        await self.capture_snapshot()
        return {"direction": direction, "amount": amount}

    async def go_back(self) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Navigating back", self._page.url)
        await self._page.go_back(wait_until="domcontentloaded")
        await self.capture_snapshot()
        return {"url": self._page.url}

    async def go_forward(self) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Navigating forward", self._page.url)
        await self._page.go_forward(wait_until="domcontentloaded")
        await self.capture_snapshot()
        return {"url": self._page.url}

    async def refresh(self) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        await self.emit_status("Refreshing page", self._page.url)
        await self._page.reload(wait_until="domcontentloaded")
        await self.capture_snapshot()
        return {"url": self._page.url}

    async def get_page_content(self) -> dict[str, Any]:
        if not self._page:
            raise RuntimeError("Browser is not running.")
        html = await self._page.content()
        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        text = " ".join(soup.get_text(separator=" ").split())[:4500]
        links = []
        for a in soup.select("a[href]")[:15]:
            href = a.get("href", "")
            label = " ".join(a.get_text().split())[:100]
            if isinstance(href, str) and href.startswith("http") and label:
                links.append({"title": label, "url": href})
        return {
            "url": self._page.url,
            "title": await self._page.title(),
            "text": text,
            "links": links,
        }
