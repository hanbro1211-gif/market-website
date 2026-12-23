# MediaFlicker — public preview deployment

## Existing Supabase project: preserve your data

**Do not run reset.sql or setup_all.sql on your existing database.** Phases 1–3 have been reported as installed. Only apply migrations proven missing; the catalogue needs Phase 2. A new, empty project only can use the combined setup_all.sql. The Phase 6 financial migration is not required to publish a browsing preview and should not be run solely to address a search error.

The old key was rejected by Supabase; the current key was accepted but the existing tables returned PostgreSQL error 42501 (missing grants). Run the targeted `supabase/repair_existing_permissions.sql` transaction once in the existing Supabase project SQL Editor, not the destructive reset. Obtain the current project URL and **publishable** (or legacy **anon**) key from the same project's dashboard. Never enter a secret or service-role key into a NEXT_PUBLIC variable. Do not expose your private keys.

## Windows — one launcher

Double-click START-MEDIAFLICKER.cmd from the extracted project folder. It opens the right folder, installs dependencies if needed, checks the public configuration, and starts the site. If .env.local is missing, the launcher opens Notepad with the template. Enter the real URL and public key, save and close. If you already have the previous file, edit its two public Supabase variables with the current values.

Check the existing connection separately using `npm.cmd run check:connection` from the project folder. This is read-only.

## Vercel

1. Import the GitHub repository/branch containing the actual app files (package.json, src/, and next.config.ts), not just the phase archives. Framework: Next.js. Node.js 22 or later LTS.
2. Add environment variables in the Vercel project settings:
   - NEXT_PUBLIC_SUPABASE_URL = current project URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY = current project publishable key
   - NEXT_PUBLIC_SITE_URL = your actual deployment origin (e.g. https://your-project.vercel.app)
3. Deploy a preview, then add its origin and /auth/callback redirect to Supabase Authentication → URL Configuration. Verify catalogue, search, and signup/signin before production promotion.
4. No real payments provider is implemented. Keep PAYMENTS_PROVIDER unset on production. Do not publish checkout as live payments, or accept contributor uploads until storage, processing, moderation, and required access policies are configured and tested.

## Checks

`npm run typecheck`, `npm test`, `npm run build`, `npm run check:connection`.

Launch limitations: No integrated Phase 4 moderation engine or complete Phase 5 admin console; R2/S3 and Inngest credentials are necessary for upload processing; licensing terms and payment/payout workflows have not been approved for real commerce. Real payments must remain disabled. The preview can show an empty catalogue truthfully rather than fake assets, or an unavailable notice if the database is unreachable.

## Dependency security check

The updated Next.js, Sharp, Zod and PostCSS versions were type-checked, built and smoke-tested, and `npm audit --omit=dev` returned zero known vulnerabilities at the time of testing. The Inngest SDK uses the pinned Zod override; real upload jobs still need integration testing with dedicated storage and signing keys before activation. This is not a full security audit or an endorsement of live commerce.


## Branded preview and video upgrade

The frontend stays on Vercel; run `Dockerfile.worker` as a separate, private-originals-aware
Linux worker with FFmpeg and ClamAV. Do not set `MEDIA_WORKER_ENABLED=true` on Vercel.
The worker accepts signed Inngest requests at `/api/inngest`; sync that URL in Inngest.
Do not sync the Vercel URL. Worker hosting needs HTTPS, adequate CPU/RAM (start with
4 GB), at least 2 GB temporary disk, outbound access to R2/Supabase/Inngest/ClamAV updates,
and HTTP execution time sufficient for scanning and encoding. The worker uses one concurrent
job and accepts MP4/MOV up to 512 MiB. Video previews are muted, 960×540, up to 60 seconds;
full originals are unchanged. Both image and video poster derivatives bear baked-in MediaFlicker
branding. The process stores a SHA-256 digest and marks success only after the scan, storage and
database writes succeed. Pending completed uploads are recovered on a five-minute Inngest schedule.

1. Create **two distinct private** R2/S3 buckets (originals and staging); do not enable
   public access, an r2.dev URL, or a CDN on either. Configure R2 CORS for the actual site
   origin, PUT (multipart) and GET/HEAD (signed previews), expose ETag, allow required headers.
2. Set the server-only existing storage credentials, bucket names, service-role key and Inngest
   event key in Vercel. Keep MEDIA_PROCESSING_READY=false initially.
3. Build the worker with the three existing NEXT_PUBLIC_* values as build arguments; set the
   same values at runtime along with storage credentials, SUPABASE_SERVICE_ROLE_KEY,
   INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY. Start it, confirm freshclam can update its
   database, and sync its HTTPS /api/inngest endpoint. No secret belongs in a build arg.
4. Test in a non-public staging deployment: enable MEDIA_PROCESSING_READY=true there,
   upload one image and one short MP4, verify successful malware scan, branded thumbnail,
   preview and video; verify unsigned originals are denied, unauthenticated preview requests
   for drafts are denied, paid sandbox licence works only in sandbox, and revoked/unpaid
   licences cannot download. Only then enable MEDIA_PROCESSING_READY=true in production.
5. Review existing assets: old unbranded preview keys are intentionally not served. If an
   older uploaded asset exists, have staff reprocess it using the original after reviewing
   its current processing state; no records are automatically deleted or approval granted.
   Current moderation workflow still requires review and rights clearance; real commercial
   payment integration is not yet implemented. Sandbox purchases/credits cannot unlock
   original downloads in production. Live credit downloads remain disabled pending a real
   provider and verified credit provenance.

The new preview route signs only database-authorized branded derivatives in the staging bucket;
it never signs arbitrary keys or originals. Original URLs are short-lived bearer links, not
DRM; private bucket configuration must be verified. Do not expose the worker admin routes to
the public beyond the required signed Inngest route (restrict paths at the host/reverse proxy).

## Contributor operations release

This release replaces the sample flat split with separate annual image and video
royalty levels of 15%, 20%, 25%, 30%, 35% and 40%. The thresholds are defined in
the contributor operations migration. Vectors and illustrations count with images.
The rate on a new licence uses its ordinal among currently active licences in
the UTC calendar year, with refunded licences excluded. Existing ledger entries
and royalty snapshots are not retroactively changed. Refund reversals retain the
original share and cannot bypass the original hold period.

Before production promotion:

- Create a backup or separate test project. Confirm the four existing migrations
  are installed; apply only missing migrations in order. Apply
  `20260107000000_contributor_operations.sql` in a test database first. It is
  transactional and does not reset the database. Verify real table grants, RLS,
  staff/owner isolation, rejection/resubmission, publication after clean scan,
  both annual royalty threshold transitions, duplicate settlement, refunds,
  calendar rollover and payout eligibility. Only after review, apply to the
  existing project and deploy the matching frontend.
- Finish private bucket activation, CORS, Inngest and the dedicated worker setup
  above. Keep MEDIA_PROCESSING_READY=false until a live test succeeds for both
  image and video. No original object should be publicly accessible.
- Admin or moderator accounts use /admin/moderation. Contributors see feedback
  in their asset detail, can edit metadata and releases, and can resubmit.
  Signed release documents are not collected by this version.
- Contributors submit tax residence and entity classification at
  /contributor/verification. Administrators record identity and tax decisions
  at /admin/compliance only after an approved external review. Store opaque
  references and non-sensitive feedback only; do not collect identity
  documents, taxpayer identifiers or bank logins in this application.
- Real KYC, tax forms/withholding/reporting, provider settlement and actual
  payouts require a contracted provider and jurisdiction-specific compliance
  review. This release is a manual onboarding/status workflow, not an automated
  KYC or tax processor. Do not make real payments or enable real checkout.
- Existing open payouts must be reconciled before applying this release.
  New withdrawal requests and approvals require identity verification, tax
  verification and verified payout destination. Never mark a payout as paid
  until the external settlement is confirmed.
