"""Automation control toolbar and AI command bar for JARVIS Virtual Computer."""

from __future__ import annotations

from PySide6.QtCore import Signal
from PySide6.QtWidgets import QHBoxLayout, QLineEdit, QPushButton, QVBoxLayout, QWidget


class AutomationControls(QWidget):
    """Provides Start, Pause, Resume, Emergency Stop, Restart, Screenshot, Clear, and AI Command input."""

    start_clicked = Signal()
    pause_clicked = Signal()
    resume_clicked = Signal()
    stop_clicked = Signal()
    restart_clicked = Signal()
    screenshot_clicked = Signal()
    clear_history_clicked = Signal()
    command_submitted = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(8)

        btn_row = QHBoxLayout()
        btn_row.setSpacing(6)

        self.start_btn = QPushButton("Start Computer")
        self.pause_btn = QPushButton("Pause")
        self.resume_btn = QPushButton("Resume")
        self.stop_btn = QPushButton("EMERGENCY STOP")
        self.restart_btn = QPushButton("Restart Browser")
        self.screenshot_btn = QPushButton("Screenshot")
        self.clear_btn = QPushButton("Clear History")

        self.start_btn.setStyleSheet("background-color: #0284C7; color: #FFFFFF; font-weight: 600; padding: 6px 12px; border-radius: 6px;")
        self.stop_btn.setStyleSheet("background-color: #DC2626; color: #FFFFFF; font-weight: 700; padding: 6px 14px; border-radius: 6px;")

        for b in (
            self.start_btn,
            self.pause_btn,
            self.resume_btn,
            self.stop_btn,
            self.restart_btn,
            self.screenshot_btn,
            self.clear_btn,
        ):
            btn_row.addWidget(b)

        cmd_row = QHBoxLayout()
        cmd_row.setSpacing(6)
        self.cmd_input = QLineEdit()
        self.cmd_input.setPlaceholderText(
            "Give JARVIS a task (e.g. 'Search Google for Python automation' or 'Open Wikipedia')"
        )
        self.cmd_input.setFixedHeight(36)
        self.run_btn = QPushButton("Run Task")
        self.run_btn.setFixedHeight(36)
        self.run_btn.setStyleSheet("background-color: #F59E0B; color: #090D16; font-weight: 600; padding: 0 16px; border-radius: 6px;")

        cmd_row.addWidget(self.cmd_input, stretch=1)
        cmd_row.addWidget(self.run_btn)

        root.addLayout(btn_row)
        root.addLayout(cmd_row)

        self.start_btn.clicked.connect(self.start_clicked.emit)
        self.pause_btn.clicked.connect(self.pause_clicked.emit)
        self.resume_btn.clicked.connect(self.resume_clicked.emit)
        self.stop_btn.clicked.connect(self.stop_clicked.emit)
        self.restart_btn.clicked.connect(self.restart_clicked.emit)
        self.screenshot_btn.clicked.connect(self.screenshot_clicked.emit)
        self.clear_btn.clicked.connect(self.clear_history_clicked.emit)
        self.run_btn.clicked.connect(self._submit)
        self.cmd_input.returnPressed.connect(self._submit)

    def _submit(self) -> None:
        text = self.cmd_input.text().strip()
        if text:
            self.command_submitted.emit(text)
            self.cmd_input.clear()
