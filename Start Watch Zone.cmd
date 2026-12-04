@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 goto ready
if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" (
 set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
 goto ready
)
echo Install Node.js 24 and the dependencies described in README.md.
pause
exit /b 1
:ready
node scripts/start-local.mjs
if errorlevel 1 pause
