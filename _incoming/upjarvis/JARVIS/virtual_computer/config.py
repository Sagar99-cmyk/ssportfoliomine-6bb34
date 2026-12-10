"""Configuration for JARVIS Virtual Computer (Windows 11 / 8GB RAM / Iris Xe)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


@dataclass(frozen=True)
class VirtualComputerConfig:
    host: str = os.getenv("JARVIS_VC_HOST", "127.0.0.1")
    port: int = int(os.getenv("JARVIS_VC_PORT", "8765"))
    viewport_width: int = 1024
    viewport_height: int = 600
    stream_fps: float = 4.0  # 3-5 FPS target for low CPU/RAM overhead
    jpeg_quality: int = 72
    db_path: Path = DATA_DIR / "browser_history.db"
    isolated_profile_dir: Path = DATA_DIR / "isolated_chromium_profile"
    gemini_api_key: str = field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    openrouter_api_key: str = field(default_factory=lambda: os.getenv("OPENROUTER_API_KEY", ""))
    ai_provider: str = os.getenv("JARVIS_AI_PROVIDER", "gemini")  # "gemini" or "openrouter"
    gemini_model: str = os.getenv("JARVIS_GEMINI_MODEL", "gemini-2.5-flash")
    openrouter_model: str = os.getenv("JARVIS_OPENROUTER_MODEL", "google/gemini-2.5-flash")
    chromium_args: tuple[str, ...] = (
        "--disable-gpu-vsync",
        "--disable-background-timer-throttling",
        "--disable-dev-shm-usage",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--renderer-process-limit=2",
    )


CONFIG = VirtualComputerConfig()
