-- Review history and approve/reject, without the monetization schema. Admins may review their own uploads;
-- every security scan, processing, ownership, metadata and preview check still applies.
begin;
create table if not exists public.asset_review_events (
  id bigint generated always as identity primary key,
  asset_id uuid not null references public.assets(id) on delete restrict,
  decision text not null check (decision in ('submitted','approved','rejected')),
  reason text,
  feedback text check (char_length(feedback) <= 1500),
  created_at timestamptz not null default now()
);
create index if not exists asset_review_events_asset_idx on public.asset_review_events(asset_id, created_at desc, id desc);
alter table public.asset_review_events enable row level security;
revoke all on public.asset_review_events from public, anon, authenticated;
grant select on public.asset_review_events to authenticated;
drop policy if exists own_review_history on public.asset_review_events;
create policy own_review_history on public.asset_review_events for select to authenticated using (
  exists (select 1 from public.assets a where a.id = asset_id and a.contributor_id = auth.uid())
  or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator')
);
create or replace function public.log_asset_submission() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'in_review' and old.status is distinct from new.status then
    insert into public.asset_review_events(asset_id, decision) values(new.id,'submitted');
  end if;
  return new;
end $$;
revoke all on function public.log_asset_submission() from public, anon, authenticated;
drop trigger if exists asset_submission_history on public.assets;
create trigger asset_submission_history after update of status on public.assets
for each row execute function public.log_asset_submission();
insert into public.asset_review_events(asset_id, decision, created_at)
select id, 'submitted', coalesce(submitted_at, updated_at) from public.assets where status = 'in_review'
  and not exists(select 1 from public.asset_review_events e where e.asset_id = assets.id);

create or replace function public.review_asset(p_asset uuid, p_decision text, p_reason text, p_feedback text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.assets;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator')) then
    raise exception 'review: staff access required';
  end if;
  select * into a from public.assets where id = p_asset for update;
  if not found or a.status <> 'in_review' then raise exception 'review: asset is no longer awaiting review'; end if;
  if a.contributor_id = auth.uid() and not public.has_role(auth.uid(), 'admin') then
    raise exception 'review: only an admin can review their own assets';
  end if;
  if p_decision not in ('approved','rejected') or p_decision is null then raise exception 'review: invalid decision'; end if;
  p_feedback := nullif(trim(coalesce(p_feedback,'')), '');
  if char_length(p_feedback) > 1500 then raise exception 'review: feedback is too long'; end if;
  if p_decision = 'rejected' then
    if p_reason is null or p_reason not in ('Technical quality','Metadata','Copyright or licensing','Release documentation','Content policy','Other') or p_feedback is null then
      raise exception 'review: provide a rejection reason and actionable feedback';
    end if;
    update public.assets set status='rejected', licensing_status='blocked', published_at=null where id=a.id;
  else
    if a.processing_status <> 'succeeded' or not exists(select 1 from public.asset_uploads where asset_id=a.id and status='uploaded' and scan_status='clean') then
      raise exception 'review: a successful security scan and processing are required';
    end if;
    if not exists(select 1 from public.asset_originals where asset_id=a.id)
      or not exists(select 1 from public.ownership_declarations where asset_id=a.id and contributor_id=a.contributor_id and declared_owner)
      or not exists(select 1 from public.asset_metadata m where m.asset_id=a.id and m.category_id is not null and cardinality(m.keywords)>=5
         and (not m.contains_people or exists(select 1 from public.model_releases r where r.asset_id=a.id and r.contributor_id=a.contributor_id))
         and (not m.contains_property or exists(select 1 from public.property_releases r where r.asset_id=a.id and r.contributor_id=a.contributor_id))) then
      raise exception 'review: original, ownership, metadata and applicable releases are required';
    end if;
    if not exists(select 1 from public.asset_previews where asset_id=a.id and kind='thumbnail' and storage_key='previews/'||a.id::text||'/brand-v1/thumb.webp')
      or not exists(select 1 from public.asset_previews where asset_id=a.id and kind='preview_image' and storage_key='previews/'||a.id::text||'/brand-v1/preview.webp')
      or (a.media_type='video' and not exists(select 1 from public.asset_previews where asset_id=a.id and kind='preview_video' and storage_key='previews/'||a.id::text||'/brand-v1/video.mp4')) then
      raise exception 'review: branded previews are missing';
    end if;
    if not exists(select 1 from public.profiles where id=a.contributor_id and account_status='active') then raise exception 'review: contributor account is restricted'; end if;
    update public.assets set status='approved', licensing_status='cleared', published_at=now() where id=a.id;
    p_reason := null;
  end if;
  insert into public.asset_review_events(asset_id,decision,reason,feedback) values(a.id,p_decision,p_reason,p_feedback);
  insert into public.admin_audit_logs(actor_id,action,target_type,target_id,details)
    values(auth.uid(),'asset_'||p_decision,'asset',a.id::text,jsonb_build_object('reason',p_reason,'self_review',a.contributor_id=auth.uid()));
end $$;
revoke all on function public.review_asset(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.review_asset(uuid,text,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
