# Contributor operations release
Apply the additive migration `supabase/migrations/20260107000000_contributor_operations.sql` after phases 1, 2, 3 and 6, then deploy the updated application with the branded processing worker. It does not reset existing data or reprice past sales. Test on a staging database before applying to production.

## Moderation
Staff use /admin/moderation to open submissions, inspect the watermarked previews and release records, and approve or return an asset with a reason and feedback. The review RPC rejects self-review, duplicate decisions, incomplete scan/processing, missing ownership/release data and missing branded derivatives. Approval publishes the asset atomically; rejected contributors can revise metadata and resubmit. The contributor's private editor shows submission/review history. A reviewer must independently confirm actual signed releases and rights before approving.

## Royalty levels
Separate yearly counts for images (including illustrations and vectors) and videos; based on each active issued licence, calculated on the existing net platform price or configured credit value. Each qualifying licence uses its ordinal tier immediately (e.g., image licence 101 earns 20%). Calendar years use UTC; refunded licences are excluded from prospective progress, earnings are reversed at the original hold maturity, and former royalty snapshots are not changed. The new rates are 15/20/25/30/35/40%, with thresholds [100,250,500,2500,25000] for images and [10,50,250,5000,25000] for videos. The contributors' Earnings page shows next licence rate, progress, and sale-specific rates. One settlement currency, integer minor units, rounded down as in the prior ledger.
 
## Identity and tax
/contributor/verification collects only declared tax residence and individual/business classification. /admin/compliance lets an authorized administrator record identity and tax review outcomes with an opaque reference to an external verification case. Both checks, an active contributor and a verified payout destination are required to request or approve a withdrawal. Tax withholding, tax forms, identity verification, sanctions checks, and actual payment transfers are NOT automated by this release. Connect approved external providers and confirm applicable requirements for the legal entity and contributor jurisdictions before launch. Never collect tax ID numbers, identity scans, or financial credentials in these forms.

## Remaining infrastructure
Upload enablement requires private R2 or compatible storage, a dedicated worker, malware scan, Inngest event/signing keys and the operator verified readiness flag. See DEPLOY.md. Do not use public buckets for originals or set MEDIA_PROCESSING_READY until full upload/scan/watermark/download smoke tests pass.
Real checkout and payouts remain unavailable without approved providers; sandbox is not for production.
