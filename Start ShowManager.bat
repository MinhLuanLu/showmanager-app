@echo off
title ShowManager
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First start: installing components, this takes a minute...
  call npm install || (pause & exit /b 1)
)
if not exist dist\index.html (
  echo Building the app...
  call npm run build || (pause & exit /b 1)
)
if not exist data\showmanager.db (
  if exist "..\showmanager_db.accdb" (
    echo Importing data from the old Access database...
    call npm run import
  )
)

rem open the browser after the server has had a moment to start
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:5174"
echo.
echo ShowManager is running at http://localhost:5174
echo Keep this window open while you work. Close it to stop ShowManager.
echo.
call npm start
