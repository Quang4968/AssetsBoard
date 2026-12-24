@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo May chua co Node. Cai tu https://nodejs.org roi bam lai. & pause & exit /b 1)
node mo-board.mjs %*
if errorlevel 1 pause
