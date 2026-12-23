-- Phase 2: catalogue, search, favorites, collections.
-- Original files are NEVER referenced from publicly readable tables (asset_originals has no client access).

create extension if not exists pg_trgm with schema public;

create type public.media_type as enum ('image', 'video', 'vector', 'illustration');
create type public.asset_status as enum ('uploading', 'processing', 'in_review', 'approved', 'rejected', 'suspended', 'withdrawn');
create type public.licensing_status as enum ('pending', 'cleared', 'blocked');
create type public.orientation as enum ('horizontal', 'vertical', 'square');
create type public.preview_kind as enum ('thumbnail', 'preview_image', 'preview_video');

create table public.asset_categories (
  id smallint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  sort_order smallint not null default 0
);
insert into public.asset_categories (slug, name, sort_order) values
 ('business-finance', 'Business & finance', 1),
 ('technology-ai', 'Technology & artificial intelligence', 2),
 ('healthcare-medicine', 'Healthcare & medicine', 3),
 ('science-research', 'Science & research', 4),
 ('nature-wildlife', 'Nature & wildlife', 5),
 ('travel-tourism', 'Travel & tourism', 6),
 ('architecture-interiors', 'Architecture & interiors', 7),
 ('automotive-transportation', 'Automotive & transportation', 8),
 ('education', 'Education', 9),
 ('food-lifestyle', 'Food & lifestyle', 10),
 ('abstract-backgrounds', 'Abstract backgrounds', 11),
 ('industrial-manufacturing', 'Industrial & manufacturing', 12),
 ('people-culture', 'People & culture', 13);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.profiles(id) on delete restrict,
  media_type public.media_type not null,
  original_filename text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  width int check (width > 0),
  height int check (height > 0),
  duration_seconds numeric(8,2) check (duration_seconds >= 0),
  frame_rate numeric(6,2) check (frame_rate > 0),
  status public.asset_status not null default 'uploading',
  licensing_status public.licensing_status not null default 'pending',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approved_has_published_at check (status <> 'approved' or published_at is not null)
);
create index assets_public_idx on public.assets (published_at desc) where status = 'approved' and licensing_status = 'cleared';
create index assets_contributor_idx on public.assets (contributor_id, created_at desc);
create trigger assets_touch before update on public.assets for each row execute function public.touch_updated_at();

-- Private pointer to the original file. RLS on, zero client policies, no grants.
create table public.asset_originals (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  storage_key text not null,
  sha256 text
);

create table public.asset_metadata (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  description text check (char_length(description) <= 2000),
  category_id smallint references public.asset_categories(id),
  secondary_category_id smallint references public.asset_categories(id),
  orientation public.orientation,
  keywords text[] not null default '{}' check (cardinality(keywords) <= 50),
  ai_generated boolean not null default false,
  search_vector tsvector
);
create index asset_metadata_fts_idx on public.asset_metadata using gin (search_vector);
create index asset_metadata_title_trgm_idx on public.asset_metadata using gin (title public.gin_trgm_ops);
create index asset_metadata_category_idx on public.asset_metadata (category_id);

create function public.asset_metadata_tsv() returns trigger language plpgsql as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(array_to_string(new.keywords, ' '), '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(new.description, '')), 'C');
  return new;
end $$;
create trigger asset_metadata_tsv_trg before insert or update on public.asset_metadata
  for each row execute function public.asset_metadata_tsv();

create table public.asset_previews (
  id bigint generated always as identity primary key,
  asset_id uuid not null references public.assets(id) on delete cascade,
  kind public.preview_kind not null,
  storage_key text not null,
  width int,
  height int,
  unique (asset_id, kind)
);

create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, asset_id)
);
create index favorites_user_idx on public.favorites (user_id, created_at desc);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create table public.collection_items (
  collection_id uuid not null references public.collections(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, asset_id)
);
create index collection_items_asset_idx on public.collection_items (asset_id);

create function public.limit_collections() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.collections where user_id = new.user_id) >= 100 then
    raise exception 'collection limit reached';
  end if;
  return new;
end $$;
create trigger collections_limit before insert on public.collections for each row execute function public.limit_collections();

create table public.search_analytics (
  id bigint generated always as identity primary key,
  query_normalized text not null,
  user_id uuid references public.profiles(id) on delete set null,
  result_count int not null default 0,
  created_at timestamptz not null default now()
);
create index search_analytics_recent_idx on public.search_analytics (created_at desc, query_normalized);

-- ---------- visibility helpers & RLS ----------
create function public.can_view_asset(_asset uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assets a
    where a.id = _asset
      and ((a.status = 'approved' and a.licensing_status = 'cleared')
           or a.contributor_id = auth.uid()
           or public.has_role(auth.uid(), 'admin')
           or public.has_role(auth.uid(), 'moderator'))
  );
$$;
grant execute on function public.can_view_asset(uuid) to anon, authenticated;

alter table public.asset_categories enable row level security;
alter table public.assets enable row level security;
alter table public.asset_originals enable row level security;
alter table public.asset_metadata enable row level security;
alter table public.asset_previews enable row level security;
alter table public.favorites enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;
alter table public.search_analytics enable row level security;

revoke all on public.asset_originals from anon, authenticated;
revoke all on public.search_analytics from anon, authenticated;

create policy categories_read on public.asset_categories for select to anon, authenticated using (true);
create policy categories_admin on public.asset_categories for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create policy assets_select on public.assets for select to anon, authenticated using (
  (status = 'approved' and licensing_status = 'cleared')
  or contributor_id = auth.uid()
  or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'moderator'));
create policy asset_metadata_select on public.asset_metadata for select to anon, authenticated using (public.can_view_asset(asset_id));
create policy asset_previews_select on public.asset_previews for select to anon, authenticated using (public.can_view_asset(asset_id));
-- Write policies for contributors arrive in Phase 3 with the upload pipeline.

create policy favorites_own on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_view_asset(asset_id));
create policy collections_own on public.collections for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy collection_items_own on public.collection_items for all to authenticated
  using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()))
  with check (public.can_view_asset(asset_id)
              and exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()));

-- Public contributor directory: only active contributors with at least one published asset.
create view public.public_contributors as
select p.id, p.display_name, cp.bio, count(a.id)::int as asset_count
from public.profiles p
join public.contributor_profiles cp on cp.user_id = p.id
join public.assets a on a.contributor_id = p.id and a.status = 'approved' and a.licensing_status = 'cleared'
where p.account_status = 'active'
group by p.id, p.display_name, cp.bio;
grant select on public.public_contributors to anon, authenticated;

-- ---------- search ----------
-- Ranking (v1, hard-coded; made admin-configurable in Phase 5):
--   score = 0.8 * text relevance (FTS rank + 0.5 * trigram title similarity) + 0.2 * freshness (30-day half-life style decay)
-- Engagement, quality and contributor-reliability signals are added once that data exists.
create function public.search_assets(
  p_q text default null,
  p_media public.media_type default null,
  p_category text default null,
  p_orientation public.orientation default null,
  p_min_width int default null,
  p_max_duration numeric default null,
  p_contributor uuid default null,
  p_sort text default 'relevance',
  p_limit int default 24,
  p_offset int default 0
) returns table (
  id uuid, title text, media_type public.media_type, width int, height int, duration_seconds numeric,
  orientation public.orientation, thumb_key text, contributor_id uuid, contributor_name text,
  published_at timestamptz, rank double precision, total_count bigint
)
language sql stable security invoker set search_path = public as $$
  with q as (
    select nullif(trim(p_q), '') as raw,
           case when nullif(trim(p_q), '') is null then null else websearch_to_tsquery('simple', trim(p_q)) end as tsq
  ), base as (
    select a.id, m.title, a.media_type, a.width, a.height, a.duration_seconds, m.orientation,
           (select pv.storage_key from asset_previews pv where pv.asset_id = a.id and pv.kind = 'thumbnail') as thumb_key,
           a.contributor_id, c.display_name as contributor_name, a.published_at,
           (case when q.raw is null then 0 else (ts_rank_cd(m.search_vector, q.tsq) + similarity(m.title, q.raw) * 0.5) end)::float8 as relevance
    from assets a
    join asset_metadata m on m.asset_id = a.id
    left join public_contributors c on c.id = a.contributor_id
    cross join q
    where a.status = 'approved' and a.licensing_status = 'cleared'
      and (q.raw is null or m.search_vector @@ q.tsq or m.title % q.raw
           or position(lower(q.raw) in lower(coalesce(c.display_name, ''))) > 0)
      and (p_media is null or a.media_type = p_media)
      and (p_orientation is null or m.orientation = p_orientation)
      and (p_min_width is null or a.width >= p_min_width)
      and (p_max_duration is null or a.duration_seconds <= p_max_duration)
      and (p_contributor is null or a.contributor_id = p_contributor)
      and (p_category is null or exists (
            select 1 from asset_categories cat
            where cat.slug = p_category and cat.id in (m.category_id, m.secondary_category_id)))
  ), scored as (
    select base.*,
           (base.relevance * 0.8
            + (1.0 / (1.0 + greatest(extract(epoch from (now() - base.published_at)), 0) / 86400.0 / 30.0)) * 0.2)::float8 as rank
    from base
  )
  select s.id, s.title, s.media_type, s.width, s.height, s.duration_seconds, s.orientation, s.thumb_key,
         s.contributor_id, s.contributor_name, s.published_at, s.rank, count(*) over () as total_count
  from scored s
  order by (case when p_sort = 'newest' then extract(epoch from s.published_at)::float8 else s.rank end) desc nulls last, s.id
  limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0);
$$;

create function public.get_asset_cards(p_ids uuid[]) returns table (
  id uuid, title text, media_type public.media_type, width int, height int, duration_seconds numeric,
  orientation public.orientation, thumb_key text, contributor_id uuid, contributor_name text, published_at timestamptz
) language sql stable security invoker set search_path = public as $$
  select a.id, m.title, a.media_type, a.width, a.height, a.duration_seconds, m.orientation,
         (select pv.storage_key from asset_previews pv where pv.asset_id = a.id and pv.kind = 'thumbnail'),
         a.contributor_id, c.display_name, a.published_at
  from assets a
  join asset_metadata m on m.asset_id = a.id
  left join public_contributors c on c.id = a.contributor_id
  where a.id = any (p_ids[1:200]);
$$;

create function public.get_asset_detail(p_id uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'media_type', a.media_type, 'width', a.width, 'height', a.height,
    'duration_seconds', a.duration_seconds, 'frame_rate', a.frame_rate,
    'published_at', a.published_at, 'status', a.status,
    'title', m.title, 'description', m.description, 'keywords', to_jsonb(m.keywords),
    'orientation', m.orientation, 'ai_generated', m.ai_generated,
    'category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from asset_categories c where c.id = m.category_id),
    'secondary_category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from asset_categories c where c.id = m.secondary_category_id),
    'contributor', (select jsonb_build_object('id', pc.id, 'name', pc.display_name) from public_contributors pc where pc.id = a.contributor_id),
    'previews', coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('key', p.storage_key, 'width', p.width, 'height', p.height))
                          from asset_previews p where p.asset_id = a.id), '{}'::jsonb)
  )
  from assets a join asset_metadata m on m.asset_id = a.id
  where a.id = p_id;
$$;

create function public.suggest_terms(p_q text) returns table (term text)
language sql stable security invoker set search_path = public as $$
  select distinct lower(k) as term
  from assets a join asset_metadata m on m.asset_id = a.id, unnest(m.keywords) as k
  where a.status = 'approved' and a.licensing_status = 'cleared'
    and char_length(trim(p_q)) >= 2
    and starts_with(lower(k), lower(trim(p_q)))
  order by 1
  limit 8;
$$;

create function public.log_search(p_q text, p_result_count int) returns void
language plpgsql security definer set search_path = public as $$
declare n text := left(lower(regexp_replace(trim(coalesce(p_q, '')), '\s+', ' ', 'g')), 100);
begin
  if char_length(n) < 2 then return; end if;
  insert into search_analytics (query_normalized, user_id, result_count)
  values (n, auth.uid(), greatest(coalesce(p_result_count, 0), 0));
end $$;
revoke all on function public.log_search(text, int) from public;
grant execute on function public.log_search(text, int) to anon, authenticated;

-- Only queries that returned results and were issued at least 3 times in 7 days are surfaced.
create function public.trending_searches(p_limit int default 8) returns table (term text)
language sql stable security definer set search_path = public as $$
  select query_normalized from search_analytics
  where created_at > now() - interval '7 days' and result_count > 0
  group by query_normalized having count(*) >= 3
  order by count(*) desc, query_normalized
  limit least(greatest(p_limit, 1), 20);
$$;
revoke all on function public.trending_searches(int) from public;
grant execute on function public.trending_searches(int) to anon, authenticated;
