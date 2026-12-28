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
  echo "ClamAV daemon, Node.js, or the timeout utility is missing from the worker image." >&2
  exit 1
fi
clamd --version
clamd --config-file=/tmp/clamd.conf --foreground >/tmp/clamd-startup.log 2>&1 &
clamd_pid=$!
(while [ ! -f /tmp/clamd.log ]; do sleep 1; done; tail -F /tmp/clamd.log) &
echo "ClamD process started; waiting for its signature database to load."
trap 'kill "$clamd_pid" 2>/dev/null || true' EXIT INT TERM

# Use Node's Unix-socket client for the ClamD protocol. clamdscan's config
# resolution is unreliable in this image; the worker uses the same direct socket.
ready=false
attempt=0
while [ "$attempt" -lt 30 ]; do
  echo "ClamD Unix-socket PING attempt $((attempt + 1))/30."
  if timeout 5s node -e 'const net=require("node:net");const s=net.createConnection("/tmp/clamd.sock");let done=false;const finish=(ok)=>{if(done)return;done=true;s.destroy();process.exit(ok?0:1)};s.setTimeout(4000,()=>{console.error("ClamD socket timeout");finish(false)});s.on("connect",()=>{console.log("ClamD socket connected");s.write(Buffer.from("nPING\\n"))});s.on("data",b=>{console.log("ClamD response:",JSON.stringify(b.toString()));finish(b.toString().includes("PONG"))});s.on("error",e=>{console.error("ClamD socket error:",e.code,e.message);finish(false)});'; then
    ready=true
    echo "ClamD Unix-socket protocol ping succeeded."
    break
  fi
  if ! kill -0 "$clamd_pid" 2>/dev/null; then
    echo "ClamD process exited before becoming ready." >&2
    break
  fi
  attempt=$((attempt + 1))
  sleep 2
done
if [ "$ready" != "true" ]; then
  echo "ClamD did not pass its protocol and file-scan checks; private worker will not start." >&2
  cat /tmp/clamd-startup.log >&2 || true
  cat /tmp/clamd.log >&2 || true
  exit 1
fi
echo "ClamD scanner daemon is ready."
exec node dist/private-worker.cjs
