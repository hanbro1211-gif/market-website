-- Contributor operations: immutable review history, annual category royalty tiers,
-- and compliance review gates. Apply only after the branded preview worker release.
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
  perform public._audit('asset_'||p_decision,'asset',a.id::text,jsonb_build_object('reason',p_reason));
end $$;
revoke all on function public.review_asset(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.review_asset(uuid,text,text,text) to authenticated;

-- Count active paid/credit licences independently by image (incl. vector/illustration) and video.
-- The current licence uses its ordinal tier; previous earnings snapshots remain untouched.
alter table public.purchase_items
  add column royalty_group text check (royalty_group in ('image','video')),
  add column royalty_year int,
  add column royalty_license_number bigint check (royalty_license_number > 0);
create function public.royalty_bps(p_group text, p_count bigint) returns int
language sql immutable set search_path=public as $$
select case
  when p_group = 'video' then case when p_count <= 10 then 1500 when p_count <= 50 then 2000 when p_count <= 250 then 2500 when p_count <= 5000 then 3000 when p_count <= 25000 then 3500 else 4000 end
  when p_group = 'image' then case when p_count <= 100 then 1500 when p_count <= 250 then 2000 when p_count <= 500 then 2500 when p_count <= 2500 then 3000 when p_count <= 25000 then 3500 else 4000 end
  else null end
$$;
revoke all on function public.royalty_bps(text,bigint) from public, anon, authenticated;
create or replace function public.fulfill_purchase(p_purchase uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.purchases; it record; v_share int; v_count bigint; v_group text; v_year_start timestamptz; v_issued timestamptz; v_contributor uuid;
        v_hold int := public.setting_int('commerce.hold_days', 14); v_c int; v_p int;
begin
  select * into p from public.purchases where id = p_purchase for update;
  if not found then raise exception 'unknown purchase'; end if;
  if p.status in ('paid', 'refunded') then return; end if;
  if exists (select 1 from public.purchase_items pi join public.licenses l on l.buyer_id = p.buyer_id and l.asset_id = pi.asset_id
             and l.license_type_id = pi.license_type_id and l.status = 'active' where pi.purchase_id = p_purchase) then
    update public.purchases set status = 'needs_review' where id = p_purchase;  -- paid twice for the same licence: staff must refund one
    return;
  end if;
  -- Serialize fulfillment for each contributor, taking locks in a stable order for multi-item orders.
  for v_contributor in select distinct contributor_id from public.purchase_items where purchase_id = p_purchase order by contributor_id loop
    perform pg_advisory_xact_lock(hashtextextended('mf-royalty:' || v_contributor::text, 0));
  end loop;
  v_issued := clock_timestamp();
  v_year_start := date_trunc('year', v_issued at time zone 'UTC') at time zone 'UTC';
  update public.purchases set status = 'paid', paid_at = v_issued where id = p_purchase;
  for it in
    select pi.*, lt.usage_terms, lt.name as lt_name, m.title as asset_title, a.media_type
    from public.purchase_items pi
    join public.license_types lt on lt.id = pi.license_type_id
    join public.asset_metadata m on m.asset_id = pi.asset_id
    join public.assets a on a.id = pi.asset_id
    where pi.purchase_id = p_purchase order by pi.id
  loop
    v_group := case when it.media_type = 'video' then 'video' else 'image' end;
    select count(*) + 1 into v_count
      from public.licenses l
      join public.purchase_items pi on pi.id = l.purchase_item_id
      join public.assets a on a.id = pi.asset_id
      where pi.contributor_id = it.contributor_id and l.status = 'active'
        and l.issued_at >= v_year_start and l.issued_at < ((v_year_start at time zone 'UTC') + interval '1 year') at time zone 'UTC'
        and (case when a.media_type = 'video' then 'video' else 'image' end) = v_group;
    v_share := public.royalty_bps(v_group, v_count);
    v_c := ((it.net_minor::bigint * v_share) / 10000)::int;
    v_p := it.net_minor - v_c;
    update public.purchase_items set contributor_share_bps = v_share, contributor_share_minor = v_c, platform_share_minor = v_p,
      royalty_group = v_group, royalty_year = extract(year from v_issued at time zone 'UTC')::int,
      royalty_license_number = v_count where id = it.id;
    insert into public.licenses (purchase_item_id, buyer_id, asset_id, license_type_id, certificate_no, terms_snapshot, asset_title_snapshot, issued_at)
      values (it.id, p.buyer_id, it.asset_id, it.license_type_id,
              'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), it.lt_name || ': ' || it.usage_terms, it.asset_title, v_issued);
    if v_c > 0 then
      insert into public.ledger_entries (contributor_id, amount_minor, entry_type, available_at, purchase_item_id)
        values (it.contributor_id, v_c, 'earning', now() + make_interval(days => v_hold), it.id);
    end if;
  end loop;
  if p.discount_code_id is not null then
    insert into public.discount_redemptions (code_id, user_id, purchase_id) values (p.discount_code_id, p.buyer_id, p.id) on conflict do nothing;
    update public.discount_codes set redeemed_count = redeemed_count + 1 where id = p.discount_code_id;
  end if;
end $$;

create or replace function public.finalize_refund(p_purchase uuid, p_provider text, p_event_id text, p_amount int) returns text
language plpgsql security definer set search_path = public as $$
declare p public.purchases; v_contributor uuid;
begin
  select * into p from public.purchases where id = p_purchase for update;
  if not found then return 'unknown_purchase'; end if;
  if p.status = 'refunded' then return 'duplicate'; end if;
  if p.status <> 'paid' then return 'not_paid'; end if;
  for v_contributor in select distinct contributor_id from public.purchase_items where purchase_id = p_purchase order by contributor_id loop
    perform pg_advisory_xact_lock(hashtextextended('mf-royalty:' || v_contributor::text, 0));
  end loop;
  update public.purchases set status = 'refunded' where id = p_purchase;
  update public.licenses set status = 'revoked', revoked_at = now() where purchase_item_id in (select id from public.purchase_items where purchase_id = p_purchase);
  insert into public.ledger_entries (contributor_id, amount_minor, entry_type, available_at, purchase_item_id)
    select pi.contributor_id, -pi.contributor_share_minor, 'refund_reversal', greatest(now(), coalesce(e.available_at, now())), pi.id
    from public.purchase_items pi left join public.ledger_entries e on e.purchase_item_id = pi.id and e.entry_type = 'earning'
    where pi.purchase_id = p_purchase and pi.contributor_share_minor > 0;
  if p.method = 'credits' then
    insert into public.credit_ledger (user_id, delta, reason, ref_type, ref_id)
      select p.buyer_id, sum(credits_spent)::int, 'refund_return', 'purchase', p.id::text from public.purchase_items where purchase_id = p_purchase having sum(credits_spent) > 0;
  elsif p_amount > 0 then
    insert into public.payment_transactions (purchase_id, provider, provider_event_id, kind, amount_minor, currency)
      values (p_purchase, p_provider, p_event_id, 'refund', p_amount, p.currency) on conflict (provider, provider_event_id) do nothing;
  end if;
  update public.refunds set status = 'processed', processed_at = now() where purchase_id = p_purchase and status in ('requested', 'approved');
  return 'refunded';
end $$;

 
create function public.contributor_royalty_progress()
returns table(asset_group text, license_count bigint, next_rate_bps int, calendar_year int)
language sql stable security definer set search_path=public as $$
  with counts as (
    select case when a.media_type='video' then 'video' else 'image' end as grp, count(*) as n
    from public.licenses l join public.purchase_items pi on pi.id=l.purchase_item_id
    join public.assets a on a.id=pi.asset_id
    where pi.contributor_id=auth.uid() and l.status='active'
      and l.issued_at >= (date_trunc('year',now() at time zone 'UTC') at time zone 'UTC')
      and l.issued_at < ((date_trunc('year',now() at time zone 'UTC') + interval '1 year') at time zone 'UTC')
    group by 1
  )
  select g.grp, coalesce(c.n,0), public.royalty_bps(g.grp,coalesce(c.n,0)+1),extract(year from now() at time zone 'UTC')::int
  from (values ('image'),('video')) g(grp) left join counts c on c.grp=g.grp
$$;
revoke all on function public.contributor_royalty_progress() from public, anon, authenticated;
grant execute on function public.contributor_royalty_progress() to authenticated;
create function public.contributor_royalty_sales()
returns table(item_id uuid, asset_id uuid, title text, license_name text, share_minor int, sold_at timestamptz, refunded boolean, share_bps int, royalty_group text, royalty_year int, royalty_license_number bigint)
language sql stable security definer set search_path=public as $$
  select pi.id,pi.asset_id,m.title,lt.name,pi.contributor_share_minor,p.paid_at,p.status='refunded',pi.contributor_share_bps,pi.royalty_group,pi.royalty_year,pi.royalty_license_number
  from public.purchase_items pi join public.purchases p on p.id=pi.purchase_id and p.status in ('paid','refunded')
  join public.asset_metadata m on m.asset_id=pi.asset_id join public.license_types lt on lt.id=pi.license_type_id
  where pi.contributor_id=auth.uid() order by p.paid_at desc,pi.id limit 200
$$;
revoke all on function public.contributor_royalty_sales() from public, anon, authenticated;
grant execute on function public.contributor_royalty_sales() to authenticated;

-- Provider-neutral compliance workflow: tax residence and entity classification only.
-- Raw identity documents and tax identifiers must stay with an approved external process/provider.
create table public.contributor_compliance (
  contributor_id uuid primary key references public.contributor_profiles(user_id) on delete restrict,
  tax_country text not null check(tax_country ~ '^[A-Z]{2}$'),
  entity_type text not null check(entity_type in ('individual','business')),
  identity_status text not null default 'pending' check(identity_status in ('pending','verified','rejected')),
  tax_status text not null default 'pending' check(tax_status in ('pending','verified','rejected')),
  identity_feedback text,
  tax_feedback text,
  submitted_at timestamptz not null default now(),
  identity_reviewed_at timestamptz,
  tax_reviewed_at timestamptz
);
alter table public.contributor_compliance enable row level security;
revoke all on public.contributor_compliance from public,anon,authenticated;
grant select on public.contributor_compliance to authenticated;
create policy contributor_compliance_read on public.contributor_compliance for select to authenticated
using (contributor_id=auth.uid() or public.has_role(auth.uid(),'admin'));
create function public.submit_compliance(p_country text,p_entity text) returns void
language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid();
begin
  if not public.has_role(uid,'contributor') then raise exception 'compliance: contributor required'; end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' or p_entity is null or p_entity not in ('individual','business') then raise exception 'compliance: invalid country or account type'; end if;
  perform 1 from public.contributor_profiles where user_id=uid for update;
  if not found then raise exception 'compliance: contributor profile missing'; end if;
  if exists(select 1 from public.contributor_payouts where contributor_id=uid and status in ('requested','approved')) then
    raise exception 'compliance: resolve the open payout before changing verification details';
  end if;
  insert into public.contributor_compliance(contributor_id,tax_country,entity_type) values(uid,p_country,p_entity)
  on conflict(contributor_id) do update set tax_country=excluded.tax_country,entity_type=excluded.entity_type,
    identity_status='pending',tax_status='pending',identity_feedback=null,tax_feedback=null,submitted_at=now(),identity_reviewed_at=null,tax_reviewed_at=null;
  update public.contributor_profiles set verification_status='pending' where user_id=uid;
end $$;
revoke all on function public.submit_compliance(text,text) from public,anon,authenticated;
grant execute on function public.submit_compliance(text,text) to authenticated;
create function public.review_compliance(p_user uuid,p_kind text,p_decision text,p_note text,p_reference text) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform public._require_admin();
  if p_user=auth.uid() then raise exception 'compliance: staff cannot verify themselves'; end if;
  if p_kind is null or p_kind not in ('identity','tax') or p_decision is null or p_decision not in ('verified','rejected') then raise exception 'compliance: invalid decision'; end if;
  p_note:=nullif(trim(coalesce(p_note,'')), '');
  p_reference:=nullif(trim(coalesce(p_reference,'')), '');
  if char_length(p_note)>500 or char_length(p_reference)>120 or (p_decision='verified' and p_reference is null) or (p_decision='rejected' and p_note is null) then
    raise exception 'compliance: enter an external verification case reference or rejection feedback';
  end if;
  perform 1 from public.contributor_profiles where user_id=p_user for update;
  if not found then raise exception 'compliance: contributor profile missing'; end if;
  if p_kind='identity' then
    update public.contributor_compliance set identity_status=p_decision,identity_feedback=p_note,identity_reviewed_at=now() where contributor_id=p_user;
    if not found then raise exception 'compliance: no onboarding request'; end if;
    update public.contributor_profiles set verification_status=p_decision::public.verification_status where user_id=p_user;
  else
    update public.contributor_compliance set tax_status=p_decision,tax_feedback=p_note,tax_reviewed_at=now() where contributor_id=p_user;
    if not found then raise exception 'compliance: no onboarding request'; end if;
  end if;
  perform public._audit('compliance_'||p_kind||'_'||p_decision,'user',p_user::text,jsonb_build_object('external_case_reference',p_reference));
end $$;
revoke all on function public.review_compliance(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.review_compliance(uuid,text,text,text,text) to authenticated;

create function public.enforce_payout_compliance() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.status in ('requested','approved') then
    perform 1 from public.contributor_profiles where user_id=new.contributor_id for update;
    if not exists(select 1 from public.contributor_compliance where contributor_id=new.contributor_id and identity_status='verified' and tax_status='verified')
      or not exists(select 1 from public.contributor_profiles where user_id=new.contributor_id and verification_status='verified')
      or not exists(select 1 from public.profiles where id=new.contributor_id and account_status='active')
      or not exists(select 1 from public.contributor_payout_profiles where contributor_id=new.contributor_id and status='verified') then
      raise exception 'payout: verified identity, tax onboarding and payout details are required';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enforce_payout_compliance() from public,anon,authenticated;
create trigger payout_compliance_gate before insert or update of status on public.contributor_payouts
for each row execute function public.enforce_payout_compliance();

notify pgrst, 'reload schema';
commit;
