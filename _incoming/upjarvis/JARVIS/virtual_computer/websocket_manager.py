"""WebSocket manager broadcasting screenshots, cursor coordinates, and status events."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketManager:
    """Manages connected PySide6 / web clients and pushes live JSON or binary frames."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.info("WebSocket client connected (%d total).", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info("WebSocket client disconnected (%d remaining).", len(self._connections))

    async def broadcast_json(self, event: str, payload: dict[str, Any]) -> None:
        message = json.dumps({"event": event, "data": payload})
        async with self._lock:
            targets = list(self._connections)

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                stale.append(ws)

        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)

    async def broadcast_frame(self, jpeg_b64: str, cursor_x: float, cursor_y: float) -> None:
        await self.broadcast_json(
            "frame",
            {
                "image": jpeg_b64,
                "cursor": {"x": cursor_x, "y": cursor_y},
            },
        )
