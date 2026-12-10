"""Pause/Resume/Emergency-Stop task lifecycle coordinator for JARVIS Virtual Computer."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Awaitable, Callable

from .browser_worker import BrowserWorker
from .database import HistoryDatabase
from .permissions import PermissionManager

logger = logging.getLogger(__name__)


class TaskCancelledError(Exception):
    """Raised when the user triggers Emergency Stop during task execution."""


class TaskManager:
    """Coordinates sequential AI browser tasks with pause, resume, and emergency stop."""

    def __init__(
        self,
        browser: BrowserWorker,
        db: HistoryDatabase,
        permissions: PermissionManager,
    ) -> None:
        self._browser = browser
        self._db = db
        self._permissions = permissions
        self._pause_event = asyncio.Event()
        self._pause_event.set()  # Not paused initially
        self._cancel_requested = False
        self._active_task: asyncio.Task[None] | None = None
        self._active_task_id: int | None = None

    @property
    def is_paused(self) -> bool:
        return not self._pause_event.is_set()

    @property
    def is_running(self) -> bool:
        return self._active_task is not None and not self._active_task.done()

    async def checkpoint(self) -> None:
        """Called before every automation step to honor pause & emergency stop."""
        if self._cancel_requested:
            raise TaskCancelledError("Task aborted by user STOP command.")
        await self._pause_event.wait()
        if self._cancel_requested:
            raise TaskCancelledError("Task aborted by user STOP command.")

    async def pause_task(self) -> dict[str, str]:
        self._pause_event.clear()
        await self._browser.emit_status("Automation paused", "Waiting for Resume", self._active_task_id)
        return {"state": "paused"}

    async def resume_task(self) -> dict[str, str]:
        self._pause_event.set()
        await self._browser.emit_status("Automation resumed", "Continuing active task", self._active_task_id)
        return {"state": "running"}

    async def stop_task(self) -> dict[str, str]:
        self._cancel_requested = True
        self._pause_event.set()
        self._permissions.deny_all()
        if self._active_task and not self._active_task.done():
            self._active_task.cancel()
        if self._active_task_id is not None:
            self._db.finish_task(self._active_task_id, "stopped", "Stopped by user")
        self._browser.current_task = "None"
        self._browser.task_started_at = None
        await self._browser.emit_status("Task stopped", "Emergency stop activated")
        return {"state": "stopped"}

    def launch_task(
        self,
        command: str,
        coro_factory: Callable[[int], Awaitable[str]],
    ) -> int:
        if self._active_task and not self._active_task.done():
            self._cancel_requested = True
            self._active_task.cancel()

        self._cancel_requested = False
        self._pause_event.set()
        task_id = self._db.create_task(command)
        self._active_task_id = task_id
        self._browser.current_task = command
        self._browser.task_started_at = time.monotonic()

        async def _runner() -> None:
            try:
                summary = await coro_factory(task_id)
                self._db.finish_task(task_id, "completed", summary)
                await self._browser.emit_status("Task completed", summary[:180], task_id)
            except (TaskCancelledError, asyncio.CancelledError):
                self._db.finish_task(task_id, "stopped", "Cancelled")
                await self._browser.emit_status("Task cancelled", command, task_id)
            except Exception as exc:
                logger.exception("Virtual computer task failed: %s", exc)
                self._db.finish_task(task_id, "error", str(exc))
                await self._browser.emit_status("Task error", str(exc), task_id)
            finally:
                self._browser.current_task = "None"
                self._browser.task_started_at = None
                self._active_task_id = None

        self._active_task = asyncio.create_task(_runner())
        return task_id
