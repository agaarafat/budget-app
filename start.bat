@echo off
cd /d "%~dp0"
title Household Budget

rem start.bat        gets the latest version of main, then starts the app
rem start.bat here   starts the code as it is now, on any branch
if /i "%~1"=="updated" goto :run

rem Stop if another copy (for example the old version) is already using port 3001.
netstat -ano | findstr /r /c:":3001 .*LISTENING" >nul
if %errorlevel%==0 (
  echo.
  echo Port 3001 is already in use - probably an older copy of the app is still running.
  echo Close its black command window, or press Ctrl+C in it, then run start.bat again.
  echo.
  pause
  goto :eof
)

rem Optional: back up the data first if a budget-data folder sits next to this one (see README).
if exist "data\budget.db" if exist "..\budget-data\backup.bat" (
  echo Backing up your data...
  call "..\budget-data\backup.bat" auto
)

if /i "%~1"=="here" goto :run

rem The update can replace this file. Windows reads a whole ( ) block before running it,
rem so it is safe to update here and then continue in the new file.
(
  echo Getting the latest version...
  node scripts\update.mjs
  "%~f0" updated
)

:run
echo Installing / updating dependencies...
call npm install --no-audit --no-fund || goto :err

echo Building and starting the app...
start "" http://localhost:3001
call npm start || goto :err
goto :eof

:err
echo.
echo Something failed. Make sure Node.js 22.13 or newer is installed, then send the messages above.
pause
