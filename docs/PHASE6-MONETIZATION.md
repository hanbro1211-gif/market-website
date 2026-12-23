# Phase 6: monetization design & manual test plan

## Money flow
1. Buyer clicks Buy -> `create_checkout()` (SQL) validates the asset is public, licence is allowed, price exists, discount valid, and computes the total. The browser never sends a price.
2. Server action creates the provider checkout and redirects. The success page is NOT proof of payment.
3. Provider -> `/api/webhooks/payments` -> signature verified -> event de-duplicated (`webhook_events`) -> `mark_purchase_paid()`:
   amount and currency must equal the order, otherwise the purchase becomes `needs_review` and no licence is issued.
4. `fulfill_purchase()` (idempotent, row-locked) issues the licence with a snapshot of the terms, splits revenue, and writes an `earning` ledger entry that is pending until `commerce.hold_days` pass.
5. Downloads: `/api/download/[licenseId]` checks the licence belongs to the caller and is active, rate-limits (20/day), and 302-redirects to a 2-minute signed URL for the private original.

## Ledger rules
`ledger_entries`, `credit_ledger`, `payment_transactions` are append-only (triggers block UPDATE/DELETE/TRUNCATE). Balances are sums. Reversals and releases are new rows.
Available balance = entries with `available_at <= now()`. Payout requests reserve funds immediately (negative entry); rejection/failure/cancel releases them.
Revenue split is calculated on the NET amount paid (after discount). For credit redemptions, net = credits x `commerce.credit_value_minor`, paid by the platform.

## Settings (platform_settings, admin-only; edit via SQL until Phase 5 UI)
`commerce.currency`, `commerce.contributor_share_bps` (6000 = 60% example), `commerce.hold_days`, `commerce.refund_window_days`, `commerce.min_payout_minor`, `commerce.min_total_minor`, `commerce.credit_value_minor`.
Prices, plans and discount codes are rows in `license_prices`, `plans`, `discount_codes` (see `supabase/seed_pricing.example.sql`: EXAMPLE numbers only).

## Not built / decisions needed
- Real payment provider + contributor payout provider (verify country eligibility first; Stripe Connect is not assumed available everywhere).
- Single settlement currency; no tax/VAT handling; no cart (one asset per checkout); partial refunds; chargeback handling.
- Credits never expire; no rollover rules.
- Editorial licence is offered only on assets with `asset_metadata.editorial_only = true`; no UI sets that flag yet.
- Licence terms in `license_types.usage_terms` are DRAFT placeholders needing legal review.
- Discount `redeemed_count` is checked at checkout and incremented at payment, so a code can slightly exceed its cap under concurrency.
- Identity verification is a manual admin decision; no KYC provider is integrated.

## Manual test plan (run after applying all migrations; none of this has been run yet)
Prereqs: `PAYMENTS_PROVIDER=sandbox`, `SANDBOX_WEBHOOK_SECRET=<hex>`, storage + Inngest configured, run `supabase/seed_pricing.example.sql`, one approved asset (set `status='approved'`, `licensing_status='cleared'`, `published_at=now()` by SQL until Phase 4/5).
1. Buyer buys Standard -> sandbox page -> success; licence exists, download works, certificate renders.
2. Re-send the same webhook (replay) -> no duplicate licence/earning (`webhook_events` + `payment_transactions` unique).
3. POST webhook with bad/old signature -> 400. POST with wrong amount -> purchase `needs_review`, no licence.
4. Double-click Buy -> one purchase (same idempotency key).
5. Buyer cannot read another buyer's purchase/licence (RLS) and cannot call `fulfill_purchase`/`mark_purchase_paid` via RPC (permission denied).
6. Contributor cannot buy own asset; cannot UPDATE/DELETE ledger rows.
7. Earning pending -> set `commerce.hold_days` to 0 -> available; verify contributor + payout profile as admin; request payout; approve; mark paid; balance correct.
8. Refund: request -> approve -> licence revoked, reversal entry created, balance reduced (can go negative if already paid out).
9. Credits: sandbox subscription -> credits granted once per period; redeem; refund returns credits.
