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
LocalSocketMode 666
FixStaleSocket yes
PidFile /tmp/clamd.pid
MaxThreads 2
MaxQueue 10
MaxFileSize 512M
MaxScanSize 1024M
StreamMaxLength 512M
SelfCheck 3600
EOF
if ! command -v clamd >/dev/null 2>&1 || ! command -v clamdscan >/dev/null 2>&1 || ! command -v timeout >/dev/null 2>&1; then
  echo "ClamAV daemon/client or the timeout utility is missing from the worker image." >&2
  exit 1
fi
clamd --version
clamd --config-file=/tmp/clamd.conf --foreground >/tmp/clamd-startup.log 2>&1 &
clamd_pid=$!
(while [ ! -f /tmp/clamd.log ]; do sleep 1; done; tail -F /tmp/clamd.log) &
echo "ClamD process started; waiting for its signature database to load."
trap 'kill "$clamd_pid" 2>/dev/null || true' EXIT INT TERM

# First prove the daemon protocol responds, then prove a real streamed file scan works.
# PING isolates a socket/protocol failure from a file-path or scan-transport failure.
printf '%s\n' 'MediaFlicker benign scanner health check' > /tmp/clamd-health.txt
ready=false
attempt=0
while [ "$attempt" -lt 30 ]; do
  echo "ClamD protocol ping attempt $((attempt + 1))/30."
  if timeout 5s clamdscan --config-file=/tmp/clamdscan.conf --ping=1 >/tmp/clamd-ping.log 2>&1; then
    echo "ClamD protocol ping succeeded."
    if timeout 30s clamdscan --config-file=/tmp/clamdscan.conf --no-summary /tmp/clamd-health.txt >/tmp/clamd-health-scan.log 2>&1; then
      ready=true
      echo "ClamD streamed health scan succeeded."
      break
    fi
    echo "ClamD answered PING but streamed file scan failed:"
    cat /tmp/clamd-health-scan.log
  else
    echo "ClamD protocol ping failed:"
    cat /tmp/clamd-ping.log
  fi
  if ! kill -0 "$clamd_pid" 2>/dev/null; then
    break
  fi
  attempt=$((attempt + 1))
  sleep 2
done
if [ "$ready" != "true" ]; then
  echo "ClamD did not pass its protocol and file-scan checks; private worker will not start." >&2
  cat /tmp/clamd-startup.log >&2 || true
  cat /tmp/clamd.log >&2 || true
  cat /tmp/clamd-ping.log >&2 || true
  cat /tmp/clamd-health-scan.log >&2 || true
  exit 1
fi
echo "ClamD scanner daemon is ready."
exec node dist/private-worker.cjs
