@echo off
title Rook users
chcp 65001 >nul
cd /d "%~dp0.."
call npm run --silent users
echo.
pause
