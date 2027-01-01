@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "dist\Matchmappe.html" (
  node scripts\build.mjs
  if errorlevel 1 (
    echo Could not build Matchmappe. Node.js 22 or later is required.
    pause
    exit /b 1
  )
)
start "" "%~dp0dist\Matchmappe.html"
