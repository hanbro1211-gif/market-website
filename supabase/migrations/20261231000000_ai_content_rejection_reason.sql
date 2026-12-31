-- Extend the existing review RPC to accept the dedicated AI-generated-content rejection reason.
-- This is additive: no asset, upload, preview, or payment data is changed.
begin;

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
    if p_reason is null or p_reason not in ('Technical quality','Metadata','Copyright or licensing','Release documentation','Content policy','AI-generated content prohibited','Other') or p_feedback is null then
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

notify pgrst, 'reload schema';
commit;
