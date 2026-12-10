"""Module 10: Proof & Save Manager — persists task proofs, citations, execution handoffs, and usage metrics."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class ProofSaveManager:
    def __init__(self, store_path: Path | None = None) -> None:
        self._store_path = store_path or (
            Path(__file__).resolve().parent.parent / "data" / "proofs.json"
        )
        self._store_path.parent.mkdir(parents=True, exist_ok=True)
        self._receipts: list[dict[str, Any]] = self._load()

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
            json.dumps(self._receipts[-100:], indent=2), encoding="utf-8"
        )

    def save_receipt(
        self,
        *,
        category: str,
        query: str,
        summary: str,
        references: list[dict[str, str]],
        handoffs: list[dict[str, Any]],
        permission_checked: bool,
        recovery_used: bool,
        usage: dict[str, Any],
        report: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        receipt = {
            "id": f"proof-{uuid.uuid4().hex[:8]}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "category": category,
            "query": query,
            "summary": summary,
            "references": references,
            "handoffs": handoffs,
            "permission_checked": permission_checked,
            "recovery_used": recovery_used,
            "usage": usage,
            "report": report,
        }
        self._receipts.append(receipt)
        self._receipts = self._receipts[-100:]
        self._save()
        return receipt

    def list_receipts(self, limit: int = 30) -> list[dict[str, Any]]:
        return list(reversed(self._receipts[-limit:]))
