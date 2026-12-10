"""Permission & safety guardrails for JARVIS Virtual Computer."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import re
import uuid
from dataclasses import dataclass
from typing import Awaitable, Callable
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

SENSITIVE_KEYWORDS = (
    "submit",
    "send",
    "checkout",
    "purchase",
    "buy",
    "pay",
    "order",
    "delete",
    "remove",
    "confirm",
    "account",
    "password",
    "settings",
    "download",
)

DANGEROUS_EXTENSIONS = (".exe", ".msi", ".bat", ".cmd", ".ps1", ".vbs", ".scr", ".dll")

BLOCKED_HOSTNAMES = {"localhost", "0.0.0.0"}


@dataclass
class PendingPermission:
    request_id: str
    action_type: str
    description: str
    future: asyncio.Future[bool]


class PermissionManager:
    """Enforces confirmation before sensitive browser actions and blocks unsafe URLs."""

    def __init__(self) -> None:
        self._pending: dict[str, PendingPermission] = {}
        self._prompt_callback: Callable[[dict[str, str]], Awaitable[None]] | None = None

    def set_prompt_callback(
        self, callback: Callable[[dict[str, str]], Awaitable[None]]
    ) -> None:
        self._prompt_callback = callback

    @staticmethod
    def validate_url(url: str) -> str:
        cleaned = url.strip()
        if not cleaned:
            raise ValueError("Empty URL provided.")

        scheme_match = re.match(r"^([a-zA-Z][a-zA-Z0-9+.-]*):(?!\d+(?:[/?#]|$))", cleaned)
        if scheme_match and scheme_match.group(1).lower() not in ("http", "https"):
            raise ValueError(f"Blocked unsafe URL scheme: {scheme_match.group(1)}")

        if not cleaned.lower().startswith(("http://", "https://")):
            cleaned = f"https://{cleaned}"

        parsed = urlparse(cleaned)
        if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
            raise ValueError(f"Invalid URL: {cleaned}")

        host = parsed.hostname.lower().strip("[]")
        if host in BLOCKED_HOSTNAMES or host.endswith((".local", ".internal")):
            raise ValueError(f"Blocked local-network hostname: {host}")

        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_unspecified:
                raise ValueError(f"Blocked private or loopback IP: {host}")
        except ValueError as exc:
            if "Blocked" in str(exc):
                raise

        return cleaned

    @staticmethod
    def requires_confirmation(action_name: str, target_hint: str = "") -> tuple[bool, str]:
        hint = f"{action_name} {target_hint}".lower()
        if any(ext in hint for ext in DANGEROUS_EXTENSIONS):
            return True, f"Potentially dangerous file download detected ({target_hint})."
        if any(kw in hint for kw in SENSITIVE_KEYWORDS):
            return True, f"Sensitive action '{action_name}' targeting '{target_hint}' requires approval."
        return False, ""

    async def request_approval(
        self, action_type: str, description: str, timeout: float = 60.0
    ) -> bool:
        loop = asyncio.get_running_loop()
        req_id = str(uuid.uuid4())
        future: asyncio.Future[bool] = loop.create_future()
        self._pending[req_id] = PendingPermission(req_id, action_type, description, future)

        logger.warning("Permission requested [%s]: %s", req_id, description)
        if self._prompt_callback:
            await self._prompt_callback(
                {
                    "request_id": req_id,
                    "action_type": action_type,
                    "description": description,
                }
            )

        try:
            return await asyncio.wait_for(future, timeout=timeout)
        except asyncio.TimeoutError:
            logger.warning("Permission request timed out [%s]; denying by default.", req_id)
            return False
        finally:
            self._pending.pop(req_id, None)

    def resolve_approval(self, request_id: str, approved: bool) -> bool:
        pending = self._pending.get(request_id)
        if not pending or pending.future.done():
            return False
        pending.future.set_result(approved)
        return True

    def deny_all(self) -> None:
        for req_id, pending in list(self._pending.items()):
            if not pending.future.done():
                pending.future.set_result(False)
            self._pending.pop(req_id, None)
