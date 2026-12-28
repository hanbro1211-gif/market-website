#!/bin/sh
set -eu
: "${NEXT_PUBLIC_SUPABASE_URL:?Project URL required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?Server-only credential required}"

# Keep signature updates independent from the daemon's local socket configuration.
cat > /tmp/freshclam.conf <<'EOF'
DatabaseDirectory /var/lib/clamav
DatabaseMirror database.clamav.net
DatabaseOwner node
Checks 12
LogTime yes
EOF
freshclam --config-file=/tmp/freshclam.conf --stdout
freshclam --config-file=/tmp/freshclam.conf --daemon --foreground --stdout &

# The clamd daemon and clamdscan client have different configuration parsers.
# Keep the client config minimal: clamd.conf contains daemon-only directives.
cat > /tmp/clamdscan.conf <<'EOF'
LocalSocket /tmp/clamd.sock
EOF

# Load the signature database once and keep the scanner resident between uploads.
cat > /tmp/clamd.conf <<'EOF'
DatabaseDirectory /var/lib/clamav
LogFile /tmp/clamd.log
LogTime yes
Foreground yes
LocalSocket /tmp/clamd.sock
LocalSocketMode 600
FixStaleSocket yes
PidFile /tmp/clamd.pid
MaxThreads 2
MaxQueue 10
MaxFileSize 512M
MaxScanSize 1024M
StreamMaxLength 512M
SelfCheck 3600
EOF
if ! command -v clamd >/dev/null 2>&1 || ! command -v clamdscan >/dev/null 2>&1; then
  echo "ClamAV daemon/client binaries are missing from the worker image." >&2
  exit 1
fi
clamd --version
clamd --config-file=/tmp/clamd.conf --foreground >/tmp/clamd-startup.log 2>&1 &
clamd_pid=$!
tail -F /tmp/clamd.log &
echo "ClamD process started; waiting for its signature database to load."
trap 'kill "$clamd_pid" 2>/dev/null || true' EXIT INT TERM

# Poll readiness explicitly so a slow first signature load is not mistaken for failure.
ready=false
attempt=0
while [ "$attempt" -lt 300 ]; do
  if clamdscan --config-file=/tmp/clamdscan.conf --ping=1 >/tmp/clamd-ping.log 2>&1; then
    ready=true
    break
  fi
  if ! kill -0 "$clamd_pid" 2>/dev/null; then
    break
  fi
  attempt=$((attempt + 1))
  sleep 2
done
if [ "$ready" != "true" ]; then
  echo "ClamD did not become ready; private worker will not start." >&2
  cat /tmp/clamd-startup.log >&2 || true
  cat /tmp/clamd.log >&2 || true
  cat /tmp/clamd-ping.log >&2 || true
  exit 1
fi
echo "ClamD scanner daemon is ready."
exec node dist/private-worker.cjs
