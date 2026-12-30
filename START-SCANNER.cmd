@echo off
setlocal
cd /d "%~dp0"
where docker >nul 2>&1
if errorlevel 1 (
  echo Install Docker Desktop, start it, then run this file again.
  pause
  exit /b 1
)
if not exist .env.worker.local (
  >.env.worker.local echo NEXT_PUBLIC_SUPABASE_URL=https://alxyyreficpgidqkwthk.supabase.co
  >>.env.worker.local echo SUPABASE_SERVICE_ROLE_KEY=
  echo Paste your Supabase service_role key after the = sign, save, and close Notepad.
  start "" /wait notepad.exe .env.worker.local
)
docker compose -f compose.worker.yaml up --build
pause
