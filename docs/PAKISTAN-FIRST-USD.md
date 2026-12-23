# MediaFlicker — Pakistan-first USD payment architecture

## Business decision (recommended; not a legal registration)

MediaFlicker should be the contracting licensor to buyers. Contributors retain their copyright and grant the company a defined right to sublicense the approved work. The company bills the buyer, provides its own licence, records a contractual contributor royalty and handles refunds and support. This is not an assertion that a payment provider will classify the company as a merchant of record; obtain written provider approval for this exact model. If a sole owner, consider a Pakistani Single Member Company through SECP rather than a false foreign identity. Obtain local legal/accounting advice on registration, sales-tax/VAT/GST, income and withholding tax, stock-media licence classification, copyright/release terms, sanctions and personal data. No zero-tax guarantee.

## Payment design

1. Catalogue, licence invoices, checkout quotes and internal money amounts in USD cents. Record genuine legal seller, buyer billing country, tax treatment, licence version, immutable amount and currency. Never trust a browser's price.
2. Use an approved Pakistan-business card gateway with hosted checkout. Ask Pakistani acquiring banks/gateways for approval of international stock licensing, contributor royalty model, true USD charging, settlement currency/fees, refunds, chargebacks, reserve policy and supported countries. Do not assume local payment acceptance means USD settlement. If USD charging is unavailable, do not mislabel PKR checkout as USD.
3. Signed, replay-protected provider webhooks verify transaction status, amount, currency, order and unique provider event. Only verified settled events create licences and financial ledger entries. Return URL is not proof of payment. Existing sandbox is not a real provider.
4. Compute contributor royalties at image and video levels separately using UTC calendar-year licence counts and capture the rate on each sale. Exclude separately collected taxes, and define any fee/refund deductions clearly in contributor terms. Keep platform and contributor shares in append-only USD-cent ledger entries; reconcile gateway cash, fees, taxes, FX and settlements separately. Refunds/chargebacks reverse the original royalty, not the latest rate. No retroactive rate change. Vectors count with images in existing implementation.
5. Opening sale, reserve, available, payout requested/approved/sent/settled/failed and refund balances are distinct. A hold window is required for refund/chargeback risk. No negative cash-out, duplicated payout, or marking paid on API acceptance alone.
6. Verify contributor identity, tax residency/appropriate local forms and payout method using contracted hosted verification/payout providers. Store non-sensitive status and opaque references, not raw identity documents, bank logins, payment card numbers or full tax IDs. Collect tax data only as required and restrict access and retention. Payout eligibility requires verified identity/tax/destination and cleared balance.
7. Evaluate Payoneer Mass Payouts and regulated bank payout routes after written confirmation that they onboard Pakistani entities for this model. Fund payouts through the company account and approved foreign-exchange channels, request USD where permitted and supported; disclose fees/FX before confirmation. Maintain per-country eligibility and alternative supported currency only with contributor consent. Automated payout instructions must be idempotent, approved, monitored and reconciled to actual settlement.
8. Ask the authorized dealer bank whether this exact stock licensing activity qualifies for ESFCA and what USD retention/remittance is permitted. Do not assume digital stock licensing meets IT-export eligibility. Preserve remittance records and report/convert funds as required. USD display, USD charged, USD bank settlement, and USD retained are distinct.
9. If a US company later has business justification, incorporate genuinely and obtain legal/tax advice for Pakistani beneficial ownership and US reporting. Use separate legal entity, onboarding, bank accounts and ledger; migrate contracts only with necessary notices and consents. Never claim US residency or address falsely.

## Fee and commercial launch gates

- Confirm corporate bank, SECP/FBR registration and appropriate invoicing/tax/terms.
- Confirm gateway, tax service and mass payout application approvals; no provider credentials committed to GitHub.
- Verify charge, refund, duplicate webhook, chargeback, 100/101 image threshold and 10/11 video threshold, year rollover, payout fail/retry and reconciliation in sandbox. Independently test purchase access control.
- A commercial-capable hosting plan is required; Vercel Hobby is personal/non-commercial. No commercial customer payments until approval and end-to-end tests.

Official sources: https://www.secp.gov.pk/company-formation/registration-of-company/
https://www.sbp.org.pk/circulars/epd-circular-letter-no-17-of-2023
https://www.payoneer.com/mass-payouts/
https://vercel.com/legal/terms

## Private free storage test intake

Two existing private Supabase buckets: mediaflicker-originals and mediaflicker-previews. Supabase Free provides 1 GB total file storage and 50 MB maximum per object. The migration 20261223000000_private_test_intake.sql installs narrowly scoped authenticated owner-only insertion for reserved paths, no overwrite, no general read, size verification, guarded cleanup and quota reservations (12 assets shared, three per contributor, 50 MB each, SVG 10 MB). Test mode defaults disabled; after confirming both buckets private and no other broad storage policies, authorized staff may set platform_settings uploads.private_test_intake_enabled=true. Use disposable test media only. No scanning, processing, approval or purchase is represented by a stored test file.

When the dedicated FFmpeg/ClamAV worker is provisioned, configure its S3 storage to these exact buckets (or perform an explicit verified migration), service secret and Inngest. Set MEDIA_PROCESSING_READY only after end-to-end checks; queued test files can then be released. Do not use test intake for commercial production. For paid or high-volume launch, budget for reliable hosting, storage and backups.
