#!/bin/sh
set -eu
: "${NEXT_PUBLIC_SUPABASE_URL:?Project URL required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?Server-only credential required}"
# No HTTP listener and no Inngest keys. Fail closed if signatures cannot be refreshed.
freshclam --stdout
freshclam --daemon --foreground --stdout &
exec node dist/private-worker.cjs
