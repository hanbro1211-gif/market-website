# Always Free worker deployment

This branch preserves the existing private media worker and adds a Compose configuration for a Linux host, not the contributor's PC.

## Host requirements
- A Linux VM with at least 6 GiB RAM recommended (ClamAV alone recommends 3–4 GiB), adequate disk and outbound HTTPS.
- Oracle Cloud: use only a shape and storage explicitly eligible for Always Free, within the account's available quota, and never upgrade to a paid account. Capacity and identity verification are subject to Oracle's requirements.
- Docker Engine and the Compose plugin installed on the VM.
- Keep inbound network access limited to the administrator's SSH access; the worker needs no public HTTP endpoint.

## Credentials
Create a root-owned, mode-0600 file at `/etc/mediaflicker/worker.env` on the host containing the existing project URL and the server-only Supabase service-role key. Do not commit it. Use the verified project and existing key; do not generate or rotate a key without authorization.
```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://piddyblzttyuamzcrnux.supabase.co
SUPABASE_SERVICE_ROLE_KEY=REPLACE_ON_VM_ONLY
```

## Run (on the server only)
From the checkout of `deploy/always-free-worker`:
```sh
sudo docker compose -f compose.always-free-worker.yml config --quiet
sudo docker compose -f compose.always-free-worker.yml up -d --build
sudo docker compose -f compose.always-free-worker.yml ps
sudo docker compose -f compose.always-free-worker.yml logs --tail=100 private-worker
```

Confirm that startup verifies the private buckets and malware scanner, then verify a test upload and its watermarked preview. Do not change the production media readiness switch until this succeeds. No Supabase migration, public bucket, or production website modification is part of this branch.

This deployment configuration has not yet been built or exercised on an actual Oracle VM. Always Free instances may be capacity constrained or reclaimed by the provider; the worker is not a guaranteed SLA service.
