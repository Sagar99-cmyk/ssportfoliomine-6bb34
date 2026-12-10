"""Structured allowlisted AI tools exposed to JARVIS AI Planner (no unrestricted OS/Python execution)."""

from __future__ import annotations

from typing import Any

from .browser_worker import BrowserWorker
from .task_manager import TaskManager


class VirtualComputerTools:
    """Safe, allowlisted browser toolset callable sequentially by Gemini or OpenRouter."""

    def __init__(self, browser: BrowserWorker, tasks: TaskManager) -> None:
        self._browser = browser
        self._tasks = tasks

    @staticmethod
    def tool_schemas() -> list[dict[str, Any]]:
        return [
            {
                "name": "open_website",
                "description": "Navigate the virtual Chromium browser to a public HTTPS URL.",
                "parameters": {
                    "type": "object",
                    "properties": {"url": {"type": "string"}},
                    "required": ["url"],
                },
            },
            {
                "name": "google_search",
                "description": "Open Google, visibly move the cursor to the search box, type the query, and extract results.",
                "parameters": {
                    "type": "object",
                    "properties": {"query": {"type": "string"}},
                    "required": ["query"],
                },
            },
            {
                "name": "click_element",
                "description": "Visibly move the virtual cursor to a CSS selector and click it.",
                "parameters": {
                    "type": "object",
                    "properties": {"selector": {"type": "string"}},
                    "required": ["selector"],
                },
            },
            {
                "name": "click_coordinates",
                "description": "Move the virtual cursor to (x, y) inside the 1024x600 browser viewport and click.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "x": {"type": "number"},
                        "y": {"type": "number"},
                    },
                    "required": ["x", "y"],
                },
            },
            {
                "name": "type_text",
                "description": "Type text into the currently focused virtual browser input.",
                "parameters": {
                    "type": "object",
                    "properties": {"text": {"type": "string"}},
                    "required": ["text"],
                },
            },
            {
                "name": "press_key",
                "description": "Press a keyboard key such as Enter, Escape, Tab, or Control+c / Control+v.",
                "parameters": {
                    "type": "object",
                    "properties": {"key": {"type": "string"}},
                    "required": ["key"],
                },
            },
            {
                "name": "scroll_page",
                "description": "Scroll the virtual webpage 'up' or 'down'.",
                "parameters": {
                    "type": "object",
                    "properties": {"direction": {"type": "string", "enum": ["up", "down"]}},
                    "required": ["direction"],
                },
            },
            {
                "name": "take_screenshot",
                "description": "Capture and stream a fresh JPEG screenshot of the virtual browser.",
                "parameters": {"type": "object", "properties": {}},
            },
            {
                "name": "get_page_content",
                "description": "Extract readable page text, title, and clickable links from the current webpage.",
                "parameters": {"type": "object", "properties": {}},
            },
            {
                "name": "pause_task",
                "description": "Pause automation execution.",
                "parameters": {"type": "object", "properties": {}},
            },
            {
                "name": "resume_task",
                "description": "Resume paused automation execution.",
                "parameters": {"type": "object", "properties": {}},
            },
            {
                "name": "stop_task",
                "description": "Immediately stop the active automation task.",
                "parameters": {"type": "object", "properties": {}},
            },
        ]

    async def invoke(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        await self._tasks.checkpoint()

        if name == "open_website":
            return await self._browser.open_website(str(args.get("url", "")))
        if name == "google_search":
            return await self._browser.google_search(str(args.get("query", "")))
        if name == "click_element":
            return await self._browser.click_element(str(args.get("selector", "")))
        if name == "click_coordinates":
            return await self._browser.click_coordinates(
                float(args.get("x", 512)),
                float(args.get("y", 300)),
            )
        if name == "type_text":
            return await self._browser.type_text(str(args.get("text", "")))
        if name == "press_key":
            return await self._browser.press_key(str(args.get("key", "Enter")))
        if name == "scroll_page":
            return await self._browser.scroll_page(str(args.get("direction", "down")))
        if name == "take_screenshot":
            frame = await self._browser.capture_snapshot()
            return {"captured": frame is not None}
        if name == "get_page_content":
            return await self._browser.get_page_content()
        if name == "pause_task":
            return await self._tasks.pause_task()
        if name == "resume_task":
            return await self._tasks.resume_task()
        if name == "stop_task":
            return await self._tasks.stop_task()

        raise ValueError(f"Disallowed or unknown virtual computer tool: {name}")
