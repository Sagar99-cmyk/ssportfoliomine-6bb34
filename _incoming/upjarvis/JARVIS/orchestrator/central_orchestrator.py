"""Central Orchestrator uniting all 10 specialized JARVIS modules."""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from virtual_computer.ai_tools import VirtualComputerTools
from .adaptive_browser import AdaptiveBrowser
from .cache_manager import CacheManager
from .clock_scheduler import ClockScheduler
from .handoff_manager import HandoffManager
from .input_router import InputRouter
from .model_router import ModelRouter
from .proof_save_manager import ProofSaveManager
from .report_optimizer import ReportOptimizer
from .research_router import ResearchRouter
from .token_optimizer import TokenOptimizer


class CentralOrchestrator:
    """Coordinates InputRouter, TokenOptimizer, AdaptiveBrowser, ResearchRouter, ModelRouter,
    CacheManager, ClockScheduler, ReportOptimizer, HandoffManager, and ProofSaveManager."""

    def __init__(self, tools: VirtualComputerTools | None = None) -> None:
        self.input_router = InputRouter()
        self.token_optimizer = TokenOptimizer()
        self.cache_manager = CacheManager()
        self.clock_scheduler = ClockScheduler()
        self.model_router = ModelRouter()
        self.tools = tools
        self.browser = AdaptiveBrowser(tools, self.cache_manager) if tools else None
        self.research_router = (
            ResearchRouter(self.browser, self.cache_manager, self.token_optimizer)
            if self.browser
            else None
        )
        self.report_optimizer = ReportOptimizer(self.model_router)
        self.proof_manager = ProofSaveManager()

    async def process(
        self,
        user_input: str,
        *,
        history: list[dict[str, str]] | None = None,
        language: str = "auto",
        timezone_name: str | None = None,
        confirm_sensitive: bool = False,
    ) -> dict[str, Any]:
        started = time.perf_counter()
        handoffs = HandoffManager()
        route = self.input_router.route(user_input, language)
        handoffs.record("UserInput", "InputRouter", f"Routed as {route.category}")

        if route.permission_sensitive and not confirm_sensitive:
            summary = f"Confirmation required: {route.permission_reason}"
            receipt = self.proof_manager.save_receipt(
                category=route.category,
                query=route.cleaned_query,
                summary=summary,
                references=[],
                handoffs=handoffs.trace(),
                permission_checked=True,
                recovery_used=False,
                usage={"provider": "local", "model": "permission-gate", "cache_hit": False},
            )
            return {
                "reply": summary,
                "requires_confirmation": True,
                "proof_id": receipt["id"],
            }

        if route.category == "schedule":
            item = self.clock_scheduler.schedule_from_text(
                user_input, tz_name=timezone_name, lang=route.language
            )
            handoffs.record("InputRouter", "ClockScheduler", f"Scheduled {item['due_local_label']}")
            summary = f"Scheduled '{item['title']}' for {item['due_local_label']}."
            receipt = self.proof_manager.save_receipt(
                category="schedule",
                query=route.cleaned_query,
                summary=summary,
                references=[],
                handoffs=handoffs.trace(),
                permission_checked=True,
                recovery_used=False,
                usage={"provider": "local", "model": "clock-scheduler", "cache_hit": False},
            )
            return {"reply": summary, "scheduled": item, "proof_id": receipt["id"]}

        optimized = self.token_optimizer.optimize_history(history or [], route.complexity)
        handoffs.record(
            "InputRouter",
            "TokenOptimizer",
            f"Reduced {optimized.original_tokens} -> {optimized.optimized_tokens} tokens",
        )

        if route.category == "deep_research" and self.research_router:
            bundle, rec = await handoffs.transfer(
                "InputRouter",
                "ResearchRouter",
                "Deep research execution",
                lambda: self.research_router.run_strategy(
                    route.cleaned_query, "deep_research", route.language
                ),
            )
            report = await self.report_optimizer.build_report(
                route.cleaned_query, bundle, route.language
            )
            handoffs.record("ResearchRouter", "ReportOptimizer", "Built structured report")
            receipt = self.proof_manager.save_receipt(
                category="deep_research",
                query=route.cleaned_query,
                summary=report["executive_summary"],
                references=report["sources"],
                handoffs=handoffs.trace(),
                permission_checked=True,
                recovery_used=rec,
                usage={
                    "provider": "gemini",
                    "model": "gemini-4-hydrogen",
                    "cache_hit": False,
                    "latency_ms": round((time.perf_counter() - started) * 1000, 1),
                },
                report=report,
            )
            return {"reply": report["executive_summary"], "report": report, "proof_id": receipt["id"]}

        routed = await self.model_router.complete_text(
            prompt=route.cleaned_query,
            system_instruction="You are JARVIS, a concise bilingual personal assistant.",
            complexity=route.complexity,
        )
        handoffs.record("TokenOptimizer", "ModelRouter", f"Model {routed['model']}")
        reply = routed["text"] or f"Processed {route.category}: {route.cleaned_query}"

        receipt = self.proof_manager.save_receipt(
            category=route.category,
            query=route.cleaned_query,
            summary=reply,
            references=[],
            handoffs=handoffs.trace(),
            permission_checked=True,
            recovery_used=bool(routed.get("recovery_used")),
            usage={
                "provider": routed["provider"],
                "model": routed["model"],
                "cache_hit": False,
                "original_tokens": optimized.original_tokens,
                "optimized_tokens": optimized.optimized_tokens,
                "saved_tokens": optimized.saved_tokens,
                "latency_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return {"reply": reply, "proof_id": receipt["id"]}
