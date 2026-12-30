-- Additive: visitor pricing, byte-based pilot upload capacity, support inbox, admin user management.
begin;

-- Logged-out visitors must see prices. The function only returns options for approved, cleared assets.
grant execute on function public.get_license_options(uuid) to anon;

-- Pilot capacity is now bounded by total bytes (600 MB, the previous worst case of 12 x 50 MB),
-- so many small files fit. Non-admins keep the limit of three assets.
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
  perform pg_catalog.pg_advisory_xact_lock(63733501);
  if (select coalesce(sum(declared_size),0) from public.asset_uploads where intake_provider='supabase-test') + p_size > 600000000 then
    raise exception 'upload: storage is full; contact MediaFlicker';
  end if;
  if not public.has_role(auth.uid(),'admin') and
     (select count(*) from public.asset_uploads u join public.assets a on a.id=u.asset_id where u.intake_provider='supabase-test' and a.contributor_id=auth.uid()) >= 3 then
    raise exception 'upload: test limit is three assets per contributor; delete a draft first';
  end if;
  v_id := public.create_asset_upload(v_media,p_filename,p_size);
  v_key := 'originals/'||auth.uid()::text||'/'||v_id::text||'/'||gen_random_uuid()::text||'.'||v_ext;
  insert into public.asset_uploads(asset_id,storage_key,ext,content_type,declared_size,part_size,part_count,intake_provider)
    values(v_id,v_key,v_ext,v_mime,p_size,p_size::int,1,'supabase-test');
  return query select v_id,v_key,v_mime;
end $$;

-- ---------- support inbox ----------
create table if not exists public.support_messages (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  email text not null check (char_length(email) between 5 and 254),
  subject text not null check (char_length(subject) between 3 and 150),
  message text not null check (char_length(message) between 10 and 4000),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);
alter table public.support_messages enable row level security;
revoke all on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;
grant update (status) on public.support_messages to authenticated;
grant select on public.support_messages to service_role;
create policy support_admin_select on public.support_messages for select to authenticated using (public.has_role(auth.uid(),'admin'));
create policy support_admin_update on public.support_messages for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create or replace function public.submit_support_message(p_email text,p_subject text,p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(coalesce(p_email,''))); v_subject text := trim(coalesce(p_subject,'')); v_message text := trim(coalesce(p_message,''));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then raise exception 'support: enter a valid email address'; end if;
  if char_length(v_subject) not between 3 and 150 then raise exception 'support: the subject needs 3 to 150 characters'; end if;
  if char_length(v_message) not between 10 and 4000 then raise exception 'support: the message needs 10 to 4000 characters'; end if;
  perform pg_catalog.pg_advisory_xact_lock(63733502);
  if (select count(*) from public.support_messages where email=v_email and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.support_messages where created_at > now() - interval '1 day') >= 200 then
    raise exception 'support: too many messages; please try again later';
  end if;
  insert into public.support_messages(user_id,email,subject,message) values (auth.uid(),v_email,v_subject,v_message);
end $$;
revoke all on function public.submit_support_message(text,text,text) from public;
grant execute on function public.submit_support_message(text,text,text) to anon, authenticated;

-- ---------- admin user management ----------
create or replace function public.admin_list_users(p_q text, p_offset int)
returns table(id uuid,email text,display_name text,account_status text,roles text[],created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  return query
    select p.id, u.email::text, p.display_name::text, p.account_status::text,
      coalesce((select array_agg(r.role::text order by r.role::text) from public.user_roles r where r.user_id=p.id), '{}'::text[]),
      p.created_at
    from public.profiles p join auth.users u on u.id=p.id
    where nullif(trim(coalesce(p_q,'')),'') is null
       or strpos(lower(u.email), lower(trim(p_q))) > 0 or strpos(lower(coalesce(p.display_name,'')), lower(trim(p_q))) > 0
    order by p.created_at desc, p.id limit 50 offset greatest(coalesce(p_offset,0),0);
end $$;

create or replace function public.admin_set_account_status(p_user uuid,p_status text,p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() or public.has_role(p_user,'admin') then raise exception 'admin: administrator accounts cannot be changed here'; end if;
  if p_status not in ('active','restricted','suspended') then raise exception 'admin: unknown status'; end if;
  if p_status <> 'active' and char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'admin: give a reason'; end if;
  update public.profiles set account_status = p_status::public.account_status where id = p_user;
  if not found then raise exception 'admin: user not found'; end if;
  perform public._audit('account.status','profile',p_user::text,jsonb_build_object('status',p_status,'reason',left(trim(coalesce(p_reason,'')),500)));
end $$;

create or replace function public.admin_set_moderator(p_user uuid,p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if not exists(select 1 from public.profiles where id=p_user) then raise exception 'admin: user not found'; end if;
  if p_enabled then
    insert into public.user_roles(user_id,role) values (p_user,'moderator') on conflict do nothing;
  else
    delete from public.user_roles where user_id=p_user and role='moderator';
  end if;
  perform public._audit('account.moderator','profile',p_user::text,jsonb_build_object('enabled',p_enabled));
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_list_users(text,int)','admin_set_account_status(uuid,text,text)','admin_set_moderator(uuid,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
commit;
