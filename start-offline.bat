@echo off
title Glitch Values (AMGV) - Offline Local Server
echo ============================================
echo   Glitch Values (AMGV) - Starting Server
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed! Download Node.js 20+ from https://nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Installing dependencies (first time only)...
  call npm install
)
echo.
echo Open http://localhost:3000 in your browser!
echo Press Ctrl+C to stop the server.
echo.
start "" "http://localhost:3000"
call npm start
pause
