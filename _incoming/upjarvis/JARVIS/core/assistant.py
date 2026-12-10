"""Unified JARVIS launcher bridging Voice Assistant, FastAPI Virtual Computer server, and PySide6 Window."""

from __future__ import annotations

import logging
import sys
import threading
import time

import httpx
import uvicorn
from PySide6.QtWidgets import QApplication

from ui.virtual_computer_window import VirtualComputerWindow
from virtual_computer.config import CONFIG
from virtual_computer.main import app as fastapi_app
from .voice_engine import VoiceEngine

logger = logging.getLogger(__name__)

VIRTUAL_COMPUTER_TRIGGERS = (
    "open google",
    "search",
    "browser",
    "website",
    "scroll",
    "virtual computer",
    "open youtube",
    "find information",
)


def start_backend_thread() -> threading.Thread:
    config = uvicorn.Config(
        fastapi_app,
        host=CONFIG.host,
        port=CONFIG.port,
        log_level="info",
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    return thread


def start_voice_bridge(window: VirtualComputerWindow) -> None:
    voice = VoiceEngine()
    base_url = f"http://{CONFIG.host}:{CONFIG.port}"

    def _voice_loop() -> None:
        voice.speak("Jarvis Virtual Computer is ready.")
        while True:
            try:
                cmd = voice.listen_once()
                if not cmd:
                    continue
                low = cmd.lower()
                if any(trigger in low for trigger in VIRTUAL_COMPUTER_TRIGGERS):
                    # Bring Virtual Computer window to front via Qt signal-safe call
                    window.show_requested.emit()
                    with httpx.Client(timeout=15.0) as client:
                        client.post(f"{base_url}/computer/start")
                        client.post(f"{base_url}/task/command", json={"command": cmd})
                    voice.speak("Executing your request in the Virtual Computer.")
            except Exception as exc:
                logger.debug("Voice loop error: %s", exc)
                time.sleep(1.0)

    threading.Thread(target=_voice_loop, daemon=True).start()


def main() -> int:
    start_backend_thread()
    qt_app = QApplication(sys.argv)
    window = VirtualComputerWindow(
        api_base=f"http://{CONFIG.host}:{CONFIG.port}",
        ws_url=f"ws://{CONFIG.host}:{CONFIG.port}/ws",
    )
    window.show()
    if "--voice" in sys.argv:
        start_voice_bridge(window)
    return qt_app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
