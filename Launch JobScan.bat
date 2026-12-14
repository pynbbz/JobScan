@echo off
title JobScan Local Workbench
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1"
if errorlevel 1 (
    echo.
    echo JobScan exited with an error. Press any key to close...
    pause >nul
)
