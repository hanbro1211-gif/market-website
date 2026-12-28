#!/bin/sh
set -eu
: "${NEXT_PUBLIC_SUPABASE_URL:?Project URL required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?Server-only credential required}"

cat > /tmp/freshclam.conf <<'EOF'
DatabaseDirectory /var/lib/clamav
DatabaseMirror database.clamav.net
DatabaseOwner node
Checks 12
LogTime yes
EOF
freshclam --config-file=/tmp/freshclam.conf --stdout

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

if ! command -v clamd >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1 || ! command -v timeout >/dev/null 2>&1; then
  echo "ClamAV daemon, Node.js, or timeout is missing from the worker image." >&2
  exit 1
fi
clamd --version
clamd --config-file=/tmp/clamd.conf --foreground >/tmp/clamd-startup.log 2>&1 &
clamd_pid=$!
(while [ ! -f /tmp/clamd.log ]; do sleep 1; done; tail -F /tmp/clamd.log) &
echo "ClamD started; loading signatures before worker startup."
trap 'kill "$clamd_pid" 2>/dev/null || true' EXIT INT TERM

ready=false
attempt=0
while [ "$attempt" -lt 60 ]; do
  echo "ClamD Unix-socket PING attempt $((attempt + 1))/60."
  if timeout 5s node -e 'const net=require("node:net");const s=net.createConnection("/tmp/clamd.sock");let done=false;const finish=(ok)=>{if(done)return;done=true;s.destroy();process.exit(ok?0:1)};s.setTimeout(4000,()=>{console.error("PING timed out");finish(false)});s.on("connect",()=>{console.log("socket connected");s.write(Buffer.from("zPING\\0"))});s.on("data",b=>{console.log("daemon replied:",JSON.stringify(b.toString()));finish(b.toString().includes("PONG"))});s.on("error",e=>{console.error("socket error:",e.code,e.message);finish(false)});'; then
    ready=true
    echo "ClamD protocol PING succeeded."
    break
  fi
  if ! kill -0 "$clamd_pid" 2>/dev/null; then
    echo "ClamD exited before becoming ready." >&2
    cat /tmp/clamd-startup.log >&2 || true
    break
  fi
  attempt=$((attempt + 1))
  sleep 2
done
if [ "$ready" != "true" ]; then
  echo "ClamD did not become responsive; private worker will not start." >&2
  cat /tmp/clamd-startup.log >&2 || true
  cat /tmp/clamd.log >&2 || true
  exit 1
fi
echo "ClamD scanner daemon is ready."
exec node dist/private-worker.cjs
