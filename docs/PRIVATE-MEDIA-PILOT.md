# Private MediaFlicker pilot: no separate storage or queue subscription

This is a limited, non-commercial test. The new local worker polls the existing Supabase database; it does not need Inngest, an S3 key, a public IP, or a web server. It uses existing private buckets, does not move original files, and automatically picks up completed blocked/pending uploads. One container handles one job at a time. A 20-minute claim lease allows crash recovery. An invalid, infected, or failed original remains private; it is not automatically deleted or published. Contributors still must submit and staff must review.

## Setup steps for the operator

1. Confirm the existing buckets `mediaflicker-originals` and `mediaflicker-previews` remain private and that the previous intake migration has been applied. Do not run reset.sql/setup_all.sql or alter existing permissions broadly.
2. Apply only `supabase/migrations/20261223010000_private_media_worker.sql` using Supabase SQL Editor. It's additive and needs the previous test-intake migration.
3. In Vercel server-only production environment settings set `MEDIA_STORAGE_PROVIDER=supabase` and `SUPABASE_SERVICE_ROLE_KEY` to the actual server-only Supabase secret/service role. Never prefix it NEXT_PUBLIC_, paste in chats, push to GitHub, or use it in a client browser. Leave `MEDIA_PROCESSING_READY=false` until tested. Redeploy once. Do not set MEDIA_WORKER_ENABLED on Vercel.
4. Run on a trusted Linux or Windows Docker host with 4 GB RAM available to the container, 2 CPU cores, and a few GB of disk. Clone the current repository and create the ignored local file `.env.worker.local` containing:
   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SECRET
   ```
   Replace placeholders privately (no secrets in terminal command arguments, build args, or Git). The service role is highly privileged; run only on a trusted host. From the repo root: `docker compose -f compose.worker.yaml up --build -d`. Docker host must be on and online; no container port is published. Check `docker compose -f compose.worker.yaml logs --tail 50`; require the ready message and successful jobs. To stop, `docker compose -f compose.worker.yaml down` (do not add -v). Refresh the image regularly for media decoder and antivirus patches.
5. Initial startup refreshes ClamAV and scans a benign probe; worker refuses to start if it cannot scan or either bucket is public. Job checks size, scans entire original, validates file signature, produces baked-in branded thumbnail and larger preview with Sharp; videos use FFmpeg to create a silent, watermarked preview and posters. The original is preserved with SHA-256. DB commits preview pointers/scan/success atomically only when expected derivative objects exist. Failed scan never marks success. Recheck scanner updates and worker logs regularly; only authorized staff can handle rejected files.
6. Use one disposable JPG and one short MP4 with a real contributor test account. Observe blocked → running → succeeded, scan clean, preview renders, watermark on both thumbnail and preview, private original inaccessible unsigned, status stays uploading until contributor submission. Test rejection reason, edit/resubmit, admin approval, public watermarked derivative only. Test retry/interrupt/recovery, and unauthorized accounts. Do not publish valuable or commercial work until a trusted host and end-to-end verification are in place.
7. Keep test quota (3 reserved assets per contributor, 12 total, 50 MB per original, SVG 10 MB). Supabase free storage is not a scalable production media store. Only after live checks pass set MEDIA_PROCESSING_READY=true to allow retries in the app. Automatic polling does not depend on this frontend flag. Avoid S3 multipart uploads in this mode.

## Branded registration verification

The built-in Supabase sender is a limited testing service. Set up a properly verified sending domain under MediaFlicker's control, configure an approved transactional SMTP provider in Supabase Auth, and use sender display name MediaFlicker and address such as verification@YOUR_DOMAIN. Disable email link tracking for authentication messages. Do not buy a domain or add a payment method without the owner's agreement.

In Auth > URL Configuration use the real production site URL. Once custom SMTP is active, in Auth > Emails > Confirm signup set subject **Verify your MediaFlicker email address** and paste `supabase/email-templates/confirm-signup.html`. Its link goes to the first-party confirm page, which verifies only on a user button press (rather than an email scanner prefetch). Existing PKCE callback remains supported. Test with a new buyer and a new contributor in separate browser sessions before launch. Email confirmation remains enabled.

## USD and compliance

See PAKISTAN-FIRST-USD.md. The payout eligibility rules, separate image/video royalty schedules, contributor verification status screens and admin review exist; the live payment and payout providers do not. Keep real payments disabled until legitimate Pakistan business registration, USD charging/settlement, FX/retention, international payouts, identity and tax contracts have been approved. No claim that automatic tax calculations, KYC or financial transfers are active. Use sandbox and isolated database for exercises; never create fake sales in live production.
