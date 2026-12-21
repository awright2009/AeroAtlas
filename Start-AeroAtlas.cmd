@echo off
setlocal
cd /d "%~dp0"
if not "%~1"=="" set "AEROATLAS_DATA=%~f1"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" tools\offline.py
) else (
  py -3 tools\offline.py
)
if errorlevel 1 pause
