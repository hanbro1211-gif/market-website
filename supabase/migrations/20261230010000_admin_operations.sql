-- Additive: worker heartbeat, retry, takedown, categories, orders, audit log and overview for staff.
begin;

create table if not exists public.worker_heartbeats (name text primary key, last_seen timestamptz not null default now());
alter table public.worker_heartbeats enable row level security;
revoke all on public.worker_heartbeats from anon, authenticated;
grant select on public.worker_heartbeats to authenticated;
grant select, insert, update on public.worker_heartbeats to service_role;
create policy worker_heartbeats_staff on public.worker_heartbeats for select to authenticated
  using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'moderator'));

create or replace function public.admin_retry_processing(p_asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'moderator')) then raise exception 'admin: not permitted'; end if;
  update public.assets a set processing_status='pending', processing_error=null
    from public.asset_uploads u
    where a.id=p_asset and u.asset_id=a.id and a.status='uploading' and a.processing_status='failed'
      and u.status='uploaded' and u.scan_status <> 'infected';
  if not found then raise exception 'admin: only failed, non-infected uploads can be retried'; end if;
  perform public._audit('asset.retry_processing','asset',p_asset::text);
end $$;

-- Takedown and restore. A takedown hides the asset and blocks new downloads; nothing is deleted.
create or replace function public.admin_set_publication(p_asset uuid,p_action text,p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'admin: give a reason'; end if;
  if p_action='suspend' then
    update public.assets set status='suspended' where id=p_asset and status='approved';
  elsif p_action='restore' then
    update public.assets set status='approved' where id=p_asset and status='suspended';
  else raise exception 'admin: unknown action';
  end if;
  if not found then raise exception 'admin: the asset is not in a state that allows this'; end if;
  perform public._audit('asset.'||p_action,'asset',p_asset::text,jsonb_build_object('reason',left(trim(p_reason),500)));
end $$;

create or replace function public.admin_save_category(p_id int,p_slug text,p_name text,p_sort int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := trim(coalesce(p_name,'')); v_slug text := lower(trim(coalesce(p_slug,'')));
begin
  perform public._require_admin();
  if char_length(v_name) not between 2 and 80 then raise exception 'admin: the name needs 2 to 80 characters'; end if;
  if p_sort is null or p_sort not between 0 and 1000 then raise exception 'admin: order must be 0 to 1000'; end if;
  if p_id is null then
    if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 60 then raise exception 'admin: use lowercase letters, numbers and hyphens for the address'; end if;
    if exists(select 1 from public.asset_categories where slug=v_slug) then raise exception 'admin: that address is already used'; end if;
    insert into public.asset_categories(slug,name,sort_order) values (v_slug,v_name,p_sort);
  else
    update public.asset_categories set name=v_name, sort_order=p_sort where id=p_id;
    if not found then raise exception 'admin: category not found'; end if;
  end if;
  perform public._audit('category.save','category',coalesce(p_id::text,v_slug),jsonb_build_object('name',v_name));
end $$;

create or replace function public.admin_list_orders(p_offset int)
returns table(id uuid,buyer_email text,status text,method text,provider text,currency text,total_minor int,created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query select p.id, u.email::text, p.status::text, p.method::text, p.provider::text, p.currency::text, p.total_minor, p.created_at
    from public.purchases p left join auth.users u on u.id=p.buyer_id
    order by p.created_at desc, p.id limit 100 offset greatest(coalesce(p_offset,0),0);
end $$;

create or replace function public.admin_list_audit(p_offset int)
returns table(id bigint,actor_email text,action text,target_type text,target_id text,details jsonb,created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query select l.id, u.email::text, l.action, l.target_type, l.target_id, l.details, l.created_at
    from public.admin_audit_logs l left join auth.users u on u.id=l.actor_id
    order by l.id desc limit 100 offset greatest(coalesce(p_offset,0),0);
end $$;

create or replace function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'contributors', (select count(*) from public.user_roles where role='contributor'),
    'assets_by_status', (select coalesce(jsonb_object_agg(s,n),'{}'::jsonb) from (select status::text s, count(*) n from public.assets group by 1) x),
    'processing_waiting', (select count(*) from public.assets where status='uploading' and processing_status in ('pending','blocked','running')),
    'processing_failed', (select count(*) from public.assets where status='uploading' and processing_status='failed'),
    'open_support', (select count(*) from public.support_messages where status='open'),
    'open_refunds', (select count(*) from public.refunds where status in ('requested','approved')),
    'open_payouts', (select count(*) from public.contributor_payouts where status in ('requested','approved')),
    'paid_orders_30d', (select count(*) from public.purchases where status='paid' and paid_at > now() - interval '30 days'),
    'downloads_30d', (select count(*) from public.download_events where created_at > now() - interval '30 days'),
    'searches_30d', (select count(*) from public.search_analytics where created_at > now() - interval '30 days'),
    'worker_last_seen', (select max(last_seen) from public.worker_heartbeats),
    'originals_bytes', (select coalesce(sum(declared_size),0) from public.asset_uploads where intake_provider='supabase-test')
  );
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_retry_processing(uuid)','admin_set_publication(uuid,text,text)','admin_save_category(int,text,text,int)','admin_list_orders(int)','admin_list_audit(int)','admin_overview()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
commit;
