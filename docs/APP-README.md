# Mediaflicker (mediaflicker.com) — Phases 1-3 and 6

Global stock-media marketplace. See `docs/ARCHITECTURE.md` for the plan.

## Status (honest)
Nothing below has been built, run or tested yet: the code was written in a sandbox without network access.

| Item | Status |
|---|---|
| Phase 1: scaffold, auth, roles, RLS foundation | Written, not run |
| Phase 2: catalogue schema, RLS, search/suggest/trending SQL functions | Written, **not applied or tested** |
| Phase 2: home, search, categories, asset page, creator pages, favorites, collections, buyer dashboard | Written, not run |
| Phase 3: contributor profile, upload center (multipart to R2/S3), previews, metadata form, ownership/releases, submit | Written, not run; needs R2 + Inngest credentials; video previews need a worker (not built); malware scanning adapter only |
| Phase 6: pricing/licences, checkout, webhooks, credits/subscriptions, revenue split, immutable ledger, payouts, refunds, admin finance queue | Written, **not applied or run** (see docs/PHASE6-MONETIZATION.md) |
| Pure logic (money split, webhook signatures, file signatures, SVG safety, upload config) | **Executed and passing** in a throwaway Node harness; vitest suites themselves not run |
| TypeScript syntax of all 104 source files | Checked: 0 syntax errors. Full type-check not run (no dependencies installed) |
| SQL migrations (4 files) | Not executed against Postgres (no database in the build sandbox) |
| Real payment provider, payout provider, KYC | **Not integrated.** Only a dev/preview sandbox provider exists; checkout is disabled in production until a provider is implemented |
| Phase 4 (AI moderation) and Phase 5 (admin) | **Not built.** Assets are approved by SQL only, so nothing can be sold until you do that or Phase 4/5 exist |
| Info pages (about, FAQ, pricing) | Written; honest "not available yet" copy |
| Terms / Privacy / Copyright | **Draft outlines only, need legal review** |
| Unit tests (params, media helpers, schemas, role helper) | Written, not run |
| RLS tests, end-to-end tests | Not implemented |
| Uploads, previews, moderation (Phases 3-4) | Not implemented; catalogue is empty until then |
| Contact page, report-content flow, curated collections, popular/trending-assets rows, rate limiting on search/suggest | Not implemented |
| Meilisearch | Not integrated; search uses Postgres full-text + pg_trgm typo tolerance |
| Checkout, licences, subscriptions (Phase 6) | Not implemented; no prices are shown anywhere |
| Cloudflare R2/CDN, Claude, Rekognition, payments | Need credentials; not integrated |

Search ranking v1 is hard-coded in `search_assets` (80% text relevance, 20% freshness); it becomes admin-configurable in Phase 5 and gains quality/engagement signals once that data exists.
Schema note: keywords are stored as `asset_metadata.keywords text[]` instead of a separate `asset_keywords` table, to keep search simple; revisit in Phase 4 if per-keyword validation needs rows.

## Local setup
```bash
npm install
cp .env.example .env.local        # fill in Supabase URL + anon key
npx supabase link --project-ref <ref> && npx supabase db push   # applies all migrations in order
npm run typecheck && npm test
npm run dev
```
Create an admin: sign up normally, then run `supabase/provision_admin.sql` in the SQL editor with your email.
In Supabase Auth settings, add `http://localhost:3000/auth/callback` and your Vercel URL `/auth/callback` as redirect URLs.

## GitHub + Vercel
```bash
git init -b main && git add . && git commit -m "Phase 1: foundation"
git remote add origin https://github.com/hanbro1211-gif/market-website.git
git push -u origin main
```
Then import the repo at vercel.com/new and set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Production + Preview).
