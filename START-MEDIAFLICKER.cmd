@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Install Node.js LTS, then reopen this file.
  pause
  exit /b 1
)
if not exist node_modules\.bin\next.cmd (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failure
)
if not exist .env.local (
  copy /y .env.example .env.local >nul
  echo Enter the current Supabase project URL and public key in the file that opens. Save and close Notepad.
  start "" /wait notepad.exe ".env.local"
)
call npm.cmd run check:connection
if errorlevel 1 (
  echo The checks above explain the connection issue. The website will open in limited mode.
)
echo Open the Local address shown below in your browser.
call npm.cmd run dev
goto end
:failure
echo Dependency installation failed. Please check your internet connection and Node.js version.
pause
exit /b 1
:end
pause
