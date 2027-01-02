#!/bin/bash
set -euo pipefail
: "${SUPABASE_SERVICE_ROLE_KEY:?Required}"
: "${INNGEST_SIGNING_KEY:?Required}"
: "${INNGEST_EVENT_KEY:?Required}"

# Download the current signatures before accepting any media-processing work.
freshclam --stdout

# Run ClamD as the same unprivileged user as the worker and expose its startup
# diagnostics to Railway if it cannot bind or load the signature database.
command -v clamd
clamd --version
cat > /tmp/clamd.conf <<'CLAMD_EOF'
DatabaseDirectory /var/lib/clamav
TemporaryDirectory /tmp
LogFile /tmp/clamd.log
LogFileMaxSize 2M
LogTime yes
PidFile /tmp/clamd.pid
Foreground yes
User node
TCPSocket 3310
TCPAddr 127.0.0.1
MaxThreads 2
ReadTimeout 180
CommandReadTimeout 180
StreamMaxLength 200M
CLAMD_EOF

clamd --config-file=/tmp/clamd.conf --foreground >/tmp/clamd-process.log 2>&1 &
CLAMD_PID=$!

cleanup() {
  for pid in "${WEB_PID:-}" "${WORKER_PID:-}" "${CLAMD_PID:-}"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
}
trap cleanup EXIT INT TERM

# Require a protocol-level PONG before starting the web/Inngest endpoint.
if ! node <<'NODE'
const net = require("node:net");
const deadline = Date.now() + 300000;
function ping() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: 3310 });
    let reply = "";
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1500, () => finish(false));
    socket.once("connect", () => socket.write("zPING\0"));
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.includes("\0")) finish(reply === "PONG\0");
    });
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(false));
  });
}
(async () => {
  while (Date.now() < deadline) {
    if (await ping()) {
      console.log("[media-worker] ClamAV is ready (PING/PONG).");
      process.exit(0);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  console.error("[media-worker] ClamAV did not become ready within five minutes; refusing to start.");
  process.exit(1);
})().catch((error) => {
  console.error("[media-worker] ClamAV readiness check failed:", error);
  process.exit(1);
});
NODE
then
  echo "[media-worker] ClamAV process output:" >&2
  cat /tmp/clamd-process.log >&2 || true
  echo "[media-worker] ClamAV daemon log:" >&2
  cat /tmp/clamd.log >&2 || true
  exit 1
fi

# Start the actual polling process as well as the HTTP/Inngest endpoint.
# Previously this image only ran "next start", so no process updated
# worker_heartbeats or claimed private-media jobs.
node /app/dist/private-worker.cjs &
WORKER_PID=$!
npm run start &
WEB_PID=$!

# Treat either process exiting as a container failure so Railway restarts
# the complete worker instead of leaving uploads waiting indefinitely.
wait -n "$WORKER_PID" "$WEB_PID"
