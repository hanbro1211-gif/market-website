-- Phase 3: contributor onboarding, uploads, processing state, ownership/release records.
-- Clients never write assets/uploads directly: they call SECURITY DEFINER functions below,
-- and processing results are written server-side with the service role.

create type public.processing_status as enum ('pending', 'running', 'succeeded', 'failed', 'blocked');
create type public.scan_status as enum ('pending', 'clean', 'infected', 'error', 'not_configured');
create type public.upload_status as enum ('initiated', 'uploaded', 'aborted', 'failed');

alter table public.contributor_profiles
  add column country_code char(2) check (country_code ~ '^[A-Z]{2}$'),
  add column portfolio_url text check (portfolio_url is null or (portfolio_url ~* '^https://[^[:space:]]+$' and char_length(portfolio_url) <= 300)),
  add column terms_accepted_at timestamptz;

alter table public.assets
  add column processing_status public.processing_status not null default 'pending',
  add column processing_error text,
  add column submitted_at timestamptz;

alter table public.asset_metadata
  add column contains_people boolean not null default false,
  add column contains_property boolean not null default false,
  add column ai_suggestion_count smallint not null default 0;

create table public.asset_uploads (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  storage_key text not null,
  ext text not null,
  content_type text not null,
  declared_size bigint not null check (declared_size > 0),
  multipart_upload_id text,
  part_size int not null,
  part_count int not null check (part_count between 1 and 10000),
  status public.upload_status not null default 'initiated',
  scan_status public.scan_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger asset_uploads_touch before update on public.asset_uploads for each row execute function public.touch_updated_at();

create table public.ownership_declarations (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  contributor_id uuid not null references public.profiles(id),
  declared_owner boolean not null check (declared_owner),
  third_party_content boolean not null default false,
  declaration_version text not null,
  declared_at timestamptz not null default now()
);

create table public.model_releases (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  contributor_id uuid not null references public.profiles(id),
  holder_name text not null check (char_length(holder_name) between 2 and 120),
  signed_on date not null check (signed_on <= current_date),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create table public.property_releases (like public.model_releases including all);
alter table public.property_releases add constraint property_releases_asset_fk foreign key (asset_id) references public.assets(id) on delete cascade;
alter table public.property_releases add constraint property_releases_contrib_fk foreign key (contributor_id) references public.profiles(id);
create index model_releases_asset_idx on public.model_releases (asset_id);
create index property_releases_asset_idx on public.property_releases (asset_id);

insert into public.platform_settings (key, value) values ('uploads.allow_unscanned', 'false'::jsonb) on conflict do nothing;

-- ---------- helpers & RLS ----------
create function public.can_edit_asset(_asset uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assets a
    where a.id = _asset and a.contributor_id = auth.uid() and a.status in ('uploading', 'rejected'));
$$;
grant execute on function public.can_edit_asset(uuid) to authenticated;

alter table public.asset_uploads enable row level security;
alter table public.ownership_declarations enable row level security;
alter table public.model_releases enable row level security;
alter table public.property_releases enable row level security;
revoke insert, update, delete on public.asset_uploads from authenticated, anon;
revoke insert, update, delete on public.ownership_declarations from authenticated, anon;

create policy asset_uploads_select on public.asset_uploads for select to authenticated using (
  exists (select 1 from public.assets a where a.id = asset_id and a.contributor_id = auth.uid())
  or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));
create policy ownership_select on public.ownership_declarations for select to authenticated using (
  contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));

create policy asset_metadata_update_own on public.asset_metadata for update to authenticated
  using (public.can_edit_asset(asset_id)) with check (public.can_edit_asset(asset_id));

create policy model_releases_select on public.model_releases for select to authenticated using (
  contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));
create policy model_releases_insert on public.model_releases for insert to authenticated
  with check (contributor_id = auth.uid() and public.can_edit_asset(asset_id));
create policy model_releases_delete on public.model_releases for delete to authenticated
  using (contributor_id = auth.uid() and public.can_edit_asset(asset_id));
create policy property_releases_select on public.property_releases for select to authenticated using (
  contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));
create policy property_releases_insert on public.property_releases for insert to authenticated
  with check (contributor_id = auth.uid() and public.can_edit_asset(asset_id));
create policy property_releases_delete on public.property_releases for delete to authenticated
  using (contributor_id = auth.uid() and public.can_edit_asset(asset_id));

-- Contributors may edit text metadata only; server-computed fields are protected.
create function public.protect_metadata_columns() returns trigger language plpgsql as $$
begin
  if current_user not in ('postgres', 'service_role') then
    new.ai_suggestion_count := old.ai_suggestion_count;
    new.orientation := old.orientation;
  end if;
  return new;
end $$;
create trigger asset_metadata_protect before update on public.asset_metadata for each row execute function public.protect_metadata_columns();

-- ---------- contributor functions ----------
create function public.create_asset_upload(p_media public.media_type, p_filename text, p_size bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_stem text; v_title text;
begin
  if auth.uid() is null then raise exception 'upload: not authenticated'; end if;
  if not public.has_role(auth.uid(), 'contributor') then raise exception 'upload: contributor account required'; end if;
  if not exists (select 1 from profiles where id = auth.uid() and account_status = 'active') then raise exception 'upload: account is restricted'; end if;
  if not exists (select 1 from contributor_profiles where user_id = auth.uid() and terms_accepted_at is not null) then
    raise exception 'upload: accept the contributor terms in Profile settings first';
  end if;
  if p_size is null or p_size < 1 or p_size > 5368709120 then raise exception 'upload: invalid file size'; end if;
  if p_filename is null or char_length(p_filename) not between 1 and 255 then raise exception 'upload: invalid filename'; end if;
  if (select count(*) from assets where contributor_id = auth.uid() and status = 'uploading') >= 300 then
    raise exception 'upload: too many unsubmitted drafts; submit or delete some first';
  end if;
  v_stem := regexp_replace(p_filename, '\.[^.]*$', '');
  v_title := case when char_length(trim(v_stem)) >= 3 then left(trim(v_stem), 200) else 'Untitled asset' end;
  insert into assets (id, contributor_id, media_type, original_filename, file_size_bytes)
    values (v_id, auth.uid(), p_media, p_filename, p_size);
  insert into asset_metadata (asset_id, title) values (v_id, v_title);
  return v_id;
end $$;

create function public.delete_draft_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from assets where id = p_asset and contributor_id = auth.uid() and status = 'uploading';
  if not found then raise exception 'upload: draft not found'; end if;
end $$;

create function public.bump_ai_suggestions(p_asset uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_asset(p_asset) then raise exception 'ai: asset not editable'; end if;
  update asset_metadata set ai_suggestion_count = ai_suggestion_count + 1 where asset_id = p_asset and ai_suggestion_count < 5;
  if not found then raise exception 'ai: suggestion limit reached for this asset'; end if;
end $$;

create function public.save_ownership_declaration(p_asset uuid, p_third_party boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_asset(p_asset) then raise exception 'submit: asset not editable'; end if;
  insert into ownership_declarations (asset_id, contributor_id, declared_owner, third_party_content, declaration_version)
    values (p_asset, auth.uid(), true, coalesce(p_third_party, false), '2026-12-draft-1')
  on conflict (asset_id) do update set third_party_content = excluded.third_party_content, declared_at = now();
end $$;

create function public.submit_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.assets; m public.asset_metadata; u public.asset_uploads; v_allow boolean;
begin
  if auth.uid() is null then raise exception 'submit: not authenticated'; end if;
  select * into a from assets where id = p_asset and contributor_id = auth.uid() for update;
  if not found then raise exception 'submit: asset not found'; end if;
  if a.status not in ('uploading', 'rejected') then raise exception 'submit: this asset was already submitted'; end if;
  if a.processing_status <> 'succeeded' then raise exception 'submit: file processing has not finished successfully'; end if;
  select * into u from asset_uploads where asset_id = p_asset;
  if not found then raise exception 'submit: upload record not found'; end if;
  select coalesce((select value = 'true'::jsonb from public.platform_settings where key = 'uploads.allow_unscanned'), false) into v_allow;
  if u.scan_status <> 'clean' and not (u.scan_status = 'not_configured' and v_allow) then
    raise exception 'submit: the security scan has not completed';
  end if;
  select * into m from asset_metadata where asset_id = p_asset;
  if m.category_id is null then raise exception 'submit: choose a category'; end if;
  if cardinality(m.keywords) < 5 then raise exception 'submit: add at least 5 keywords'; end if;
  if not exists (select 1 from ownership_declarations where asset_id = p_asset) then raise exception 'submit: confirm the ownership declaration'; end if;
  if m.contains_people and not exists (select 1 from model_releases where asset_id = p_asset) then raise exception 'submit: add a model release for identifiable people'; end if;
  if m.contains_property and not exists (select 1 from property_releases where asset_id = p_asset) then raise exception 'submit: add a property release'; end if;
  update assets set status = 'in_review', submitted_at = now(), licensing_status = 'pending' where id = p_asset;
end $$;

create function public.contributor_asset_counts() returns table (status public.asset_status, n int)
language sql stable security invoker set search_path = public as $$
  select status, count(*)::int from assets where contributor_id = auth.uid() group by status;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_asset_upload(public.media_type,text,bigint)', 'delete_draft_asset(uuid)', 'bump_ai_suggestions(uuid)',
    'save_ownership_declaration(uuid,boolean)', 'submit_asset(uuid)', 'contributor_asset_counts()'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
