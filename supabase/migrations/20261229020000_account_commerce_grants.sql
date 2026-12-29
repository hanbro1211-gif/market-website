-- Already applied to the live project on 2026-12-28; kept here so the repository matches it. RLS limits the rows.
grant select on public.profiles, public.buyer_profiles to authenticated;
grant select, insert, delete on public.favorites, public.collections to authenticated;
grant select, insert, update, delete on public.collection_items to authenticated;
grant insert, delete on public.model_releases, public.property_releases to authenticated;
grant select on public.license_types, public.license_prices, public.plans, public.platform_settings to anon, authenticated;
grant insert, update, delete on public.license_types, public.license_prices, public.plans to authenticated;
grant select, insert, update, delete on public.discount_codes to authenticated;
grant select on public.purchases, public.purchase_items, public.licenses, public.download_events, public.payment_transactions,
  public.subscriptions, public.credit_ledger, public.contributor_payout_profiles, public.contributor_payouts, public.ledger_entries, public.refunds to authenticated;
grant select, insert, update on all tables in schema public to service_role;
grant delete on public.webhook_events to service_role;
