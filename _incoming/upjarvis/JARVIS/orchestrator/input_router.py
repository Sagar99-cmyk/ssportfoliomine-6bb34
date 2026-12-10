"""Module 1: Input Router — classifies user intent, language, complexity, and permission flags."""

from __future__ import annotations

import re
from dataclasses import dataclass

URL_PATTERN = re.compile(
    r"(https?://[^\s]+|(?:www\.)?[a-z0-9-]+\.(?:com|org|net|io|dev|ai|edu|gov|fr)(?:/[^\s]*)?)",
    re.IGNORECASE,
)
SENSITIVE_PATTERN = re.compile(
    r"\b(checkout|purchase|buy|pay|order|delete account|remove account|submit form|sign in|log in|password)\b",
    re.IGNORECASE,
)
DEEP_RESEARCH_PATTERN = re.compile(
    r"\b(deep research|comprehensive report|detailed report|research report|compare|analysis|analyze|rapport|analyse|recherche approfondie)\b",
    re.IGNORECASE,
)
QUICK_LOOKUP_PATTERN = re.compile(
    r"\b(wikipedia|who is|what is|define|summary of|qui est|qu'est|search for|look up|chercher)\b",
    re.IGNORECASE,
)
BROWSER_PATTERN = re.compile(
    r"\b(open|browse|navigate|website|webpage|click|scroll|google|youtube|github|virtual computer|ouvre|navigue|site)\b",
    re.IGNORECASE,
)
SCHEDULE_PATTERN = re.compile(
    r"\b(remind me|schedule|alarm|timer|in \d+ (?:min|minute|minutes|hour|hours)|tomorrow at|rappelle-moi|planifie|dans \d+)\b",
    re.IGNORECASE,
)
TIME_PATTERN = re.compile(
    r"\b(what time|current time|today's date|what date|timezone|quelle heure|quelle date)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class InputRoute:
    category: str
    complexity: str
    language: str
    requires_browser: bool
    research_strategy: str
    cleaned_query: str
    extracted_url: str | None
    permission_sensitive: bool
    permission_reason: str | None


class InputRouter:
    def route(self, raw_text: str, preferred_language: str = "auto") -> InputRoute:
        text = raw_text.strip()
        low = text.lower()
        looks_fr = preferred_language == "fr" or (
            preferred_language == "auto"
            and bool(
                re.search(
                    r"\b(bonjour|salut|heure|aujourd|demain|rapport|recherche|ouvre|dans \d+|rappelle)\b",
                    low,
                )
            )
        )
        lang = "fr" if looks_fr else "en"

        url_match = URL_PATTERN.search(text)
        extracted_url = url_match.group(1) if url_match else None
        sensitive = bool(SENSITIVE_PATTERN.search(low))
        reason = (
            "Sensitive browser/account operation requires explicit confirmation."
            if sensitive
            else None
        )

        category = "chat"
        complexity = "simple"
        requires_browser = False
        strategy = "none"

        if SCHEDULE_PATTERN.search(low):
            category = "schedule"
        elif TIME_PATTERN.search(low):
            category = "time_date"
        elif DEEP_RESEARCH_PATTERN.search(low):
            category = "deep_research"
            complexity = "deep"
            requires_browser = True
            strategy = "deep_research"
        elif extracted_url or BROWSER_PATTERN.search(low):
            category = "browser_automation"
            complexity = "standard"
            requires_browser = True
            strategy = "none" if extracted_url else "quick_lookup"
        elif QUICK_LOOKUP_PATTERN.search(low):
            category = "quick_lookup"
            complexity = "standard"
            strategy = "quick_lookup"

        cleaned = re.sub(r"^(hey\s+)?jarvis[,:\s]*", "", text, flags=re.IGNORECASE).strip()
        return InputRoute(
            category=category,
            complexity=complexity,
            language=lang,
            requires_browser=requires_browser,
            research_strategy=strategy,
            cleaned_query=cleaned or text,
            extracted_url=extracted_url,
            permission_sensitive=sensitive,
            permission_reason=reason,
        )
