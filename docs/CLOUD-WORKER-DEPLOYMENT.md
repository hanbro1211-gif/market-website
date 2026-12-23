# Hosted private media worker (pilot)

This is a separate deployment branch, not the live Next.js website. It contains the existing private worker Dockerfile under the standard root name so a container host can build it automatically. Do not merge this deployment-only root Dockerfile into the web application branch. Keep this branch synchronized with reviewed security fixes from main, and regenerate the root Dockerfile from Dockerfile.private-worker if that file changes.

## Cloud deployment

1. Create a dedicated private background service at a trusted container host (for example Railway), backed by this repository on branch `deploy/cloud-private-worker`. Use the automatically detected root Dockerfile, one replica, and no custom start command, no public HTTP domain, and no public port. Do not deploy the web app or provision another database.
2. Confirm available resources before deployment: the existing worker's recommended container allocation is 4 GB RAM, 2 CPUs, and several GB of disk. Confirm capacity for ClamAV signatures and decoded images/video. A small free tier that cannot meet these requirements is not an approved host. Prefer a trial or explicit approved spending cap for the pilot; do not activate paid usage without the owner's agreement.
3. In the host's own private runtime environment (not GitHub, image build args, chat, logs, or client code), configure `NEXT_PUBLIC_SUPABASE_URL` with the current project URL and `SUPABASE_SERVICE_ROLE_KEY` with the current server-only Supabase key. The Dockerfile already configures `MEDIA_STORAGE_PROVIDER=supabase` and `MEDIA_WORKER_ENABLED=true` for the worker only. Treat the service-role credential as highly privileged and restrict operator access.
4. Keep both original/preview buckets private. Confirm the existing intake and private media queue migrations are present before starting; never reset or recreate the live database.
5. Start the service and verify a successful signature refresh, antivirus startup check, and "Private media worker ready" logs. Require the actual job logs and DB state to confirm processing. The service refuses to process when the scanner is unavailable.
6. Using a disposable JPG and short MP4, verify the existing queued work, clean scanning, generated watermarked previews, original privacy, retry/recovery, and admin moderation. Check resource usage and stop on persistent errors or a depleted trial. Keep payments disabled. Set the website's `MEDIA_PROCESSING_READY=true` only after live tests pass and redeploy the website once.

## Deployment status

This is deployable source preparation, **not** confirmation of a running worker. Hosting account authorization, secure variables, runtime capacity, deployment success, and end-to-end testing must be verified separately. The current website, database, storage paths and queued originals are unchanged.

See [private media pilot](PRIVATE-MEDIA-PILOT.md) for the existing upload and security contract.
