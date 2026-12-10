"""Module 8: Report Optimizer — transforms research data into crisp structured reports."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .model_router import ModelRouter


class ReportOptimizer:
    def __init__(self, model_router: ModelRouter) -> None:
        self._model_router = model_router

    async def build_report(
        self, query: str, research_bundle: dict[str, Any], lang: str = "en"
    ) -> dict[str, Any]:
        excerpts = research_bundle.get("excerpts") or []
        sources = research_bundle.get("sources") or []
        context = "\n\n".join(excerpts)

        summary = ""
        if context:
            routed = await self._model_router.complete_text(
                prompt=f"Write a concise structured summary for '{query}' based on:\n{context}",
                system_instruction="Summarize findings accurately in 2-4 crisp sentences.",
                complexity="deep",
            )
            summary = routed.get("text", "")

        if not summary:
            summary = (
                excerpts[0][:280]
                if excerpts
                else (
                    f"Synthèse structurée pour {query}."
                    if lang == "fr"
                    else f"Structured synthesis for {query}."
                )
            )

        return {
            "title": query,
            "executive_summary": summary,
            "key_findings": [e[:240] for e in excerpts[:5]],
            "sources": sources[:6],
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }
