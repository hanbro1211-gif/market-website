-- Phase 6: licences, checkout, credits/subscriptions, revenue split, immutable ledger, payouts, refunds.
-- Principles: every price/total/share is computed in SQL; clients only name an asset + licence code.
-- Money state changes happen in SECURITY DEFINER functions; provider-confirmed steps are service-role only.
-- All amounts are integer minor units (e.g. cents) in ONE settlement currency (platform_settings 'commerce.currency').

alter table public.asset_metadata add column editorial_only boolean not null default false;

-- ---------- catalogue of what can be sold ----------
create table public.license_types (
  id smallint generated always as identity primary key,
  code text not null unique check (code ~ '^[a-z_]+$'),
  name text not null,
  summary text not null,
  usage_terms text not null,
  credit_cost int check (credit_cost > 0),          -- null = cannot be redeemed with credits
  purchasable boolean not null default true,         -- custom licences are quote-based, not self-serve
  sort_order smallint not null default 0
);
insert into public.license_types (code, name, summary, usage_terms, credit_cost, purchasable, sort_order) values
 ('standard', 'Standard commercial', 'Commercial use in digital and print media.',
  'DRAFT TERMS - REQUIRES LEGAL REVIEW. Commercial use of the asset in digital and print media for the licensee. No resale, sublicensing or redistribution of the file on its own. No use as, or as part of, a trademark or logo. Subject to the Mediaflicker Terms.', 1, true, 1),
 ('extended', 'Extended commercial', 'Standard rights plus merchandise and resale products.',
  'DRAFT TERMS - REQUIRES LEGAL REVIEW. All Standard rights, plus use on products intended for resale and use with unlimited audience size. No redistribution of the file on its own. Subject to the Mediaflicker Terms.', 3, true, 2),
 ('editorial', 'Editorial', 'News, commentary and educational use only.',
  'DRAFT TERMS - REQUIRES LEGAL REVIEW. Editorial use only (news, commentary, education). Not for advertising, promotion or merchandise. Subject to the Mediaflicker Terms.', null, true, 3),
 ('custom', 'Custom', 'Arranged individually.', 'Quote-based. Contact the platform.', null, false, 4);

-- Prices are admin-managed. NO prices are seeded: see supabase/seed_pricing.example.sql.
create table public.license_prices (
  license_type_id smallint not null references public.license_types(id) on delete cascade,
  media_type public.media_type not null,
  amount_minor int not null check (amount_minor > 0),
  active boolean not null default true,
  primary key (license_type_id, media_type)
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]+$'),
  name text not null,
  billing_interval text not null check (billing_interval in ('month', 'year')),
  price_minor int not null check (price_minor > 0),
  credits_per_period int not null check (credits_per_period >= 0),
  provider_price_ref text,
  active boolean not null default true,
  sort_order smallint not null default 0
);

create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  kind text not null check (kind in ('percent', 'fixed')),
  value int not null check (value > 0),             -- percent: basis points (1000 = 10%); fixed: minor units
  valid_from timestamptz,
  valid_until timestamptz,
  max_redemptions int check (max_redemptions > 0),
  redeemed_count int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 9000)
);
create unique index discount_codes_code_idx on public.discount_codes (lower(code));

insert into public.platform_settings (key, value) values
  ('commerce.currency', '"USD"'::jsonb),
  ('commerce.contributor_share_bps', '6000'::jsonb),   -- EXAMPLE default (60/40); admin-changeable
  ('commerce.hold_days', '14'::jsonb),                 -- earnings stay pending this long (refund window)
  ('commerce.refund_window_days', '14'::jsonb),
  ('commerce.min_payout_minor', '5000'::jsonb),        -- EXAMPLE minimum withdrawal
  ('commerce.min_total_minor', '50'::jsonb),           -- discounts can never push a total below this
  ('commerce.credit_value_minor', '100'::jsonb)        -- EXAMPLE: monetary value of one credit, used for contributor earnings
on conflict do nothing;

-- ---------- purchases / licences ----------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'canceled', 'refunded', 'needs_review')),
  method text not null check (method in ('provider', 'credits')),
  provider text,
  provider_ref text,
  currency char(3) not null,
  subtotal_minor int not null check (subtotal_minor >= 0),
  discount_minor int not null default 0 check (discount_minor >= 0),
  total_minor int not null check (total_minor >= 0),
  discount_code_id uuid references public.discount_codes(id),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (buyer_id, idempotency_key),
  unique (provider, provider_ref)
);
create index purchases_buyer_idx on public.purchases (buyer_id, created_at desc);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  asset_id uuid not null references public.assets(id) on delete restrict,
  contributor_id uuid not null references public.profiles(id) on delete restrict,
  license_type_id smallint not null references public.license_types(id),
  list_price_minor int not null check (list_price_minor > 0),
  net_minor int not null check (net_minor >= 0),            -- what the split is calculated on
  credits_spent int not null default 0,
  contributor_share_bps int,
  contributor_share_minor int,
  platform_share_minor int,
  check (contributor_share_minor is null or contributor_share_minor + platform_share_minor = net_minor)
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);
create index purchase_items_contributor_idx on public.purchase_items (contributor_id);
create index purchase_items_asset_idx on public.purchase_items (asset_id);

create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  purchase_item_id uuid not null unique references public.purchase_items(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  asset_id uuid not null references public.assets(id) on delete restrict,
  license_type_id smallint not null references public.license_types(id),
  certificate_no text not null unique,
  terms_snapshot text not null,
  asset_title_snapshot text not null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  issued_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index licenses_one_active_idx on public.licenses (buyer_id, asset_id, license_type_id) where status = 'active';
create index licenses_buyer_idx on public.licenses (buyer_id, issued_at desc);

create table public.download_events (
  id bigint generated always as identity primary key,
  license_id uuid not null references public.licenses(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index download_events_license_idx on public.download_events (license_id, created_at desc);

create table public.discount_redemptions (
  code_id uuid not null references public.discount_codes(id),
  user_id uuid not null references public.profiles(id),
  purchase_id uuid not null references public.purchases(id),
  created_at timestamptz not null default now(),
  primary key (code_id, user_id)
);

-- ---------- provider events ----------
create table public.payment_transactions (
  id bigint generated always as identity primary key,
  purchase_id uuid not null references public.purchases(id),
  provider text not null,
  provider_event_id text not null,
  kind text not null check (kind in ('charge', 'refund')),
  amount_minor int not null check (amount_minor >= 0),
  currency char(3) not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);
create table public.webhook_events (
  provider text not null,
  event_id text not null,
  event_type text not null,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

-- ---------- credits & subscriptions ----------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  plan_id uuid not null references public.plans(id),
  status text not null check (status in ('active', 'past_due', 'canceled', 'expired')),
  provider text not null,
  provider_subscription_id text not null,
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_subscription_id)
);
create unique index subscriptions_one_live_idx on public.subscriptions (user_id) where status in ('active', 'past_due');
create trigger subscriptions_touch before update on public.subscriptions for each row execute function public.touch_updated_at();

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('subscription_grant', 'redeem', 'refund_return', 'adjustment')),
  ref_type text,
  ref_id text,
  created_at timestamptz not null default now()
);
create index credit_ledger_user_idx on public.credit_ledger (user_id);
create unique index credit_grant_once_idx on public.credit_ledger (ref_type, ref_id) where reason = 'subscription_grant';
-- Credits do not expire in this version (decision pending).

-- ---------- contributor payouts & ledger ----------
create table public.contributor_payout_profiles (
  contributor_id uuid primary key references public.profiles(id) on delete cascade,
  provider text not null default 'manual',
  provider_account_ref text check (char_length(provider_account_ref) <= 200),
  status text not null default 'pending' check (status in ('pending', 'verified', 'restricted')),
  updated_at timestamptz not null default now()
);
create table public.contributor_payouts (
  id uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.profiles(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  status text not null default 'requested' check (status in ('requested', 'approved', 'paid', 'failed', 'rejected', 'canceled')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  provider_payout_ref text,
  failure_reason text,
  completed_at timestamptz
);
create unique index payouts_one_open_idx on public.contributor_payouts (contributor_id) where status in ('requested', 'approved');

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  contributor_id uuid not null references public.profiles(id),
  amount_minor bigint not null check (amount_minor <> 0),
  entry_type text not null check (entry_type in ('earning', 'refund_reversal', 'payout_reserve', 'payout_release', 'adjustment')),
  available_at timestamptz not null default now(),
  purchase_item_id uuid references public.purchase_items(id),
  payout_id uuid references public.contributor_payouts(id),
  note text,
  created_at timestamptz not null default now()
);
create index ledger_contributor_idx on public.ledger_entries (contributor_id, created_at);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id),
  requested_by uuid not null references public.profiles(id),
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'processed', 'failed')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index refunds_one_open_idx on public.refunds (purchase_id) where status in ('requested', 'approved');

-- Append-only money tables.
create function public.forbid_mutation() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger ledger_entries_immutable before update or delete on public.ledger_entries for each row execute function public.forbid_mutation();
create trigger credit_ledger_immutable before update or delete on public.credit_ledger for each row execute function public.forbid_mutation();
create trigger payment_transactions_immutable before update or delete on public.payment_transactions for each row execute function public.forbid_mutation();
create trigger ledger_entries_no_truncate before truncate on public.ledger_entries for each statement execute function public.forbid_mutation();
create trigger credit_ledger_no_truncate before truncate on public.credit_ledger for each statement execute function public.forbid_mutation();
create trigger payment_transactions_no_truncate before truncate on public.payment_transactions for each statement execute function public.forbid_mutation();

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['license_types','license_prices','plans','discount_codes','purchases','purchase_items','licenses','download_events',
    'discount_redemptions','payment_transactions','webhook_events','subscriptions','credit_ledger','contributor_payout_profiles',
    'contributor_payouts','ledger_entries','refunds'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- Private money tables: no writes from clients, no anonymous access at all.
  foreach t in array array['purchases','purchase_items','licenses','download_events','discount_redemptions','payment_transactions','webhook_events',
    'subscriptions','credit_ledger','contributor_payout_profiles','contributor_payouts','ledger_entries','refunds'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;
revoke all on public.webhook_events from authenticated;

create policy license_types_read on public.license_types for select to anon, authenticated using (true);
create policy license_prices_read on public.license_prices for select to anon, authenticated using (active);
create policy plans_read on public.plans for select to anon, authenticated using (active);
create policy license_types_admin on public.license_types for all to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy license_prices_admin on public.license_prices for all to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy plans_admin on public.plans for all to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy discount_codes_admin on public.discount_codes for all to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create policy purchases_select on public.purchases for select to authenticated using (buyer_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy purchase_items_select on public.purchase_items for select to authenticated using (
  exists (select 1 from public.purchases p where p.id = purchase_id and p.buyer_id = auth.uid()) or public.has_role(auth.uid(), 'admin'));
create policy licenses_select on public.licenses for select to authenticated using (buyer_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy download_events_select on public.download_events for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy payment_transactions_admin on public.payment_transactions for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy subscriptions_select on public.subscriptions for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy credit_ledger_select on public.credit_ledger for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy payout_profiles_select on public.contributor_payout_profiles for select to authenticated using (contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy payouts_select on public.contributor_payouts for select to authenticated using (contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy ledger_select on public.ledger_entries for select to authenticated using (contributor_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy refunds_select on public.refunds for select to authenticated using (requested_by = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- ---------- internal helpers (not callable by clients) ----------
create function public.setting_int(k text, d int) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from public.platform_settings where key = k), d);
$$;
create function public.setting_text(k text, d text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value #>> '{}' from public.platform_settings where key = k), d);
$$;
create function public._require_admin() returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then raise exception 'admin: not permitted'; end if;
end $$;
create function public._audit(p_action text, p_type text, p_id text, p_details jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, details) values (auth.uid(), p_action, p_type, p_id, p_details);
$$;

create function public._resolve_offer(p_uid uuid, p_asset uuid, p_license text)
returns table (o_contributor uuid, o_license_type smallint, o_price int, o_credit_cost int)
language plpgsql security definer set search_path = public as $$
declare v_asset public.assets; v_lt public.license_types; v_price int; v_editorial boolean;
begin
  if p_uid is null then raise exception 'checkout: please log in'; end if;
  if not exists (select 1 from public.profiles where id = p_uid and account_status = 'active') then raise exception 'checkout: your account cannot make purchases'; end if;
  select * into v_asset from public.assets where id = p_asset and status = 'approved' and licensing_status = 'cleared';
  if not found then raise exception 'checkout: this asset is not available'; end if;
  if v_asset.contributor_id = p_uid then raise exception 'checkout: you cannot license your own asset'; end if;
  select * into v_lt from public.license_types where code = p_license and purchasable;
  if not found then raise exception 'checkout: unknown licence type'; end if;
  select m.editorial_only into v_editorial from public.asset_metadata m where m.asset_id = p_asset;
  if (v_lt.code = 'editorial') <> coalesce(v_editorial, false) then raise exception 'checkout: this licence is not available for this asset'; end if;
  select lp.amount_minor into v_price from public.license_prices lp where lp.license_type_id = v_lt.id and lp.media_type = v_asset.media_type and lp.active;
  if not found then raise exception 'checkout: no price is set for this licence'; end if;
  if exists (select 1 from public.licenses l where l.buyer_id = p_uid and l.asset_id = p_asset and l.license_type_id = v_lt.id and l.status = 'active') then
    raise exception 'checkout: you already hold this licence';
  end if;
  return query select v_asset.contributor_id, v_lt.id, v_price, v_lt.credit_cost;
end $$;

-- Idempotent. Issues licences and records contributor earnings (pending until the hold period ends).
create function public.fulfill_purchase(p_purchase uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.purchases; it record; v_share int := public.setting_int('commerce.contributor_share_bps', 6000);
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
  update public.purchases set status = 'paid', paid_at = now() where id = p_purchase;
  for it in
    select pi.*, lt.usage_terms, lt.name as lt_name, m.title as asset_title
    from public.purchase_items pi
    join public.license_types lt on lt.id = pi.license_type_id
    join public.asset_metadata m on m.asset_id = pi.asset_id
    where pi.purchase_id = p_purchase
  loop
    v_c := ((it.net_minor::bigint * v_share) / 10000)::int;
    v_p := it.net_minor - v_c;
    update public.purchase_items set contributor_share_bps = v_share, contributor_share_minor = v_c, platform_share_minor = v_p where id = it.id;
    insert into public.licenses (purchase_item_id, buyer_id, asset_id, license_type_id, certificate_no, terms_snapshot, asset_title_snapshot)
      values (it.id, p.buyer_id, it.asset_id, it.license_type_id,
              'MF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), it.lt_name || ': ' || it.usage_terms, it.asset_title);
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

-- ---------- buyer-facing ----------
create function public.get_license_options(p_asset uuid)
returns table (code text, name text, summary text, price_minor int, credit_cost int, owned boolean)
language sql stable security definer set search_path = public as $$
  select lt.code, lt.name, lt.summary, lp.amount_minor, lt.credit_cost,
         exists (select 1 from public.licenses l where l.buyer_id = auth.uid() and l.asset_id = a.id and l.license_type_id = lt.id and l.status = 'active')
  from public.assets a
  join public.asset_metadata m on m.asset_id = a.id
  join public.license_prices lp on lp.media_type = a.media_type and lp.active
  join public.license_types lt on lt.id = lp.license_type_id and lt.purchasable
  where a.id = p_asset and a.status = 'approved' and a.licensing_status = 'cleared'
    and (lt.code = 'editorial') = m.editorial_only
  order by lt.sort_order;
$$;

create function public.create_checkout(p_asset uuid, p_license text, p_code text, p_idem text)
returns table (o_purchase uuid, o_total int)
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_ex public.purchases; v_o record; v_dc public.discount_codes; v_disc int := 0;
        v_total int; v_pid uuid; v_min int := public.setting_int('commerce.min_total_minor', 50);
begin
  if v_uid is null then raise exception 'checkout: please log in'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'checkout: invalid request'; end if;
  select * into v_ex from public.purchases where buyer_id = v_uid and idempotency_key = p_idem;
  if found then return query select v_ex.id, v_ex.total_minor; return; end if;
  select * into v_o from public._resolve_offer(v_uid, p_asset, p_license);
  if nullif(trim(coalesce(p_code, '')), '') is not null then
    select * into v_dc from public.discount_codes
      where lower(code) = lower(trim(p_code)) and active and (valid_from is null or valid_from <= now())
        and (valid_until is null or valid_until > now()) and (max_redemptions is null or redeemed_count < max_redemptions);
    if not found then raise exception 'checkout: invalid or expired discount code'; end if;
    if exists (select 1 from public.discount_redemptions where code_id = v_dc.id and user_id = v_uid) then raise exception 'checkout: you already used this discount code'; end if;
    v_disc := case when v_dc.kind = 'percent' then ((v_o.o_price::bigint * v_dc.value) / 10000)::int else v_dc.value end;
    v_disc := greatest(0, least(v_disc, v_o.o_price - v_min));
  end if;
  v_total := v_o.o_price - v_disc;
  insert into public.purchases (buyer_id, status, method, currency, subtotal_minor, discount_minor, total_minor, discount_code_id, idempotency_key)
    values (v_uid, 'pending', 'provider', public.setting_text('commerce.currency', 'USD'), v_o.o_price, v_disc, v_total, v_dc.id, p_idem)
    returning id into v_pid;
  insert into public.purchase_items (purchase_id, asset_id, contributor_id, license_type_id, list_price_minor, net_minor)
    values (v_pid, p_asset, v_o.o_contributor, v_o.o_license_type, v_o.o_price, v_total);
  return query select v_pid, v_total;
end $$;

create function public.redeem_credits(p_asset uuid, p_license text, p_idem text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_ex public.purchases; v_o record; v_bal int; v_pid uuid; v_val int := public.setting_int('commerce.credit_value_minor', 100);
begin
  if v_uid is null then raise exception 'checkout: please log in'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'checkout: invalid request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  select * into v_ex from public.purchases where buyer_id = v_uid and idempotency_key = p_idem;
  if found then return v_ex.id; end if;
  select * into v_o from public._resolve_offer(v_uid, p_asset, p_license);
  if v_o.o_credit_cost is null then raise exception 'checkout: this licence cannot be redeemed with credits'; end if;
  select coalesce(sum(delta), 0) into v_bal from public.credit_ledger where user_id = v_uid;
  if v_bal < v_o.o_credit_cost then raise exception 'checkout: not enough credits'; end if;
  insert into public.purchases (buyer_id, status, method, currency, subtotal_minor, discount_minor, total_minor, idempotency_key)
    values (v_uid, 'pending', 'credits', public.setting_text('commerce.currency', 'USD'), 0, 0, 0, p_idem) returning id into v_pid;
  insert into public.purchase_items (purchase_id, asset_id, contributor_id, license_type_id, list_price_minor, net_minor, credits_spent)
    values (v_pid, p_asset, v_o.o_contributor, v_o.o_license_type, v_o.o_price, v_o.o_credit_cost * v_val, v_o.o_credit_cost);
  insert into public.credit_ledger (user_id, delta, reason, ref_type, ref_id) values (v_uid, -v_o.o_credit_cost, 'redeem', 'purchase', v_pid::text);
  perform public.fulfill_purchase(v_pid);
  return v_pid;
end $$;

create function public.credit_balance() returns int language sql stable security invoker set search_path = public as $$
  select coalesce(sum(delta), 0)::int from public.credit_ledger where user_id = auth.uid();
$$;

create function public.request_refund(p_purchase uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.purchases;
begin
  select * into p from public.purchases where id = p_purchase and buyer_id = auth.uid();
  if not found then raise exception 'refund: purchase not found'; end if;
  if p.status <> 'paid' then raise exception 'refund: only paid purchases can be refunded'; end if;
  if p.paid_at < now() - make_interval(days => public.setting_int('commerce.refund_window_days', 14)) then raise exception 'refund: the refund window has passed'; end if;
  insert into public.refunds (purchase_id, requested_by, reason) values (p_purchase, auth.uid(), left(trim(p_reason), 1000));
exception when unique_violation then raise exception 'refund: a refund request is already open for this purchase';
end $$;

-- ---------- provider-confirmed steps (service role only) ----------
create function public.mark_purchase_paid(p_purchase uuid, p_provider text, p_provider_ref text, p_event_id text, p_amount int, p_currency text) returns text
language plpgsql security definer set search_path = public as $$
declare p public.purchases; v_rows int;
begin
  select * into p from public.purchases where id = p_purchase for update;
  if not found then return 'unknown_purchase'; end if;
  insert into public.payment_transactions (purchase_id, provider, provider_event_id, kind, amount_minor, currency)
    values (p_purchase, p_provider, p_event_id, 'charge', p_amount, p_currency) on conflict (provider, provider_event_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return 'duplicate'; end if;
  if p.method <> 'provider' then return 'not_a_provider_purchase'; end if;
  if p.total_minor <> p_amount or p.currency <> p_currency then
    update public.purchases set status = 'needs_review', provider = p_provider, provider_ref = p_provider_ref where id = p_purchase and status in ('pending', 'failed', 'canceled');
    return 'amount_mismatch';
  end if;
  update public.purchases set provider = p_provider, provider_ref = p_provider_ref where id = p_purchase;
  perform public.fulfill_purchase(p_purchase);
  return 'paid';
end $$;

create function public.finalize_refund(p_purchase uuid, p_provider text, p_event_id text, p_amount int) returns text
language plpgsql security definer set search_path = public as $$
declare p public.purchases;
begin
  select * into p from public.purchases where id = p_purchase for update;
  if not found then return 'unknown_purchase'; end if;
  if p.status = 'refunded' then return 'duplicate'; end if;
  if p.status <> 'paid' then return 'not_paid'; end if;
  update public.purchases set status = 'refunded' where id = p_purchase;
  update public.licenses set status = 'revoked', revoked_at = now() where purchase_item_id in (select id from public.purchase_items where purchase_id = p_purchase);
  insert into public.ledger_entries (contributor_id, amount_minor, entry_type, available_at, purchase_item_id)
    select contributor_id, -contributor_share_minor, 'refund_reversal', now(), id from public.purchase_items where purchase_id = p_purchase and contributor_share_minor > 0;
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

create function public.apply_subscription_event(p_user uuid, p_plan text, p_provider text, p_sub_ref text, p_start timestamptz, p_end timestamptz) returns text
language plpgsql security definer set search_path = public as $$
declare v_plan public.plans;
begin
  select * into v_plan from public.plans where code = p_plan;
  if not found then return 'unknown_plan'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then return 'unknown_user'; end if;
  insert into public.subscriptions (user_id, plan_id, status, provider, provider_subscription_id, current_period_start, current_period_end)
    values (p_user, v_plan.id, 'active', p_provider, p_sub_ref, p_start, p_end)
  on conflict (provider, provider_subscription_id) do update
    set status = 'active', plan_id = excluded.plan_id, current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end;
  if v_plan.credits_per_period > 0 then
    insert into public.credit_ledger (user_id, delta, reason, ref_type, ref_id)
      values (p_user, v_plan.credits_per_period, 'subscription_grant', 'sub_period', p_sub_ref || ':' || extract(epoch from p_start)::bigint)
    on conflict (ref_type, ref_id) where reason = 'subscription_grant' do nothing;
  end if;
  return 'ok';
end $$;

create function public.cancel_subscription_event(p_provider text, p_sub_ref text, p_immediate boolean) returns void
language sql security definer set search_path = public as $$
  update public.subscriptions set cancel_at_period_end = true, status = case when p_immediate then 'canceled' else status end
  where provider = p_provider and provider_subscription_id = p_sub_ref;
$$;

-- ---------- contributor money ----------
create function public.contributor_balance()
returns table (available bigint, pending bigint, lifetime_earned bigint, paid_out bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount_minor) filter (where available_at <= now()), 0),
         coalesce(sum(amount_minor) filter (where available_at > now()), 0),
         coalesce(sum(amount_minor) filter (where entry_type in ('earning', 'refund_reversal')), 0),
         (select coalesce(sum(amount_minor), 0) from public.contributor_payouts where contributor_id = auth.uid() and status = 'paid')
  from public.ledger_entries where contributor_id = auth.uid();
$$;

create function public.contributor_sales()
returns table (item_id uuid, asset_id uuid, title text, license_name text, share_minor int, sold_at timestamptz, refunded boolean)
language sql stable security definer set search_path = public as $$
  select pi.id, pi.asset_id, m.title, lt.name, pi.contributor_share_minor, p.paid_at, p.status = 'refunded'
  from public.purchase_items pi
  join public.purchases p on p.id = pi.purchase_id and p.status in ('paid', 'refunded')
  join public.asset_metadata m on m.asset_id = pi.asset_id
  join public.license_types lt on lt.id = pi.license_type_id
  where pi.contributor_id = auth.uid() order by p.paid_at desc limit 200;
$$;

create function public.contributor_monthly_revenue()
returns table (month date, sales int, earned_minor bigint)
language sql stable security definer set search_path = public as $$
  select date_trunc('month', created_at)::date, (count(*) filter (where entry_type = 'earning'))::int,
         sum(amount_minor) filter (where entry_type in ('earning', 'refund_reversal'))
  from public.ledger_entries where contributor_id = auth.uid() and created_at > now() - interval '12 months'
    and entry_type in ('earning', 'refund_reversal')
  group by 1 order by 1 desc;
$$;

create function public.contributor_asset_performance()
returns table (asset_id uuid, title text, licenses_sold int, earned_minor bigint)
language sql stable security definer set search_path = public as $$
  select pi.asset_id, m.title, count(*)::int, sum(pi.contributor_share_minor)::bigint
  from public.purchase_items pi join public.purchases p on p.id = pi.purchase_id and p.status = 'paid'
  join public.asset_metadata m on m.asset_id = pi.asset_id
  where pi.contributor_id = auth.uid() group by pi.asset_id, m.title order by 3 desc limit 50;
$$;

create function public.request_payout(p_amount bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_avail bigint; v_pid uuid;
begin
  if v_uid is null or not public.has_role(v_uid, 'contributor') then raise exception 'payout: contributor account required'; end if;
  perform 1 from public.contributor_profiles where user_id = v_uid and verification_status = 'verified' for update;
  if not found then raise exception 'payout: identity verification is required before payouts'; end if;
  if not exists (select 1 from public.contributor_payout_profiles where contributor_id = v_uid and status = 'verified') then
    raise exception 'payout: your payout details have not been verified yet';
  end if;
  if p_amount is null or p_amount < public.setting_int('commerce.min_payout_minor', 5000) then raise exception 'payout: amount is below the minimum withdrawal'; end if;
  select coalesce(sum(amount_minor), 0) into v_avail from public.ledger_entries where contributor_id = v_uid and available_at <= now();
  if p_amount > v_avail then raise exception 'payout: amount exceeds your available balance'; end if;
  insert into public.contributor_payouts (contributor_id, amount_minor, currency) values (v_uid, p_amount, public.setting_text('commerce.currency', 'USD')) returning id into v_pid;
  insert into public.ledger_entries (contributor_id, amount_minor, entry_type, payout_id) values (v_uid, -p_amount, 'payout_reserve', v_pid);
  return v_pid;
exception when unique_violation then raise exception 'payout: you already have an open withdrawal request';
end $$;

create function public.cancel_payout(p_payout uuid) returns void
language plpgsql security definer set search_path = public as $$
declare po public.contributor_payouts;
begin
  select * into po from public.contributor_payouts where id = p_payout and contributor_id = auth.uid() and status = 'requested' for update;
  if not found then raise exception 'payout: request not found or already reviewed'; end if;
  update public.contributor_payouts set status = 'canceled', completed_at = now() where id = p_payout;
  insert into public.ledger_entries (contributor_id, amount_minor, entry_type, payout_id) values (po.contributor_id, po.amount_minor, 'payout_release', p_payout);
end $$;

-- ---------- admin finance ----------
create function public.admin_review_payout(p_payout uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare po public.contributor_payouts;
begin
  perform public._require_admin();
  select * into po from public.contributor_payouts where id = p_payout for update;
  if not found or po.status <> 'requested' then raise exception 'admin: payout is not awaiting review'; end if;
  update public.contributor_payouts set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(p_note, 500), completed_at = case when p_approve then null else now() end where id = p_payout;
  if not p_approve then
    insert into public.ledger_entries (contributor_id, amount_minor, entry_type, payout_id) values (po.contributor_id, po.amount_minor, 'payout_release', p_payout);
  end if;
  perform public._audit(case when p_approve then 'payout_approved' else 'payout_rejected' end, 'payout', p_payout::text, jsonb_build_object('amount_minor', po.amount_minor));
end $$;

create function public.admin_finish_payout(p_payout uuid, p_paid boolean, p_ref text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare po public.contributor_payouts;
begin
  perform public._require_admin();
  select * into po from public.contributor_payouts where id = p_payout for update;
  if not found or po.status <> 'approved' then raise exception 'admin: payout is not approved'; end if;
  if p_paid and nullif(trim(coalesce(p_ref, '')), '') is null then raise exception 'admin: enter the payment reference'; end if;
  update public.contributor_payouts set status = case when p_paid then 'paid' else 'failed' end, provider_payout_ref = left(p_ref, 200),
    failure_reason = case when p_paid then null else left(p_reason, 500) end, completed_at = now() where id = p_payout;
  if not p_paid then
    insert into public.ledger_entries (contributor_id, amount_minor, entry_type, payout_id) values (po.contributor_id, po.amount_minor, 'payout_release', p_payout);
  end if;
  perform public._audit(case when p_paid then 'payout_paid' else 'payout_failed' end, 'payout', p_payout::text, jsonb_build_object('amount_minor', po.amount_minor));
end $$;

create function public.admin_decide_refund(p_refund uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.refunds;
begin
  perform public._require_admin();
  select * into r from public.refunds where id = p_refund for update;
  if not found or r.status <> 'requested' then raise exception 'admin: refund is not awaiting a decision'; end if;
  update public.refunds set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = left(p_note, 500) where id = p_refund;
  perform public._audit(case when p_approve then 'refund_approved' else 'refund_rejected' end, 'refund', p_refund::text, '{}');
end $$;

create function public.admin_set_contributor_verification(p_user uuid, p_status public.verification_status) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.contributor_profiles set verification_status = p_status where user_id = p_user;
  perform public._audit('contributor_verification_set', 'user', p_user::text, jsonb_build_object('status', p_status));
end $$;

create function public.admin_set_payout_profile_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_status not in ('pending', 'verified', 'restricted') then raise exception 'admin: invalid status'; end if;
  update public.contributor_payout_profiles set status = p_status, updated_at = now() where contributor_id = p_user;
  perform public._audit('payout_profile_status_set', 'user', p_user::text, jsonb_build_object('status', p_status));
end $$;

create function public.admin_finance_summary()
returns table (gross_minor bigint, platform_minor bigint, contributor_minor bigint, open_payout_minor bigint, refunds_open int, purchases_needing_review int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query select
    (select coalesce(sum(total_minor), 0) from public.purchases where status = 'paid')::bigint,
    (select coalesce(sum(pi.platform_share_minor), 0) from public.purchase_items pi join public.purchases p on p.id = pi.purchase_id and p.status = 'paid')::bigint,
    (select coalesce(sum(pi.contributor_share_minor), 0) from public.purchase_items pi join public.purchases p on p.id = pi.purchase_id and p.status = 'paid')::bigint,
    (select coalesce(sum(amount_minor), 0) from public.contributor_payouts where status in ('requested', 'approved'))::bigint,
    (select count(*) from public.refunds where status in ('requested', 'approved'))::int,
    (select count(*) from public.purchases where status = 'needs_review')::int;
end $$;

-- ---------- execute privileges ----------
-- Supabase grants EXECUTE on new functions to anon/authenticated/service_role by default, so revoke explicitly.
do $$
declare f text;
begin
  foreach f in array array['setting_int(text,int)', 'setting_text(text,text)', '_require_admin()', '_audit(text,text,text,jsonb)',
    '_resolve_offer(uuid,uuid,text)', 'fulfill_purchase(uuid)', 'mark_purchase_paid(uuid,text,text,text,int,text)',
    'finalize_refund(uuid,text,text,int)', 'apply_subscription_event(uuid,text,text,text,timestamptz,timestamptz)',
    'cancel_subscription_event(text,text,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['get_license_options(uuid)', 'create_checkout(uuid,text,text,text)', 'redeem_credits(uuid,text,text)', 'credit_balance()',
    'request_refund(uuid,text)', 'contributor_balance()', 'contributor_sales()', 'contributor_monthly_revenue()', 'contributor_asset_performance()',
    'request_payout(bigint)', 'cancel_payout(uuid)', 'admin_review_payout(uuid,boolean,text)', 'admin_finish_payout(uuid,boolean,text,text)',
    'admin_decide_refund(uuid,boolean,text)', 'admin_set_contributor_verification(uuid,public.verification_status)',
    'admin_set_payout_profile_status(uuid,text)', 'admin_finance_summary()',
    -- tighten Phase 3 functions the same way
    'create_asset_upload(public.media_type,text,bigint)', 'delete_draft_asset(uuid)', 'bump_ai_suggestions(uuid)',
    'save_ownership_declaration(uuid,boolean)', 'submit_asset(uuid)', 'contributor_asset_counts()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Display currency is public; every other platform setting stays admin-only.
create policy platform_settings_public_currency on public.platform_settings for select to anon, authenticated using (key = 'commerce.currency');
