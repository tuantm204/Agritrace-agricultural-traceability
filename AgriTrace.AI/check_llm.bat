@echo off
cd /d %~dp0
if exist ".venv\Scripts\activate.bat" call ".venv\Scripts\activate.bat"
python -m pip show httpx >nul 2>&1 || python -m pip install httpx pillow
python tools\check_llm.py %*
pause
