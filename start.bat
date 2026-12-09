@echo off
title Beam
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)
rem Optional: remove "rem" from the next line to require a PIN on every device.
rem set PIN=1234
node server.js
pause
