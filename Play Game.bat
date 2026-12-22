@echo off
title Aiden's Birthday Royale
cd /d "%~dp0"
if not exist "server.js" goto wrongplace
where node >nul 2>nul
if errorlevel 1 goto nonode
if exist "node_modules\express" if exist "node_modules\socket.io" goto run
echo First start: getting the game ready, this can take a minute...
call npm install
if errorlevel 1 goto failed
:run
echo.
echo The game opens in your browser in a few seconds.
echo Keep this window open while you play. Close it to stop the game.
echo.
start "" /min cmd /c "timeout /t 4 /nobreak >nul & start http://localhost:3000"
node server.js
echo.
echo The game has stopped. If it says EADDRINUSE above, another copy is still running: close it and try again.
pause
exit /b
:wrongplace
echo Put this file in the same folder as server.js, then double-click it again.
pause
exit /b
:nonode
echo Node.js is not installed. Get the LTS version from https://nodejs.org then double-click this file again.
pause
exit /b
:failed
echo Setup did not finish. Check your internet connection and try again.
pause
