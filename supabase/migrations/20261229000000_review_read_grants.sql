-- Already applied to the live project as restore_review_read_grants.
-- Read privilege only: RLS stays enabled and limits rows to the owner or staff.
grant select on public.asset_uploads, public.ownership_declarations, public.model_releases, public.property_releases to authenticated;
notify pgrst, 'reload schema';
