-- Phase 1 foundation: profiles, roles, contributor/buyer profiles, settings, audit log.
-- RLS is enabled on every table. Clients can never grant themselves privileged roles.

create type public.app_role as enum ('buyer', 'contributor', 'moderator', 'admin');
create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.account_status as enum ('active', 'restricted', 'suspended');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  country_code char(2),
  account_status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

create table public.buyer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.contributor_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  bio text check (char_length(bio) <= 1000),
  verification_status public.verification_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_actor_idx on public.admin_audit_logs (actor_id, created_at desc);

-- ---------- helpers ----------
create or replace function public.has_role(_user uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user and role = _role);
$$;
revoke all on function public.has_role(uuid, public.app_role) from public;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger contributor_profiles_touch before update on public.contributor_profiles for each row execute function public.touch_updated_at();

-- New auth user => profile + buyer role. Never assigns privileged roles.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)));
  insert into public.user_roles (user_id, role) values (new.id, 'buyer');
  insert into public.buyer_profiles (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Self-service contributor application (verification still required before payouts).
create or replace function public.become_contributor() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.user_roles (user_id, role) values (auth.uid(), 'contributor') on conflict do nothing;
  insert into public.contributor_profiles (user_id) values (auth.uid()) on conflict do nothing;
end $$;
revoke all on function public.become_contributor() from public;
grant execute on function public.become_contributor() to authenticated;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.buyer_profiles enable row level security;
alter table public.contributor_profiles enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));
-- Users may edit their own display name/country only; status is protected by the trigger below.
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.protect_profile_status() returns trigger language plpgsql as $$
begin
  if new.account_status is distinct from old.account_status
     and not public.has_role(auth.uid(), 'admin')
     and current_user not in ('postgres', 'service_role') then
    raise exception 'account_status can only be changed by an administrator';
  end if;
  return new;
end $$;
create trigger profiles_protect_status before update on public.profiles for each row execute function public.protect_profile_status();

-- user_roles: read own (admins read all). No insert/update/delete policies => clients cannot write.
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy buyer_profiles_select_own on public.buyer_profiles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy contributor_profiles_select on public.contributor_profiles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));
create policy contributor_profiles_update_own on public.contributor_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.protect_verification() returns trigger language plpgsql as $$
begin
  if new.verification_status is distinct from old.verification_status
     and not public.has_role(auth.uid(), 'admin')
     and current_user not in ('postgres', 'service_role') then
    raise exception 'verification_status can only be changed by an administrator';
  end if;
  return new;
end $$;
create trigger contributor_protect_verification before update on public.contributor_profiles for each row execute function public.protect_verification();

create policy platform_settings_admin on public.platform_settings for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

-- Audit log: admins read; writes happen server-side (service role / definer functions) only. Append-only.
create policy audit_select_admin on public.admin_audit_logs for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
revoke update, delete on public.admin_audit_logs from authenticated, anon;
