"""Module 2: Token Optimizer — condenses conversation history and trims scraped page payloads."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class OptimizedContext:
    history: list[dict[str, str]]
    summary_note: str | None
    original_tokens: int
    optimized_tokens: int
    saved_tokens: int


class TokenOptimizer:
    @staticmethod
    def estimate_tokens(text: str) -> int:
        return max(1, (len(text) + 3) // 4)

    @staticmethod
    def clean(text: str) -> str:
        return re.sub(r"\s+", " ", text).strip()

    def optimize_history(
        self, history: list[dict[str, str]], complexity: str = "standard"
    ) -> OptimizedContext:
        cleaned = [
            {"role": t.get("role", "user"), "text": self.clean(t.get("text", ""))}
            for t in history
            if t.get("text", "").strip()
        ]
        original = sum(self.estimate_tokens(t["text"]) for t in cleaned)
        window = 3 if complexity == "simple" else 5 if complexity == "standard" else 6
        recent = cleaned[-window:]
        older = cleaned[:-window] if len(cleaned) > window else []

        summary_note = None
        if older:
            condensed = " | ".join(
                f"{'U' if t['role'] == 'user' else 'A'}: {t['text'][:90]}"
                for t in older[-4:]
            )
            summary_note = f"Earlier context summary: {condensed}"

        optimized = sum(self.estimate_tokens(t["text"]) for t in recent) + (
            self.estimate_tokens(summary_note) if summary_note else 0
        )
        return OptimizedContext(
            history=recent,
            summary_note=summary_note,
            original_tokens=original,
            optimized_tokens=optimized,
            saved_tokens=max(0, original - optimized),
        )

    def trim_text(self, text: str, max_chars: int = 1600) -> str:
        cleaned = self.clean(text)
        if len(cleaned) <= max_chars:
            return cleaned
        return cleaned[: max_chars - 3] + "..."
