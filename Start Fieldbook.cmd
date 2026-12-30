@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "dist\Fieldbook.html" (
  node scripts\build.mjs
  if errorlevel 1 (
    echo Could not build Fieldbook. Node.js 22 or later is required.
    pause
    exit /b 1
  )
)
start "" "%~dp0dist\Fieldbook.html"
