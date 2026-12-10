"""AI Planner supporting Gemini (google-genai) and OpenRouter for sequential Virtual Computer tool calls."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from orchestrator.central_orchestrator import CentralOrchestrator
from virtual_computer.ai_tools import VirtualComputerTools
from virtual_computer.config import CONFIG

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "You are JARVIS Virtual Computer Agent. Execute user browser commands step-by-step "
    "using ONLY the provided virtual computer tools. Verify results after each step "
    "(e.g., open Google or navigate, type query, read page content) and finish with a concise spoken summary."
)


class AIPlanner:
    """Executes sequential tool-calling loops via Gemini or OpenRouter through CentralOrchestrator."""

    def __init__(self, tools: VirtualComputerTools) -> None:
        self._tools = tools
        self._orchestrator = CentralOrchestrator(tools)

    async def execute_command(self, user_command: str, max_steps: int = 8) -> str:
        route = self._orchestrator.input_router.route(user_command)
        if route.category in ("schedule", "time_date") or route.permission_sensitive:
            res = await self._orchestrator.process(user_command)
            return str(res.get("reply", "Done."))
        if CONFIG.ai_provider.lower() == "openrouter" and CONFIG.openrouter_api_key:
            return await self._run_openrouter(user_command, max_steps)
        if CONFIG.gemini_api_key:
            return await self._run_gemini(user_command, max_steps)
        return await self._heuristic_fallback(user_command)

    async def _run_gemini(self, user_command: str, max_steps: int) -> str:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=CONFIG.gemini_api_key)
        declarations = [
            types.FunctionDeclaration(
                name=s["name"],
                description=s["description"],
                parameters=s["parameters"],
            )
            for s in self._tools.tool_schemas()
        ]
        tool_cfg = types.Tool(function_declarations=declarations)

        contents: list[Any] = [user_command]
        for _ in range(max_steps):
            response = client.models.generate_content(
                model=CONFIG.gemini_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    tools=[tool_cfg],
                ),
            )
            fn_calls = getattr(response, "function_calls", None)
            if not fn_calls:
                return (response.text or "Task completed.").strip()

            contents.append(response.candidates[0].content)
            response_parts = []
            for call in fn_calls:
                result = await self._tools.invoke(call.name, dict(call.args or {}))
                response_parts.append(
                    types.Part.from_function_response(
                        name=call.name,
                        response={"result": result},
                    )
                )
            contents.append(types.Content(role="user", parts=response_parts))

        return "Completed requested virtual computer steps."

    async def _run_openrouter(self, user_command: str, max_steps: int) -> str:
        tools_payload = [
            {"type": "function", "function": schema}
            for schema in self._tools.tool_schemas()
        ]
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_command},
        ]
        headers = {
            "Authorization": f"Bearer {CONFIG.openrouter_api_key}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            for _ in range(max_steps):
                resp = await client.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers=headers,
                    json={
                        "model": CONFIG.openrouter_model,
                        "messages": messages,
                        "tools": tools_payload,
                    },
                )
                resp.raise_for_status()
                msg = resp.json()["choices"][0]["message"]
                messages.append(msg)
                tool_calls = msg.get("tool_calls") or []
                if not tool_calls:
                    return str(msg.get("content") or "Task completed.").strip()

                for tc in tool_calls:
                    fn = tc["function"]
                    args = json.loads(fn.get("arguments") or "{}")
                    result = await self._tools.invoke(fn["name"], args)
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc["id"],
                            "content": json.dumps(result),
                        }
                    )
        return "Completed requested virtual computer steps."

    async def _heuristic_fallback(self, user_command: str) -> str:
        """Runs direct deterministic browser automation when no AI API key is set."""
        low = user_command.lower()
        if "search" in low or "google" in low:
            query = user_command
            for prefix in ("jarvis,", "hey jarvis,", "search google for", "search for", "google"):
                query = query.lower().replace(prefix, "").strip()
            res = await self._tools.invoke("google_search", {"query": query or user_command})
            return f"Opened Google search results for '{query or user_command}'. Title: {res.get('title', '')}."
        if "http" in low or "open " in low:
            target = low.split("open ", 1)[-1].strip().split()[0]
            if "." not in target and not target.startswith("http"):
                target = f"https://www.{target}.com"
            res = await self._tools.invoke("open_website", {"url": target})
            return f"Opened {res.get('url', target)} ({res.get('title', '')})."
        return "Configure GEMINI_API_KEY or OPENROUTER_API_KEY for full multi-step AI planning."
