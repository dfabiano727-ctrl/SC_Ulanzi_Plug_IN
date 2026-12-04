@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-game-watcher.ps1"
if errorlevel 1 echo Setup failed. See the message above.
pause
