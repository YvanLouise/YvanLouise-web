@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "LAUNCH_PAUSE=1"

:inspect_arguments
if "%~1"=="" if "%1"=="" goto launch
if "%~1"=="--check" set "LAUNCH_PAUSE=0"
if "%~1"=="--help" set "LAUNCH_PAUSE=0"
if "%~1"=="--no-pause" set "LAUNCH_PAUSE=0"
shift /1
goto inspect_arguments

:launch
title YvanLouise Local Public Site
cd /d "%~dp0" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Could not access workspace: "%~dp0"
  set "LAUNCH_RESULT=1"
  goto finish
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20 or later is required. Install Node.js and try again.
  set "LAUNCH_RESULT=1"
  goto finish
)
node.exe "%~dp0scripts\public-launcher.cjs" %*
set "LAUNCH_RESULT=%ERRORLEVEL%"
if not "%LAUNCH_RESULT%"=="0" (
  echo.
  echo [ERROR] Startup failed. Review the message and log path above.
)

:finish
if not "%LAUNCH_RESULT%"=="0" if "%LAUNCH_PAUSE%"=="1" pause
exit /b %LAUNCH_RESULT%
