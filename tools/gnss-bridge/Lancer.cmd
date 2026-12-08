@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv
  if errorlevel 1 (
    echo Installer Python 3.11 ou 3.12 depuis python.org puis relancer.
    pause
    exit /b 1
  )
)
if not exist ".venv\dependencies.ok" (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 (
    pause
    exit /b 1
  )
  type nul > ".venv\dependencies.ok"
)
".venv\Scripts\python.exe" -u bridge.py
pause
