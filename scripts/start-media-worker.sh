#!/bin/sh
set -eu
: "${SUPABASE_SERVICE_ROLE_KEY:?Required}"
: "${INNGEST_SIGNING_KEY:?Required}"
: "${INNGEST_EVENT_KEY:?Required}"
# Fail closed without a signature database. Keep signatures updated in background.
freshclam --stdout
freshclam --daemon --foreground --stdout &
exec npm run start
