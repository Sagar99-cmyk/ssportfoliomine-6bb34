"""SQLite task history and activity logger for JARVIS Virtual Computer."""

from __future__ import annotations

import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class HistoryDatabase:
    """Thread-safe SQLite storage for browser tasks, events, and screenshots."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self._db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    command TEXT NOT NULL,
                    status TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    finished_at TEXT,
                    summary TEXT
                );

                CREATE TABLE IF NOT EXISTS activity_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id INTEGER,
                    timestamp TEXT NOT NULL,
                    action TEXT NOT NULL,
                    detail TEXT,
                    url TEXT,
                    FOREIGN KEY(task_id) REFERENCES tasks(id)
                );
                """
            )

    def create_task(self, command: str) -> int:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO tasks (command, status, started_at) VALUES (?, ?, ?)",
                (command, "running", now),
            )
            return int(cur.lastrowid or 0)

    def finish_task(self, task_id: int, status: str, summary: str = "") -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE tasks SET status = ?, finished_at = ?, summary = ? WHERE id = ?",
                (status, now, summary, task_id),
            )

    def log_activity(
        self,
        action: str,
        detail: str = "",
        url: str = "",
        task_id: int | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO activity_logs (task_id, timestamp, action, detail, url) VALUES (?, ?, ?, ?, ?)",
                (task_id, now, action, detail, url),
            )
            return {
                "id": cur.lastrowid,
                "task_id": task_id,
                "timestamp": now,
                "action": action,
                "detail": detail,
                "url": url,
            }

    def get_recent_activity(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, task_id, timestamp, action, detail, url FROM activity_logs ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in reversed(rows)]

    def get_recent_tasks(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, command, status, started_at, finished_at, summary FROM tasks ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def clear_history(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM activity_logs")
            conn.execute("DELETE FROM tasks")
