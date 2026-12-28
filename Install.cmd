@echo off
rem Double-click to install or repair Architecture board. It asks before every extra.
if not exist "%~dp0installer\install.ps1" (echo Unpack the whole ZIP file first: right-click it and choose Extract All. Then open Install in the new folder. & pause & exit /b 1)
title Install Architecture board
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install.ps1" %* && (pause & exit /b 0) || (pause & exit /b 1)
