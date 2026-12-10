"""Live 1024x600 Chromium stream viewport with address bar, nav buttons, and visible cursor indicator."""

from __future__ import annotations

from PySide6.QtCore import Qt, QPointF, Signal
from PySide6.QtGui import QColor, QImage, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QProgressBar,
    QPushButton,
    QVBoxLayout,
    QWidget,
)


class StreamCanvas(QLabel):
    """Displays JPEG frames with an animated overlay cursor indicator and forwards clicks."""

    clicked_at = Signal(float, float, str, int)
    scrolled = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setMinimumSize(640, 375)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setStyleSheet(
            "background-color: #060911; border: 1px solid #1E293B; border-radius: 10px; color: #94A3B8;"
        )
        self.setText("Virtual Browser Offline — Click 'Start Computer' to launch Chromium")
        self._raw_pixmap: QPixmap | None = None
        self._cursor_x: float = 512.0
        self._cursor_y: float = 300.0
        self._viewport_w = 1024.0
        self._viewport_h = 600.0

    def update_frame(self, jpeg_bytes: bytes, cursor_x: float, cursor_y: float) -> None:
        img = QImage.fromData(jpeg_bytes, "JPEG")
        if img.isNull():
            return
        self._raw_pixmap = QPixmap.fromImage(img)
        self._cursor_x = cursor_x
        self._cursor_y = cursor_y
        self._render_composite()

    def update_cursor(self, cursor_x: float, cursor_y: float) -> None:
        self._cursor_x = cursor_x
        self._cursor_y = cursor_y
        if self._raw_pixmap is not None:
            self._render_composite()

    def _render_composite(self) -> None:
        if not self._raw_pixmap:
            return
        scaled = self._raw_pixmap.scaled(
            self.size(),
            Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation,
        )
        painter = QPainter(scaled)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        sx = (self._cursor_x / self._viewport_w) * scaled.width()
        sy = (self._cursor_y / self._viewport_h) * scaled.height()

        # Visible golden-crimson virtual pointer halo & pointer tip
        painter.setPen(QPen(QColor("#F59E0B"), 2))
        painter.setBrush(QColor(245, 158, 11, 55))
        painter.drawEllipse(QPointF(sx, sy), 11, 11)

        painter.setPen(QPen(QColor("#FFFFFF"), 1.5))
        painter.setBrush(QColor("#EF4444"))
        painter.drawEllipse(QPointF(sx, sy), 4.5, 4.5)
        painter.end()

        self.setPixmap(scaled)

    def resizeEvent(self, event) -> None:  # type: ignore[override]
        super().resizeEvent(event)
        self._render_composite()

    def mousePressEvent(self, event) -> None:  # type: ignore[override]
        pix = self.pixmap()
        if not pix:
            return
        ox = (self.width() - pix.width()) / 2
        oy = (self.height() - pix.height()) / 2
        rx = (event.position().x() - ox) / max(1, pix.width())
        ry = (event.position().y() - oy) / max(1, pix.height())
        if 0.0 <= rx <= 1.0 and 0.0 <= ry <= 1.0:
            btn = "right" if event.button() == Qt.MouseButton.RightButton else "left"
            self.clicked_at.emit(rx * self._viewport_w, ry * self._viewport_h, btn, 1)

    def wheelEvent(self, event) -> None:  # type: ignore[override]
        direction = "up" if event.angleDelta().y() > 0 else "down"
        self.scrolled.emit(direction)


class BrowserView(QWidget):
    """Main Browser View with address bar, navigation controls, loading bar, and live viewport."""

    navigate_requested = Signal(str)
    back_requested = Signal()
    forward_requested = Signal()
    refresh_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)

        nav_bar = QHBoxLayout()
        nav_bar.setSpacing(6)

        self.back_btn = QPushButton("←")
        self.forward_btn = QPushButton("→")
        self.refresh_btn = QPushButton("↻")
        for btn in (self.back_btn, self.forward_btn, self.refresh_btn):
            btn.setFixedSize(34, 34)

        self.url_input = QLineEdit()
        self.url_input.setPlaceholderText("Enter URL (e.g. https://www.google.com)")
        self.url_input.setFixedHeight(34)

        self.go_btn = QPushButton("Go")
        self.go_btn.setFixedHeight(34)

        self.conn_label = QLabel("Disconnected")
        self.conn_label.setStyleSheet("color: #94A3B8; font-size: 12px; padding: 0 6px;")

        nav_bar.addWidget(self.back_btn)
        nav_bar.addWidget(self.forward_btn)
        nav_bar.addWidget(self.refresh_btn)
        nav_bar.addWidget(self.url_input, stretch=1)
        nav_bar.addWidget(self.go_btn)
        nav_bar.addWidget(self.conn_label)

        self.title_label = QLabel("Untitled Page")
        self.title_label.setStyleSheet("color: #E2E8F0; font-size: 13px; font-weight: 600;")

        self.loading_bar = QProgressBar()
        self.loading_bar.setFixedHeight(3)
        self.loading_bar.setTextVisible(False)
        self.loading_bar.setRange(0, 100)
        self.loading_bar.setValue(0)

        self.canvas = StreamCanvas()

        layout.addLayout(nav_bar)
        layout.addWidget(self.title_label)
        layout.addWidget(self.loading_bar)
        layout.addWidget(self.canvas, stretch=1)

        self.back_btn.clicked.connect(self.back_requested.emit)
        self.forward_btn.clicked.connect(self.forward_requested.emit)
        self.refresh_btn.clicked.connect(self.refresh_requested.emit)
        self.go_btn.clicked.connect(self._emit_url)
        self.url_input.returnPressed.connect(self._emit_url)

    def _emit_url(self) -> None:
        url = self.url_input.text().strip()
        if url:
            self.navigate_requested.emit(url)

    def set_connection_state(self, connected: bool) -> None:
        if connected:
            self.conn_label.setText("Connected")
            self.conn_label.setStyleSheet("color: #34D399; font-size: 12px; padding: 0 6px;")
        else:
            self.conn_label.setText("Disconnected")
            self.conn_label.setStyleSheet("color: #F87171; font-size: 12px; padding: 0 6px;")
