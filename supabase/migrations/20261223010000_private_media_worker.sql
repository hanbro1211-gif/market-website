-- Additive queue for the bounded Supabase pilot. Existing originals, assets and
-- payment records are untouched. No public role can claim or finish a job.
begin;
alter table public.asset_uploads add column if not exists worker_token uuid;
alter table public.asset_uploads add column if not exists worker_lease_until timestamptz;

create or replace function public.claim_private_media_job()
returns table(asset_id uuid, contributor_id uuid, storage_key text, ext text, declared_size bigint, worker_token uuid)
language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads; a public.assets; v_token uuid;
begin
  select au.* into u from public.asset_uploads au join public.assets aa on aa.id=au.asset_id
  where au.intake_provider='supabase-test' and au.status='uploaded' and au.scan_status <> 'infected'
    and aa.status='uploading'
    and (aa.processing_status in ('blocked','pending') or
      (aa.processing_status='running' and au.worker_lease_until < now()))
  order by au.created_at limit 1 for update of au skip locked;
  if not found then return; end if;
  select * into a from public.assets aa where aa.id=u.asset_id for update;
  if not found or a.status <> 'uploading' or not (
    a.processing_status in ('blocked','pending') or
    (a.processing_status='running' and u.worker_lease_until < now())
  ) then return; end if;
  v_token := gen_random_uuid();
  update public.asset_uploads au set worker_token=v_token, worker_lease_until=now()+interval '20 minutes', scan_status='pending' where au.asset_id=u.asset_id;
  update public.assets aa set processing_status='running',processing_error=null where aa.id=u.asset_id;
  return query select u.asset_id, a.contributor_id, u.storage_key, u.ext, u.declared_size, v_token;
end $$;

create or replace function public.finish_private_media_job(
  p_asset uuid,p_token uuid,p_sha256 text,p_width int,p_height int,p_duration numeric,p_fps numeric
) returns void language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads; a public.assets; prefix text;
begin
  select * into u from public.asset_uploads au where au.asset_id=p_asset for update;
  if not found or u.intake_provider <> 'supabase-test' or u.status <> 'uploaded'
    or u.worker_token is distinct from p_token or p_token is null or u.worker_lease_until <= now()
    then raise exception 'worker: claim expired or unavailable'; end if;
  select * into a from public.assets aa where aa.id=p_asset for update;
  if not found or a.status <> 'uploading' or a.processing_status <> 'running' then raise exception 'worker: asset no longer active'; end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_width is null or p_height is null
    or p_width not between 1 and 20000 or p_height not between 1 and 20000
    or (a.media_type='video' and (p_duration is null or p_duration <= 0 or p_duration > 86400))
    or (a.media_type<>'video' and (p_duration is not null or p_fps is not null))
    then raise exception 'worker: invalid processed metadata'; end if;
  prefix := 'previews/'||p_asset::text||'/brand-v1/';
  -- The worker must have stored the branded derivatives before committing.
  if not exists(select 1 from storage.objects where bucket_id='mediaflicker-previews' and name=prefix||'thumb.webp')
    or not exists(select 1 from storage.objects where bucket_id='mediaflicker-previews' and name=prefix||'preview.webp')
    or (a.media_type='video' and not exists(select 1 from storage.objects where bucket_id='mediaflicker-previews' and name=prefix||'video.mp4'))
    then raise exception 'worker: derivative files missing'; end if;
  insert into public.asset_originals(asset_id,storage_key,sha256) values(p_asset,u.storage_key,p_sha256)
    on conflict(asset_id) do update set storage_key=excluded.storage_key,sha256=excluded.sha256;
  insert into public.asset_previews(asset_id,kind,storage_key) values
    (p_asset,'thumbnail',prefix||'thumb.webp'),(p_asset,'preview_image',prefix||'preview.webp')
    on conflict(asset_id,kind) do update set storage_key=excluded.storage_key;
  if a.media_type='video' then
    insert into public.asset_previews(asset_id,kind,storage_key) values(p_asset,'preview_video',prefix||'video.mp4')
      on conflict(asset_id,kind) do update set storage_key=excluded.storage_key;
  end if;
  update public.asset_metadata set orientation=(case when p_width::numeric/p_height between .95 and 1.05 then 'square' when p_width>p_height then 'horizontal' else 'vertical' end)::public.orientation where asset_id=p_asset;
  if not found then raise exception 'worker: asset metadata missing'; end if;
  update public.asset_uploads set scan_status='clean',worker_token=null,worker_lease_until=null where asset_id=p_asset;
  update public.assets set width=p_width,height=p_height,duration_seconds=p_duration,frame_rate=p_fps,
    processing_status='succeeded',processing_error=null where id=p_asset;
end $$;

create or replace function public.fail_private_media_job(p_asset uuid,p_token uuid,p_scan public.scan_status,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads;
begin
  select * into u from public.asset_uploads where asset_id=p_asset for update;
  if not found or u.intake_provider<>'supabase-test' or u.worker_token is distinct from p_token or p_token is null
    or u.worker_lease_until <= now() then return; end if;
  -- Infected input remains private and inaccessible; never delete originals here.
  update public.asset_uploads set scan_status=p_scan,worker_token=null,worker_lease_until=null,
    status=case when p_scan='infected' then 'failed'::public.upload_status else status end where asset_id=p_asset;
  update public.assets set processing_status='failed',processing_error=left(coalesce(p_reason,'Processing failed.'),300)
    where id=p_asset and status='uploading' and processing_status='running';
end $$;

-- Serialize user cancellation against worker claim. A running or processed
-- draft cannot be cancelled by this test-intake cleanup path.
create or replace function public.abort_private_test_upload(p_asset uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare u public.asset_uploads; a public.assets;
begin
  select au.* into u from public.asset_uploads au where au.asset_id=p_asset and au.intake_provider='supabase-test' for update;
  if not found then raise exception 'upload: draft is not removable'; end if;
  select * into a from public.assets where id=p_asset for update;
  if not found or auth.uid() is null or a.contributor_id<>auth.uid() or a.status<>'uploading'
    or a.processing_status not in ('pending','blocked','failed') then raise exception 'upload: draft is not removable'; end if;
  update public.asset_uploads set status='aborted' where asset_id=p_asset;
  return u.storage_key;
end $$;

revoke all on function public.claim_private_media_job() from public,anon,authenticated;
revoke all on function public.finish_private_media_job(uuid,uuid,text,int,int,numeric,numeric) from public,anon,authenticated;
revoke all on function public.fail_private_media_job(uuid,uuid,public.scan_status,text) from public,anon,authenticated;
grant execute on function public.claim_private_media_job() to service_role;
grant execute on function public.finish_private_media_job(uuid,uuid,text,int,int,numeric,numeric) to service_role;
grant execute on function public.fail_private_media_job(uuid,uuid,public.scan_status,text) to service_role;
commit;
