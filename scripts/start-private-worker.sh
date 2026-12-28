#!/bin/sh
set -eu
: "${NEXT_PUBLIC_SUPABASE_URL:?Project URL required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?Server-only credential required}"

# Refresh signatures before the worker starts. A one-shot scanner avoids the
# broken clamd socket startup path while retaining full malware scanning.
cat > /tmp/freshclam.conf <<'EOF'
DatabaseDirectory /var/lib/clamav
DatabaseMirror database.clamav.net
DatabaseOwner node
Checks 12
LogTime yes
EOF
freshclam --config-file=/tmp/freshclam.conf --stdout

if ! command -v clamscan >/dev/null 2>&1; then
  echo "ClamAV clamscan is missing from the worker image." >&2
  exit 1
fi

printf '%s\n' 'MediaFlicker benign scanner health check' > /tmp/clamd-health.txt
echo "Running a real ClamAV clean-file scan before starting the private worker."
if ! timeout 120s clamscan --database=/var/lib/clamav --no-summary --infected --max-filesize=512M --max-scansize=1024M /tmp/clamd-health.txt >/tmp/clamscan-health.log 2>&1; then
  echo "ClamAV failed its clean-file health scan; private worker will not start." >&2
  cat /tmp/clamscan-health.log >&2 || true
  exit 1
fi
echo "ClamAV clean-file health scan succeeded."
exec node dist/private-worker.cjs
