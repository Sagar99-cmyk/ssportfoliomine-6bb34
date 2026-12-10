"""Module 5: Model Router — selects optimal available Gemini/OpenRouter model with fallback recovery."""

from __future__ import annotations

import logging
from typing import Any

from virtual_computer.config import CONFIG

logger = logging.getLogger(__name__)


class ModelRouter:
    @staticmethod
    def select_model(complexity: str) -> tuple[str, str]:
        if CONFIG.ai_provider.lower() == "openrouter" and CONFIG.openrouter_api_key:
            return ("openrouter", CONFIG.openrouter_model)
        if CONFIG.gemini_api_key:
            if complexity == "simple":
                return ("gemini", "gemini-3.1-flash-lite")
            return ("gemini", CONFIG.gemini_model or "gemini-4-hydrogen")
        if CONFIG.openrouter_api_key:
            return ("openrouter", CONFIG.openrouter_model)
        return ("local", "deterministic-fallback")

    async def complete_text(
        self,
        prompt: str,
        system_instruction: str,
        complexity: str = "standard",
    ) -> dict[str, Any]:
        provider, model = self.select_model(complexity)
        recovery_used = False

        if provider == "gemini" and CONFIG.gemini_api_key:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=CONFIG.gemini_api_key)
            for idx, candidate in enumerate([model, "gemini-3.1-flash-lite"]):
                try:
                    resp = client.models.generate_content(
                        model=candidate,
                        contents=prompt,
                        config=types.GenerateContentConfig(
                            system_instruction=system_instruction,
                        ),
                    )
                    return {
                        "text": (resp.text or "").strip(),
                        "provider": "gemini",
                        "model": candidate,
                        "recovery_used": idx > 0,
                    }
                except Exception as exc:
                    logger.warning("Gemini model %s failed: %s", candidate, exc)
                    recovery_used = True

        if CONFIG.openrouter_api_key:
            try:
                import httpx

                async with httpx.AsyncClient(timeout=30.0) as client:
                    resp = await client.post(
                        "https://openrouter.ai/api/v1/chat/completions",
                        headers={
                            "Authorization": f"Bearer {CONFIG.openrouter_api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "model": CONFIG.openrouter_model,
                            "messages": [
                                {"role": "system", "content": system_instruction},
                                {"role": "user", "content": prompt},
                            ],
                        },
                    )
                    resp.raise_for_status()
                    text = str(resp.json()["choices"][0]["message"]["content"]).strip()
                    return {
                        "text": text,
                        "provider": "openrouter",
                        "model": CONFIG.openrouter_model,
                        "recovery_used": recovery_used,
                    }
            except Exception as exc:
                logger.warning("OpenRouter fallback failed: %s", exc)

        return {
            "text": "",
            "provider": "local",
            "model": "deterministic-fallback",
            "recovery_used": True,
        }
