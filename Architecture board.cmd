@echo off
rem Double-click to start. The first time, this downloads what the app needs.
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 or newer from https://nodejs.org first. & pause & exit /b 1)
if not exist node_modules (call npm ci || (pause & exit /b 1))
if not exist dist\index.html (call npm run build || (pause & exit /b 1))
title Architecture board
node "%~dp0server\index.mjs" --open || (echo Architecture board did not start. To repair it, open Install in this folder. & pause)
