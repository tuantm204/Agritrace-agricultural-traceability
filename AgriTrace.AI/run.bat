@echo off
REM Run AI service on Windows. First run creates .venv and installs packages.
cd /d "%~dp0"
if exist ".venv\Scripts\activate.bat" goto :run

echo [1/3] Tao moi truong ao .venv ...
python -m venv .venv
if errorlevel 1 goto :err
call ".venv\Scripts\activate.bat"
echo [2/3] Cai thu vien, lan dau mat 5-15 phut ...
python -m pip install --upgrade pip
pip install -r requirements.txt
if errorlevel 1 goto :err
goto :start

:run
call ".venv\Scripts\activate.bat"

:start
if not exist ".env" copy ".env.example" ".env" >nul
echo [3/3] Mo http://localhost:8000 - API docs: http://localhost:8000/docs
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
pause
goto :eof

:err
echo Loi khi cai dat. Kiem tra Python 3.10+ da cai va co trong PATH.
pause
