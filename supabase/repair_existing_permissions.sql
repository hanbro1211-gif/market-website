-- MediaFlicker: existing database permission repair.
-- For the database with Phases 1, 2, 3 and 6 already installed.
-- This transaction only changes explicitly listed privileges/policies.
-- It does not disable RLS, reset data, add users, seed prices, or enable payments.
BEGIN;

-- Fail closed if the expected RLS-protected schema is not present.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles','user_roles','buyer_profiles','contributor_profiles',
    'platform_settings','admin_audit_logs','asset_categories','assets',
    'asset_metadata','asset_previews','favorites','collections','collection_items',
    'asset_uploads','ownership_declarations','model_releases','property_releases',
    'license_types','license_prices','plans','discount_codes','purchases',
    'purchase_items','licenses','download_events','payment_transactions','subscriptions',
    'credit_ledger','contributor_payout_profiles','contributor_payouts','ledger_entries','refunds'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t AND c.relrowsecurity
        AND c.relkind IN ('r','p')
    ) THEN
      RAISE EXCEPTION 'Expected RLS-enabled table public.% is missing; no changes applied', t;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'assets' AND policyname = 'assets_select')
    OR NOT EXISTS (SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'platform_settings' AND policyname = 'platform_settings_public_currency')
  THEN RAISE EXCEPTION 'Expected catalogue/currency policies are missing; no changes applied'; END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- An anonymous catalogue visitor is never an owner or staff member.
-- The policy for authenticated users remains unchanged.
ALTER POLICY assets_select ON public.assets TO authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'assets' AND policyname = 'assets_anon_catalogue') THEN
    CREATE POLICY assets_anon_catalogue ON public.assets FOR SELECT TO anon
      USING (status = 'approved' AND licensing_status = 'cleared');
  END IF;
END $$;

-- Read only the public columns required by the invoker search/detail RPCs.
GRANT SELECT ON public.asset_categories, public.public_contributors TO anon, authenticated;
GRANT SELECT (id, contributor_id, media_type, width, height, duration_seconds, frame_rate,
  status, licensing_status, published_at) ON public.assets TO anon;
GRANT SELECT (asset_id, title, description, category_id, secondary_category_id, orientation,
  keywords, ai_generated, search_vector) ON public.asset_metadata TO anon;
GRANT SELECT (asset_id, kind, storage_key, width, height) ON public.asset_previews TO anon;

GRANT EXECUTE ON FUNCTION public.search_assets(text,public.media_type,text,public.orientation,int,numeric,uuid,text,int,int),
  public.get_asset_cards(uuid[]), public.get_asset_detail(uuid), public.suggest_terms(text),
  public.trending_searches(int), public.log_search(text,int), public.can_view_asset(uuid)
TO anon, authenticated;

-- Authenticated app access is still limited by the existing owner/admin RLS policies.
GRANT SELECT ON public.profiles, public.user_roles, public.buyer_profiles, public.contributor_profiles,
  public.assets, public.asset_metadata, public.asset_previews, public.asset_uploads,
  public.ownership_declarations, public.model_releases, public.property_releases,
  public.favorites, public.collections, public.collection_items TO authenticated;
GRANT UPDATE (display_name, country_code) ON public.profiles TO authenticated;
GRANT UPDATE (bio, country_code, portfolio_url, terms_accepted_at) ON public.contributor_profiles TO authenticated;
GRANT UPDATE (title, description, category_id, secondary_category_id, keywords,
  ai_generated, contains_people, contains_property) ON public.asset_metadata TO authenticated;
GRANT INSERT, DELETE ON public.favorites, public.collections, public.collection_items,
  public.model_releases, public.property_releases TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role), public.become_contributor(),
  public.can_edit_asset(uuid), public.create_asset_upload(public.media_type,text,bigint),
  public.delete_draft_asset(uuid), public.bump_ai_suggestions(uuid),
  public.save_ownership_declaration(uuid,boolean), public.submit_asset(uuid), public.contributor_asset_counts()
TO authenticated;

-- Catalogue price information only; no anonymous financial account or payment access.
GRANT SELECT ON public.license_types, public.license_prices, public.plans TO anon, authenticated;
GRANT SELECT (key, value) ON public.platform_settings TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_license_options(uuid) TO anon, authenticated;
GRANT SELECT ON public.purchases, public.purchase_items, public.licenses, public.download_events,
  public.subscriptions, public.credit_ledger, public.contributor_payout_profiles,
  public.contributor_payouts, public.ledger_entries, public.refunds TO authenticated;

-- Ensure private original storage, audit logs, webhook and ledger writes aren't granted to anonymous users.
-- Existing RLS remains in force; no service-role or secret credentials are introduced.
-- Verify catalogue RPCs as the real anonymous role before committing.
SET LOCAL ROLE anon;
SELECT count(*) AS public_categories FROM public.asset_categories;
SELECT count(*) AS browse_rows FROM public.search_assets(p_limit => 1);
SELECT count(*) AS keyword_search_rows FROM public.search_assets(p_q => 'nature', p_limit => 1);
RESET ROLE;
NOTIFY pgrst, 'reload schema';
COMMIT;
