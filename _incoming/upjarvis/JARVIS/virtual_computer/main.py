"""FastAPI + WebSocket backend entrypoint for JARVIS Virtual Computer."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from core.ai_planner import AIPlanner
from .ai_tools import VirtualComputerTools
from .browser_worker import BrowserWorker
from .config import CONFIG
from .database import HistoryDatabase
from .permissions import PermissionManager
from .task_manager import TaskManager
from .websocket_manager import WebSocketManager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

ws_manager = WebSocketManager()
db = HistoryDatabase(CONFIG.db_path)
permissions = PermissionManager()
browser_worker = BrowserWorker(ws_manager=ws_manager, db=db, permissions=permissions)
task_manager = TaskManager(browser=browser_worker, db=db, permissions=permissions)
vc_tools = VirtualComputerTools(browser=browser_worker, tasks=task_manager)
ai_planner = AIPlanner(tools=vc_tools)


async def _on_permission_prompt(payload: dict[str, str]) -> None:
    await ws_manager.broadcast_json("permission_request", payload)


permissions.set_prompt_callback(_on_permission_prompt)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await task_manager.stop_task()
    await browser_worker.stop()


app = FastAPI(title="JARVIS Virtual Computer API", lifespan=lifespan)


class CommandRequest(BaseModel):
    command: str


class NavigateRequest(BaseModel):
    url: str


class PermissionDecision(BaseModel):
    request_id: str
    approved: bool


@app.get("/health")
async def health() -> dict[str, Any]:
    return {"ok": True, "browser_status": browser_worker.status}


@app.post("/computer/start")
async def start_computer() -> dict[str, str]:
    await browser_worker.start()
    return {"status": browser_worker.status}


@app.post("/computer/stop")
async def stop_computer() -> dict[str, str]:
    await task_manager.stop_task()
    await browser_worker.stop()
    return {"status": browser_worker.status}


@app.post("/computer/restart")
async def restart_computer() -> dict[str, str]:
    await task_manager.stop_task()
    await browser_worker.restart()
    return {"status": browser_worker.status}


@app.post("/computer/navigate")
async def navigate(req: NavigateRequest) -> dict[str, Any]:
    try:
        return await browser_worker.open_website(req.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/computer/back")
async def back() -> dict[str, Any]:
    return await browser_worker.go_back()


@app.post("/computer/forward")
async def forward() -> dict[str, Any]:
    return await browser_worker.go_forward()


@app.post("/computer/refresh")
async def refresh() -> dict[str, Any]:
    return await browser_worker.refresh()


@app.post("/computer/screenshot")
async def screenshot() -> dict[str, Any]:
    frame = await browser_worker.capture_snapshot()
    return {"captured": frame is not None, "image": frame}


@app.post("/task/command")
async def run_command(req: CommandRequest) -> dict[str, Any]:
    if not req.command.strip():
        raise HTTPException(status_code=400, detail="Command cannot be empty.")

    async def _run(task_id: int) -> str:
        await browser_worker.emit_status("Planning task", req.command, task_id)
        return await ai_planner.execute_command(req.command)

    task_id = task_manager.launch_task(req.command.strip(), _run)
    return {"task_id": task_id, "status": "started"}


@app.post("/task/pause")
async def pause_task() -> dict[str, str]:
    return await task_manager.pause_task()


@app.post("/task/resume")
async def resume_task() -> dict[str, str]:
    return await task_manager.resume_task()


@app.post("/task/stop")
async def stop_task() -> dict[str, str]:
    return await task_manager.stop_task()


@app.post("/permissions/resolve")
async def resolve_permission(decision: PermissionDecision) -> dict[str, bool]:
    ok = permissions.resolve_approval(decision.request_id, decision.approved)
    return {"resolved": ok}


@app.get("/history")
async def history() -> dict[str, Any]:
    return {
        "tasks": db.get_recent_tasks(),
        "activity": db.get_recent_activity(),
    }


@app.delete("/history")
async def clear_history() -> dict[str, bool]:
    db.clear_history()
    await ws_manager.broadcast_json("history_cleared", {})
    return {"cleared": True}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "permission_response":
                permissions.resolve_approval(
                    str(data.get("request_id", "")),
                    bool(data.get("approved", False)),
                )
            elif msg_type == "click" and browser_worker.page:
                await browser_worker.click_coordinates(
                    float(data.get("x", 512)),
                    float(data.get("y", 300)),
                    button=str(data.get("button", "left")),
                    clicks=int(data.get("clicks", 1)),
                )
            elif msg_type == "scroll" and browser_worker.page:
                await browser_worker.scroll_page(str(data.get("direction", "down")))
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
