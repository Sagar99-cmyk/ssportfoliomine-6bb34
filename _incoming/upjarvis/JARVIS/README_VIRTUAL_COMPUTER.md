# JARVIS Virtual Computer — Windows 11 Setup & Startup Guide

## Prerequisites
- Windows 11 (Intel Core i5-1335U / Intel Iris Xe / 8 GB RAM)
- Python 3.12+

## 1. Windows PowerShell Installation
```powershell
cd JARVIS
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium
```

## 2. Configure AI API Key (Gemini or OpenRouter)
Do not hardcode keys in source files. Set them in your PowerShell session:
```powershell
# Option A: Gemini
$env:JARVIS_AI_PROVIDER = "gemini"
$env:GEMINI_API_KEY = "YOUR_GEMINI_API_KEY"

# Option B: OpenRouter
# $env:JARVIS_AI_PROVIDER = "openrouter"
# $env:OPENROUTER_API_KEY = "YOUR_OPENROUTER_API_KEY"
```

## 3. Launch JARVIS Virtual Computer Window
```powershell
# Desktop GUI + FastAPI + WebSocket backend
python -m core.assistant

# Or with live microphone voice trigger enabled
python -m core.assistant --voice
```

## 4. Run Automated Safety & Database Tests
```powershell
python -m unittest test_virtual_computer.py -v
```
