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

# Load the signature database once and keep the scanner resident between uploads.
cat > /tmp/clamd.conf <<'EOF'
DatabaseDirectory /var/lib/clamav
LogFile /dev/stdout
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
clamd --config-file=/tmp/clamd.conf --foreground &
clamd_pid=$!
trap 'kill "$clamd_pid" 2>/dev/null || true' EXIT INT TERM

# Allow a slow first signature load, but never start the job poller without a live daemon.
if ! clamdscan --config-file=/tmp/clamd.conf --ping=300:2; then
  echo "ClamD did not become ready; private worker will not start." >&2
  exit 1
fi
echo "ClamD scanner daemon is ready."
exec node dist/private-worker.cjs
