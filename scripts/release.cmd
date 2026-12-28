@echo off
title Release Rook
cd /d "%~dp0.."
call npm run --silent release
echo.
pause
