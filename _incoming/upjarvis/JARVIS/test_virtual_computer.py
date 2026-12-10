"""Unit tests for JARVIS Virtual Computer safety, database, and 10-module Central Orchestrator."""

from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from orchestrator.cache_manager import CacheManager
from orchestrator.clock_scheduler import ClockScheduler
from orchestrator.handoff_manager import HandoffManager
from orchestrator.input_router import InputRouter
from orchestrator.proof_save_manager import ProofSaveManager
from orchestrator.token_optimizer import TokenOptimizer
from virtual_computer.database import HistoryDatabase
from virtual_computer.permissions import PermissionManager


class TestVirtualComputerSafetyAndDB(unittest.TestCase):
    def test_url_validation_blocks_local_and_unsafe_schemes(self) -> None:
        self.assertEqual(
            PermissionManager.validate_url("google.com"),
            "https://google.com",
        )
        for bad in (
            "http://127.0.0.1:8000",
            "http://localhost:3000",
            "file:///C:/Windows/System32",
            "javascript:alert(1)",
            "http://192.168.1.1",
        ):
            with self.assertRaises(ValueError):
                PermissionManager.validate_url(bad)

    def test_sensitive_action_detection(self) -> None:
        gate, _ = PermissionManager.requires_confirmation("click_element", "button#submit-order")
        self.assertTrue(gate)
        gate_dl, _ = PermissionManager.requires_confirmation("download", "installer.exe")
        self.assertTrue(gate_dl)
        safe, _ = PermissionManager.requires_confirmation("click_element", "a.search-result")
        self.assertFalse(safe)

    def test_sqlite_task_and_activity_persistence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db = HistoryDatabase(Path(tmp) / "test_history.db")
            task_id = db.create_task("Search Python automation")
            db.log_activity("Opening Google", "https://www.google.com", "https://www.google.com", task_id)
            db.finish_task(task_id, "completed", "Found results")
            tasks = db.get_recent_tasks()
            logs = db.get_recent_activity()
            self.assertEqual(len(tasks), 1)
            self.assertEqual(tasks[0]["status"], "completed")
            self.assertEqual(len(logs), 1)
            self.assertEqual(logs[0]["action"], "Opening Google")


class TestModularOrchestrator(unittest.TestCase):
    def test_input_router_classification(self) -> None:
        router = InputRouter()
        deep = router.route("Create a deep research report comparing Vite and Webpack")
        self.assertEqual(deep.category, "deep_research")
        self.assertTrue(deep.requires_browser)

        sched = router.route("Remind me to review PRs in 20 minutes")
        self.assertEqual(sched.category, "schedule")

        sensitive = router.route("Go to checkout and purchase the cart")
        self.assertTrue(sensitive.permission_sensitive)

    def test_token_optimizer_reduces_long_history(self) -> None:
        opt = TokenOptimizer()
        history = [{"role": "user" if i % 2 == 0 else "model", "text": f"Turn {i} " * 25} for i in range(10)]
        res = opt.optimize_history(history, "simple")
        self.assertLess(res.optimized_tokens, res.original_tokens)
        self.assertGreater(res.saved_tokens, 0)
        self.assertEqual(len(res.history), 3)

    def test_cache_clock_proof_and_handoff_fallback(self) -> None:
        cache = CacheManager(max_entries=10)
        key = CacheManager.make_key("wiki", "en", "Alan Turing")
        cache.set(key, {"title": "Alan Turing"}, ttl_seconds=60)
        self.assertEqual(cache.get(key)["title"], "Alan Turing")

        with tempfile.TemporaryDirectory() as tmp:
            sched = ClockScheduler(Path(tmp) / "schedule.json")
            item = sched.schedule_from_text("Remind me to test backup in 10 minutes")
            self.assertEqual(len(sched.list_tasks()), 1)
            self.assertEqual(item["status"], "scheduled")

            proofs = ProofSaveManager(Path(tmp) / "proofs.json")
            receipt = proofs.save_receipt(
                category="schedule",
                query="test backup",
                summary="Scheduled test backup",
                references=[],
                handoffs=[],
                permission_checked=True,
                recovery_used=False,
                usage={"provider": "local", "model": "clock-scheduler"},
            )
            self.assertEqual(len(proofs.list_receipts()), 1)
            self.assertEqual(proofs.list_receipts()[0]["id"], receipt["id"])

        async def run_handoff():
            hm = HandoffManager()

            async def failing():
                raise RuntimeError("Primary down")

            async def backup():
                return "recovered-ok"

            val, recovered = await hm.transfer("Primary", "Backup", "test", failing, backup)
            self.assertEqual(val, "recovered-ok")
            self.assertTrue(recovered)
            self.assertEqual(len(hm.trace()), 2)

        asyncio.run(run_handoff())


if __name__ == "__main__":
    unittest.main()
