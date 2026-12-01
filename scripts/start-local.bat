@echo off
REM Double-click friendly launcher for Windows
cd /d "%~dp0\.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1"
echo.
echo Press any key to close this window (services keep running)...
pause >nul
