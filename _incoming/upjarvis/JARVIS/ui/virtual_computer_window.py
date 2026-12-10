"""Main PySide6 JARVIS Virtual Computer Desktop Window with WebSocket streaming and permission prompts."""

from __future__ import annotations

import base64
import json
import threading
from typing import Any

import httpx
from PySide6.QtCore import Qt, QUrl, Signal
from PySide6.QtWebSockets import QWebSocket
from PySide6.QtWidgets import (
    QHBoxLayout,
    QMainWindow,
    QMessageBox,
    QSplitter,
    QVBoxLayout,
    QWidget,
)

from .activity_panel import ActivityPanel
from .automation_controls import AutomationControls
from .browser_view import BrowserView


class VirtualComputerWindow(QMainWindow):
    """Separate, independently visible JARVIS Virtual Computer window for Windows 11."""

    show_requested = Signal()

    def __init__(self, api_base: str, ws_url: str) -> None:
        super().__init__()
        self._api = api_base
        self._ws_url = ws_url

        self.setWindowTitle("JARVIS Virtual Computer")
        self.resize(1380, 780)
        self.setStyleSheet(
            "QMainWindow { background-color: #0B0F17; color: #F1F5F9; }"
            "QGroupBox { border: 1px solid #1E293B; border-radius: 8px; margin-top: 8px; padding-top: 14px; font-weight: 600; color: #CBD5E1; }"
            "QGroupBox::title { subcontrol-origin: margin; left: 10px; padding: 0 4px; }"
            "QListWidget { background-color: #070A10; border: 1px solid #1E293B; border-radius: 6px; color: #CBD5E1; font-size: 12px; }"
            "QLineEdit { background-color: #070A10; border: 1px solid #334155; border-radius: 6px; padding: 0 10px; color: #F8FAFC; }"
            "QPushButton { background-color: #1E293B; color: #E2E8F0; border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; }"
            "QPushButton:hover { background-color: #334155; }"
        )

        central = QWidget()
        root = QVBoxLayout(central)
        root.setContentsMargins(12, 12, 12, 12)
        root.setSpacing(10)

        self.controls = AutomationControls()
        self.browser_view = BrowserView()
        self.activity_panel = ActivityPanel()

        splitter = QSplitter(Qt.Orientation.Horizontal)
        splitter.addWidget(self.browser_view)
        splitter.addWidget(self.activity_panel)
        splitter.setStretchFactor(0, 3)
        splitter.setStretchFactor(1, 1)

        root.addWidget(self.controls)
        root.addWidget(splitter, stretch=1)
        self.setCentralWidget(central)

        self._ws = QWebSocket()
        self._ws.connected.connect(lambda: self.browser_view.set_connection_state(True))
        self._ws.disconnected.connect(lambda: self.browser_view.set_connection_state(False))
        self._ws.textMessageReceived.connect(self._on_ws_message)
        self._ws.open(QUrl(self._ws_url))

        self.show_requested.connect(self._bring_to_front)
        self._wire_signals()

    def _bring_to_front(self) -> None:
        self.show()
        self.raise_()
        self.activateWindow()

    def _post_async(self, path: str, payload: dict[str, Any] | None = None) -> None:
        def _run() -> None:
            try:
                with httpx.Client(timeout=20.0) as client:
                    client.post(f"{self._api}{path}", json=payload)
            except Exception:
                pass

        threading.Thread(target=_run, daemon=True).start()

    def _delete_async(self, path: str) -> None:
        def _run() -> None:
            try:
                with httpx.Client(timeout=10.0) as client:
                    client.delete(f"{self._api}{path}")
            except Exception:
                pass

        threading.Thread(target=_run, daemon=True).start()

    def _wire_signals(self) -> None:
        self.controls.start_clicked.connect(lambda: self._post_async("/computer/start"))
        self.controls.pause_clicked.connect(lambda: self._post_async("/task/pause"))
        self.controls.resume_clicked.connect(lambda: self._post_async("/task/resume"))
        self.controls.stop_clicked.connect(lambda: self._post_async("/task/stop"))
        self.controls.restart_clicked.connect(lambda: self._post_async("/computer/restart"))
        self.controls.screenshot_clicked.connect(lambda: self._post_async("/computer/screenshot"))
        self.controls.clear_history_clicked.connect(lambda: self._delete_async("/history"))
        self.controls.command_submitted.connect(
            lambda cmd: self._post_async("/task/command", {"command": cmd})
        )

        self.browser_view.navigate_requested.connect(
            lambda url: self._post_async("/computer/navigate", {"url": url})
        )
        self.browser_view.back_requested.connect(lambda: self._post_async("/computer/back"))
        self.browser_view.forward_requested.connect(lambda: self._post_async("/computer/forward"))
        self.browser_view.refresh_requested.connect(lambda: self._post_async("/computer/refresh"))

        self.browser_view.canvas.clicked_at.connect(
            lambda x, y, btn, clicks: self._ws.sendTextMessage(
                json.dumps({"type": "click", "x": x, "y": y, "button": btn, "clicks": clicks})
            )
        )
        self.browser_view.canvas.scrolled.connect(
            lambda direction: self._ws.sendTextMessage(
                json.dumps({"type": "scroll", "direction": direction})
            )
        )

    def _on_ws_message(self, raw: str) -> None:
        try:
            packet = json.loads(raw)
        except Exception:
            return
        event = packet.get("event")
        data = packet.get("data") or {}

        if event == "frame":
            b64 = data.get("image")
            cursor = data.get("cursor") or {}
            if b64:
                self.browser_view.canvas.update_frame(
                    base64.b64decode(b64),
                    float(cursor.get("x", 512)),
                    float(cursor.get("y", 300)),
                )
        elif event == "cursor":
            self.browser_view.canvas.update_cursor(
                float(data.get("x", 512)),
                float(data.get("y", 300)),
            )
        elif event == "activity":
            entry = data.get("entry")
            status = data.get("status")
            if entry:
                self.activity_panel.append_activity(entry)
            if status:
                self.activity_panel.update_status(status)
                url = status.get("current_website")
                title = status.get("page_title")
                if url:
                    self.browser_view.url_input.setText(str(url))
                if title:
                    self.browser_view.title_label.setText(str(title))
        elif event == "history_cleared":
            self.activity_panel.clear_logs()
        elif event == "permission_request":
            req_id = str(data.get("request_id", ""))
            desc = str(data.get("description", "Approve sensitive browser action?"))
            reply = QMessageBox.question(
                self,
                "JARVIS Permission Required",
                desc,
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            approved = reply == QMessageBox.StandardButton.Yes
            self._ws.sendTextMessage(
                json.dumps(
                    {
                        "type": "permission_response",
                        "request_id": req_id,
                        "approved": approved,
                    }
                )
            )
