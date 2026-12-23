# Architecture plan

## Principles
- Postgres RLS is the real security boundary; server guards (`requireRole`) only give friendly redirects.
- Money, moderation decisions and audit trails are append-only and written server-side.
- Heavy work (AI moderation, transcoding, indexing) runs in background jobs, never in user requests.
- Every external service sits behind an adapter so it can be swapped or left unconfigured without faking success.

## Layers
| Layer | Choice | Phase |
|---|---|---|
| Web | Next.js 15 App Router, React 19, strict TS, Tailwind 3, shadcn-style components | 1 |
| Auth / DB | Supabase Auth + Postgres + RLS, SQL migrations in `supabase/migrations` | 1 |
| Storage | Cloudflare R2 via S3 adapter, signed multipart uploads; separate buckets for originals / previews / licensed | 3 |
| Jobs | Inngest (or Trigger.dev): process, moderate, index, notify, with retries and a failure queue | 3-4 |
| Moderation | Staged pipeline: file/security -> technical CV -> safety (Rekognition/Cloudinary) -> duplicates (SHA-256 + pHash) -> copyright/brand risk -> metadata (Claude) -> decision engine. Per-check result/evidence/severity/confidence; outcomes APPROVED / REJECTED / MANUAL_REVIEW; failures never auto-approve | 4 |
| Search | Meilisearch behind a `SearchProvider` interface (OpenSearch later) + Postgres FTS fallback; only approved, active, licensed assets indexed | 2 |
| Payments | `PaymentProvider` interface; provider chosen after country-eligibility check; verified webhooks only; immutable ledger | 6 |
| Deploy | GitHub -> Vercel; Supabase hosted; secrets only in server env | 1 |

## Phase map
1 Foundation (this commit) - 2 Marketplace - 3 Contributor/upload - 4 AI moderation - 5 Admin - 6 Monetization - 7 Test/deploy hardening

## Roles
buyer, contributor, moderator, admin stored in `user_roles`. Signup grants `buyer` only. Contributor via `become_contributor()` RPC. Admin only via `supabase/provision_admin.sql`. Verification and account status are admin-only (trigger-enforced).

## Phase 2 notes
- Public visibility rule (single source of truth): `status = approved AND licensing_status = cleared`, enforced in RLS and again inside `search_assets`.
- Original files are referenced only from `asset_originals`, which has no client grants. Public pages use watermarked previews via `NEXT_PUBLIC_MEDIA_CDN_URL`.
- Search is behind SQL functions called through `src/lib/marketplace/queries.ts`; swapping in Meilisearch later means replacing `searchAssets()` and `suggestTerms()` only.
- Trending searches require >= 3 occurrences in 7 days and results > 0; abuse resistance relies on rate limiting, planned for the hardening phase.

## Phase 6 notes
- All money logic lives in SECURITY DEFINER SQL functions; provider-confirmed steps are service-role only (EXECUTE revoked from anon/authenticated).
- The payment provider is an interface (`src/lib/payments/provider.ts`); the webhook route speaks provider-neutral events.
- See `docs/PHASE6-MONETIZATION.md` for flows, settings, gaps and the manual test plan.
