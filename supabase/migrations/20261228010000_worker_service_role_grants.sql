-- Grant the private processing worker only the table operations it needs.
-- This does not change RLS policies, expose originals to browser roles, or modify data.
grant select, update on table public.assets to service_role;
grant select, update on table public.asset_uploads to service_role;
grant select, insert, update on table public.asset_previews to service_role;
grant select, insert, update on table public.asset_originals to service_role;
grant select, update on table public.asset_metadata to service_role;
