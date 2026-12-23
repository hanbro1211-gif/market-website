-- Run manually in the Supabase SQL editor AFTER the person has signed up normally.
-- No default admin account or password exists anywhere in this project.
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'REPLACE_WITH_ADMIN_EMAIL'
on conflict do nothing;

insert into public.admin_audit_logs (action, target_type, details)
values ('admin_provisioned', 'user', jsonb_build_object('email', 'REPLACE_WITH_ADMIN_EMAIL'));
