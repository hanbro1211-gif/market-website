-- EXAMPLE ONLY. These numbers are placeholders to let you test checkout locally; choose your own prices.
-- Run in the Supabase SQL editor (as an admin/postgres). Amounts are minor units (2900 = 29.00 in the configured currency).
insert into public.license_prices (license_type_id, media_type, amount_minor)
select lt.id, m.media_type, m.amount
from public.license_types lt
join (values
  ('standard', 'image'::public.media_type, 2900), ('standard', 'vector', 2900), ('standard', 'illustration', 2900), ('standard', 'video', 7900),
  ('extended', 'image', 9900), ('extended', 'vector', 9900), ('extended', 'illustration', 9900), ('extended', 'video', 19900),
  ('editorial', 'image', 1900), ('editorial', 'video', 4900)
) as m(code, media_type, amount) on m.code = lt.code
on conflict do nothing;

insert into public.plans (code, name, billing_interval, price_minor, credits_per_period, sort_order) values
  ('starter-monthly', 'Starter (monthly)', 'month', 4900, 10, 1),
  ('pro-annual', 'Pro (annual)', 'year', 39900, 150, 2)
on conflict do nothing;

-- Optional test discount: 10% off, 100 redemptions.
insert into public.discount_codes (code, kind, value, max_redemptions) values ('WELCOME10', 'percent', 1000, 100) on conflict do nothing;
