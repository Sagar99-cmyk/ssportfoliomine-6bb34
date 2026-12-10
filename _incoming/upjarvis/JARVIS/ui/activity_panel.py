"""Live Activity Panel and Status Information dock for JARVIS Virtual Computer."""

from __future__ import annotations

from typing import Any

from PySide6.QtWidgets import (
    QFormLayout,
    QGroupBox,
    QLabel,
    QListWidget,
    QVBoxLayout,
    QWidget,
)


class ActivityPanel(QWidget):
    """Displays real-time automation status metrics and chronological action log."""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setMinimumWidth(310)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(10)

        status_box = QGroupBox("Status Information")
        form = QFormLayout(status_box)
        self.lbl_task = QLabel("None")
        self.lbl_site = QLabel("—")
        self.lbl_browser = QLabel("Stopped")
        self.lbl_action = QLabel("Idle")
        self.lbl_duration = QLabel("0.0s")
        self.lbl_screenshot = QLabel("Never")

        for lbl in (
            self.lbl_task,
            self.lbl_site,
            self.lbl_browser,
            self.lbl_action,
            self.lbl_duration,
            self.lbl_screenshot,
        ):
            lbl.setWordWrap(True)

        form.addRow("Current Task:", self.lbl_task)
        form.addRow("Current Website:", self.lbl_site)
        form.addRow("Browser Status:", self.lbl_browser)
        form.addRow("Current Action:", self.lbl_action)
        form.addRow("Task Duration:", self.lbl_duration)
        form.addRow("Last Screenshot:", self.lbl_screenshot)

        log_box = QGroupBox("Activity Feed")
        log_layout = QVBoxLayout(log_box)
        self.log_list = QListWidget()
        log_layout.addWidget(self.log_list)

        layout.addWidget(status_box)
        layout.addWidget(log_box, stretch=1)

    def update_status(self, status: dict[str, Any]) -> None:
        self.lbl_task.setText(str(status.get("current_task", "None")))
        self.lbl_site.setText(str(status.get("current_website") or "—"))
        self.lbl_browser.setText(str(status.get("browser_status", "stopped")).title())
        self.lbl_action.setText(str(status.get("current_action", "Idle")))
        self.lbl_duration.setText(f"{status.get('task_duration', 0.0)}s")
        self.lbl_screenshot.setText(str(status.get("last_screenshot", "Never")))

    def append_activity(self, entry: dict[str, Any]) -> None:
        ts = str(entry.get("timestamp", ""))[11:19]
        action = str(entry.get("action", ""))
        detail = str(entry.get("detail", ""))
        line = f"[{ts}] {action}" + (f" — {detail}" if detail else "")
        self.log_list.addItem(line)
        self.log_list.scrollToBottom()

    def clear_logs(self) -> None:
        self.log_list.clear()
