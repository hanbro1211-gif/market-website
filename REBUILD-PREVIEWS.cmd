@echo off
cd /d "%~dp0"
if not exist .env.worker.local (
  echo Run START-SCANNER.cmd once first.
  pause
  exit /b 1
)
docker compose -f compose.worker.yaml run --build --rm -e REBUILD_PREVIEWS=true private-media
pause
