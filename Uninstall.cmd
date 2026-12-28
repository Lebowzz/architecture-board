@echo off
rem Double-click to remove Architecture board. Your boards stay.
title Uninstall Architecture board
cd /d "%SystemRoot%"
rem One line on purpose: this file is gone when the first part is done.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install.ps1" -Uninstall %* && (pause & exit 0) || (pause & exit 1)
