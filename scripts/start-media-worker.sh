#!/bin/sh
set -eu
: "${SUPABASE_SERVICE_ROLE_KEY:?Required}"
: "${INNGEST_SIGNING_KEY:?Required}"
: "${INNGEST_EVENT_KEY:?Required}"

# Download the current signatures before accepting any media-processing work.
freshclam --stdout

# The worker scans uploads through ClamD's loopback INSTREAM protocol on 127.0.0.1:3310.
# Do not rely on the distro's disabled/default daemon configuration: create a minimal,
# private, TCP-loopback-only config that works when this container runs as the node user.
cat > /tmp/clamd.conf <<'CLAMD_EOF'
DatabaseDirectory /var/lib/clamav
TemporaryDirectory /tmp
LogFile /tmp/clamd.log
LogFileMaxSize 2M
LogTime yes
PidFile /tmp/clamd.pid
Foreground yes
TCPSocket 3310
TCPAddr 127.0.0.1
MaxThreads 2
ReadTimeout 180
CommandReadTimeout 180
StreamMaxLength 200M
CLAMD_EOF

clamd --config-file=/tmp/clamd.conf --foreground &
CLAMD_PID=$!
trap 'kill "$CLAMD_PID" 2>/dev/null || true' EXIT INT TERM

# Require a protocol-level PONG before starting the web/ Inngest endpoint.
node <<'NODE'
const net = require("node:net");
const deadline = Date.now() + 90000;
function ping() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: 3310 });
    let reply = "";
    const finish = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(1500, () => finish(false));
    socket.once("connect", () => socket.write("zPING\\0"));
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.includes("\\0")) finish(reply === "PONG\\0");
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
  console.error("[media-worker] ClamAV did not become ready; refusing to start.");
  process.exit(1);
})();
NODE

# Keep the container fail-closed: no HTTP endpoint is exposed unless ClamD is ready.
npm run start
