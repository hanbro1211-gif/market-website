-- Targeted repair for live catalogue and contributor-profile runtime permissions.
-- Preserves RLS and keeps original/private storage tables inaccessible to anon.
begin;

do $$
declare
  t text;
begin
  foreach t in array array['assets','asset_metadata','asset_previews','asset_categories','contributor_profiles'] loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity and c.relkind in ('r','p')
    ) then
      raise exception 'Expected RLS-enabled table public.% is missing; no changes applied',t;
    end if;
  end loop;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='assets' and policyname='assets_select')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='asset_metadata' and policyname='asset_metadata_select')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='asset_previews' and policyname='asset_previews_select')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='contributor_profiles' and policyname='contributor_profiles_update_own')
  then
    raise exception 'Expected owner/catalogue RLS policies are missing; no changes applied';
  end if;
  if to_regprocedure('public.search_assets(text,public.media_type,text,public.orientation,integer,numeric,uuid,text,integer,integer)') is null
    or to_regprocedure('public.has_role(uuid,public.app_role)') is null
    or to_regprocedure('public.can_view_asset(uuid)') is null
  then
    raise exception 'Expected catalogue security functions are missing; no changes applied';
  end if;
end $$;

grant usage on schema public to anon, authenticated;

-- The old combined policy called has_role() for anonymous visitors.
-- Split it: authenticated users keep owner/staff visibility; anon sees only cleared public assets.
alter policy assets_select on public.assets to authenticated;
do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='assets' and policyname='assets_anon_catalogue') then
    create policy assets_anon_catalogue on public.assets for select to anon
      using(status='approved' and licensing_status='cleared');
  end if;
end $$;

grant select (id,contributor_id,media_type,width,height,duration_seconds,frame_rate,status,licensing_status,published_at)
  on public.assets to anon;
grant select (asset_id,title,description,category_id,secondary_category_id,orientation,keywords,ai_generated,search_vector)
  on public.asset_metadata to anon;
grant select (asset_id,kind,storage_key,width,height) on public.asset_previews to anon;
grant select on public.asset_categories,public.public_contributors to anon,authenticated;

-- Authenticated reads still pass through the existing owner/admin RLS policies.
grant select on public.assets,public.asset_metadata,public.asset_previews,public.contributor_profiles to authenticated;
grant execute on function public.has_role(uuid,public.app_role) to authenticated;
grant execute on function public.can_view_asset(uuid) to anon,authenticated;
grant execute on function public.search_assets(text,public.media_type,text,public.orientation,integer,numeric,uuid,text,integer,integer),
  public.get_asset_cards(uuid[]),public.get_asset_detail(uuid),public.suggest_terms(text),
  public.trending_searches(integer),public.log_search(text,integer) to anon,authenticated;

-- The existing update_own policy restricts writes to user_id = auth.uid().
grant update (bio,country_code,portfolio_url,terms_accepted_at) on public.contributor_profiles to authenticated;

notify pgrst,'reload schema';
commit;
