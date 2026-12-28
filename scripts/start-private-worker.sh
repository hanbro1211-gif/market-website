#!/bin/sh
set -eu
: "${NEXT_PUBLIC_SUPABASE_URL:?Project URL required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?Server-only credential required}"

for bin in clamd freshclam node; do
  command -v "$bin" >/dev/null 2>&1 || { echo "$bin is missing from the worker image." >&2; exit 1; }
done

# Report the container memory limit: ClamAV's official signatures need well over 1 GB.
limit=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo unknown)
case "$limit" in
  ''|*[!0-9]*) echo "Container memory limit: unknown/unlimited." ;;
  *)
    mb=$((limit / 1048576))
    echo "Container memory limit: ${mb} MB."
    if [ "$mb" -lt 3072 ]; then
      echo "WARNING: below ClamAV's recommended 3 GB; clamd may be killed while loading signatures." >&2
    fi ;;
esac

# TestDatabases/ConcurrentDatabaseReload off: avoid holding two signature engines in memory.
cat > /tmp/freshclam.conf <<'EOC'
DatabaseDirectory /var/lib/clamav
DatabaseMirror database.clamav.net
DatabaseOwner node
TestDatabases no
LogTime yes
EOC
freshclam --config-file=/tmp/freshclam.conf --stdout

cat > /tmp/clamd.conf <<'EOC'
DatabaseDirectory /var/lib/clamav
LogTime yes
Foreground yes
TCPAddr 127.0.0.1
TCPSocket 3310
MaxThreads 2
MaxQueue 10
MaxFileSize 512M
MaxScanSize 1024M
StreamMaxLength 512M
SelfCheck 3600
ConcurrentDatabaseReload no
EOC

clamd --version
clamd --config-file=/tmp/clamd.conf --foreground &
clamd_pid=$!
node_pid=
trap 'kill $clamd_pid $node_pid 2>/dev/null || true' EXIT
trap 'kill $clamd_pid $node_pid 2>/dev/null || true; exit 0' INT TERM

clamd_died() {
  status=0
  wait "$clamd_pid" || status=$?
  echo "ClamD exited with status $status." >&2
  if [ "$status" -eq 137 ]; then
    echo "Status 137 means it was killed, usually for running out of memory. Raise the service memory limit." >&2
  fi
  exit 1
}

# ClamD opens port 3310 only AFTER loading signatures, so refused connections are
# normal until then. Wait by elapsed time and require a real PING -> PONG.
timeout_s=${CLAMD_STARTUP_TIMEOUT:-600}
started=$(date +%s)
until node -e 'const s=require("node:net").createConnection({host:"127.0.0.1",port:3310});let r="";s.setTimeout(4000,()=>process.exit(1));s.on("connect",()=>s.write("zPING\0"));s.on("data",d=>{r+=d;if(r.includes("\0"))process.exit(r==="PONG\0"?0:1)});s.on("error",()=>process.exit(1));s.on("close",()=>process.exit(1));'; do
  kill -0 "$clamd_pid" 2>/dev/null || clamd_died
  elapsed=$(($(date +%s) - started))
  if [ "$elapsed" -ge "$timeout_s" ]; then
    echo "ClamD gave no PONG within ${timeout_s}s; private worker will not start." >&2
    exit 1
  fi
  echo "Waiting for ClamD to load signatures (${elapsed}s)."
  sleep 5
done
echo "ClamD answered PING with PONG after $(($(date +%s) - started))s."

node dist/private-worker.cjs &
node_pid=$!

# Supervise both: if either stops, exit non-zero so Railway restarts the service.
last_update=$(date +%s)
while kill -0 "$node_pid" 2>/dev/null; do
  kill -0 "$clamd_pid" 2>/dev/null || clamd_died
  if [ $(($(date +%s) - last_update)) -ge 21600 ]; then
    freshclam --config-file=/tmp/freshclam.conf --stdout || echo "Signature update failed; will retry." >&2
    last_update=$(date +%s)
  fi
  sleep 5
done
status=0
wait "$node_pid" || status=$?
echo "Media worker stopped with status $status." >&2
exit 1
