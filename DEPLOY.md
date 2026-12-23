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
