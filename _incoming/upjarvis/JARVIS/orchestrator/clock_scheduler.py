"""Module 7: Clock & Scheduler — timezones, timestamps, and scheduled reminder persistence."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo


class ClockScheduler:
    def __init__(self, store_path: Path | None = None) -> None:
        self._store_path = store_path or (
            Path(__file__).resolve().parent.parent / "data" / "schedule.json"
        )
        self._store_path.parent.mkdir(parents=True, exist_ok=True)
        self._tasks: list[dict[str, Any]] = self._load()

    def _load(self) -> list[dict[str, Any]]:
        if not self._store_path.exists():
            return []
        try:
            data = json.loads(self._store_path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _save(self) -> None:
        self._store_path.write_text(
            json.dumps(self._tasks[-100:], indent=2), encoding="utf-8"
        )

    @staticmethod
    def resolve_zone(tz_name: str | None) -> timezone | ZoneInfo:
        if not tz_name:
            return timezone.utc
        try:
            return ZoneInfo(tz_name)
        except Exception:
            return timezone.utc

    def now_context(self, tz_name: str | None = None) -> dict[str, str]:
        tz = self.resolve_zone(tz_name)
        now = datetime.now(tz)
        return {
            "iso": now.isoformat(),
            "date": now.strftime("%A, %B %d, %Y"),
            "time": now.strftime("%H:%M:%S"),
            "timezone": tz_name or "UTC",
        }

    def schedule_from_text(
        self, raw_text: str, tz_name: str | None = None, lang: str = "en"
    ) -> dict[str, Any]:
        tz = self.resolve_zone(tz_name)
        now = datetime.now(tz)
        low = raw_text.lower()
        delta = timedelta(minutes=15)

        m_min = re.search(r"(?:in|dans)\s+(\d+)\s*(?:min|minute|minutes)\b", low)
        m_hr = re.search(r"(?:in|dans)\s+(\d+)\s*(?:hr|hour|hours|heure|heures)\b", low)
        if m_min:
            delta = timedelta(minutes=max(1, int(m_min.group(1))))
        elif m_hr:
            delta = timedelta(hours=max(1, int(m_hr.group(1))))

        due = now + delta
        title = re.sub(
            r"^(hey\s+)?jarvis[,:\s]*|\b(remind me to|remind me|schedule|rappelle-moi de|rappelle-moi)\b",
            "",
            raw_text,
            flags=re.IGNORECASE,
        ).strip() or ("Rappel" if lang == "fr" else "Scheduled Reminder")

        item = {
            "id": f"sched-{uuid.uuid4().hex[:8]}",
            "title": title[:120],
            "due_at_iso": due.isoformat(),
            "due_local_label": due.strftime("%a %b %d, %H:%M"),
            "timezone": tz_name or "UTC",
            "status": "scheduled",
            "created_at": now.isoformat(),
        }
        self._tasks.append(item)
        self._save()
        return item

    def list_tasks(self) -> list[dict[str, Any]]:
        return list(reversed(self._tasks))
