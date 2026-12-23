-- Restricted, no-cost test intake. Does NOT approve, scan, publish or unlock an original.
begin;
alter table public.asset_uploads add column if not exists intake_provider text not null default 's3';
insert into public.platform_settings(key,value) values ('uploads.private_test_intake_enabled','false'::jsonb) on conflict do nothing;

create or replace function public.private_test_intake_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'true'::jsonb from public.platform_settings where key='uploads.private_test_intake_enabled'),false)
    and auth.uid() is not null and public.has_role(auth.uid(),'contributor')
    and exists(select 1 from public.profiles where id=auth.uid() and account_status='active')
    and exists(select 1 from public.contributor_profiles where user_id=auth.uid() and terms_accepted_at is not null);
$$;

create or replace function public.begin_private_test_upload(p_filename text,p_size bigint)
returns table(asset_id uuid,storage_key text,content_type text)
language plpgsql security definer set search_path = '' as $$
declare v_ext text; v_media public.media_type; v_mime text; v_id uuid; v_key text;
begin
  if not public.private_test_intake_enabled() then raise exception 'upload: private test intake is unavailable'; end if;
  if p_filename is null or char_length(p_filename) not between 1 and 255 or p_size is null or p_size not between 1 and 50000000 then
    raise exception 'upload: invalid filename or file exceeds 50 MB';
  end if;
  v_ext := lower(regexp_replace(p_filename,'^.*\.',''));
  case v_ext
    when 'jpg' then v_media:='image'; v_mime:='image/jpeg';
    when 'jpeg' then v_media:='image'; v_mime:='image/jpeg';
    when 'png' then v_media:='image'; v_mime:='image/png';
    when 'webp' then v_media:='image'; v_mime:='image/webp';
    when 'tif' then v_media:='image'; v_mime:='image/tiff';
    when 'tiff' then v_media:='image'; v_mime:='image/tiff';
    when 'svg' then v_media:='vector'; v_mime:='image/svg+xml';
    when 'mp4' then v_media:='video'; v_mime:='video/mp4';
    when 'mov' then v_media:='video'; v_mime:='video/quicktime';
    else raise exception 'upload: unsupported file type';
  end case;
  if v_ext='svg' and p_size>10000000 then raise exception 'upload: SVG exceeds 10 MB'; end if;
  -- Each reservation can consume at most the bucket's 50 MB. Serialize reservations
  -- so concurrent contributors cannot oversubscribe the free project.
  perform pg_catalog.pg_advisory_xact_lock(63733501);
  if (select count(*) from public.asset_uploads where intake_provider='supabase-test') >= 12 then
    raise exception 'upload: test storage is full; contact MediaFlicker';
  end if;
  if (select count(*) from public.asset_uploads u join public.assets a on a.id=u.asset_id where u.intake_provider='supabase-test' and a.contributor_id=auth.uid()) >= 3 then
    raise exception 'upload: test limit is three assets per contributor; delete a draft first';
  end if;
  v_id := public.create_asset_upload(v_media,p_filename,p_size);
  v_key := 'originals/'||auth.uid()::text||'/'||v_id::text||'/'||gen_random_uuid()::text||'.'||v_ext;
  insert into public.asset_uploads(asset_id,storage_key,ext,content_type,declared_size,part_size,part_count,intake_provider)
    values(v_id,v_key,v_ext,v_mime,p_size,p_size::int,1,'supabase-test');
  return query select v_id,v_key,v_mime;
end $$;

-- Only the owner of an allocated slot can INSERT one immutable original. No
-- anonymous access, overwrites or public preview access. The lock serializes
-- insertion against cancellation/finalization.
create or replace function public.can_insert_test_original(p_name text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.private_test_intake_enabled() then return false; end if;
  select u.asset_id into v_id from public.asset_uploads u join public.assets a on a.id=u.asset_id
  where u.storage_key=p_name and u.intake_provider='supabase-test' and u.status='initiated'
    and a.contributor_id=auth.uid() and a.status='uploading' for share of u;
  return found;
end $$;
create or replace function public.can_remove_test_original(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists(select 1 from public.asset_uploads u join public.assets a on a.id=u.asset_id
  where u.storage_key=p_name and u.intake_provider='supabase-test' and u.status='aborted'
    and a.status='uploading' and a.contributor_id=auth.uid());
$$;
drop policy if exists mf_test_original_insert on storage.objects;
create policy mf_test_original_insert on storage.objects for insert to authenticated
  with check(bucket_id='mediaflicker-originals' and public.can_insert_test_original(name));
drop policy if exists mf_test_original_cleanup_select on storage.objects;
create policy mf_test_original_cleanup_select on storage.objects for select to authenticated
  using(bucket_id='mediaflicker-originals' and public.can_remove_test_original(name));
drop policy if exists mf_test_original_cleanup_delete on storage.objects;
create policy mf_test_original_cleanup_delete on storage.objects for delete to authenticated
  using(bucket_id='mediaflicker-originals' and public.can_remove_test_original(name));

create or replace function public.finish_private_test_upload(p_asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads; v_size bigint;
begin
  select au.* into u from public.asset_uploads au join public.assets a on a.id=au.asset_id
  where au.asset_id=p_asset and au.intake_provider='supabase-test' and a.contributor_id=auth.uid() and a.status='uploading' for update of au;
  if not found then raise exception 'upload: draft not found'; end if;
  if u.status='uploaded' then return; end if;
  if u.status<>'initiated' then raise exception 'upload: draft is not active'; end if;
  select (metadata->>'size')::bigint into v_size from storage.objects where bucket_id='mediaflicker-originals' and name=u.storage_key;
  if v_size is distinct from u.declared_size then raise exception 'upload: storage did not report the expected file size'; end if;
  update public.asset_uploads set status='uploaded' where asset_id=p_asset;
  update public.assets set processing_status='blocked',processing_error=null where id=p_asset;
end $$;

create or replace function public.abort_private_test_upload(p_asset uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  update public.asset_uploads u set status='aborted'
  from public.assets a where u.asset_id=p_asset and u.asset_id=a.id and u.intake_provider='supabase-test'
  and a.contributor_id=auth.uid() and a.status='uploading' and a.processing_status in ('pending','blocked','failed')
  returning u.storage_key into v_key;
  if v_key is null then raise exception 'upload: draft is not removable'; end if;
  return v_key;
end $$;

-- The object must be removed through Storage API, not SQL. Prevent direct RPC
-- deletion from releasing a quota reservation while its file still exists.
create or replace function public.delete_draft_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads;
begin
  select au.* into u from public.asset_uploads au join public.assets a on a.id=au.asset_id
  where au.asset_id=p_asset and a.contributor_id=auth.uid() and a.status='uploading' for update of au;
  if found and u.intake_provider='supabase-test' then
    if u.status <> 'aborted' or exists(select 1 from storage.objects where bucket_id='mediaflicker-originals' and name=u.storage_key) then
      raise exception 'upload: remove the stored test original first';
    end if;
  end if;
  delete from public.assets where id=p_asset and contributor_id=auth.uid() and status='uploading';
  if not found then raise exception 'upload: draft not found'; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['private_test_intake_enabled()','begin_private_test_upload(text,bigint)','can_insert_test_original(text)','can_remove_test_original(text)','finish_private_test_upload(uuid)','abort_private_test_upload(uuid)','delete_draft_asset(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
commit;
