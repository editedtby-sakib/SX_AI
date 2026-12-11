@echo off
rem Opens the SX AI desktop app (its own window, no browser).
cd /d "%~dp0backend"
if not exist ".venv\Scripts\pythonw.exe" (
  echo SX AI is not set up yet. Double-click setup.bat first.
  pause
  exit /b 1
)
start "" ".venv\Scripts\pythonw.exe" desktop.py
