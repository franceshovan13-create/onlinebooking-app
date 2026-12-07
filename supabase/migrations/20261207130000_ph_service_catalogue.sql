-- Replace the service catalogue with common Philippine motorcycle services.
-- Existing bookings keep their own service_title/price snapshot, so renaming
-- and repricing the three current rows does not change past or open bookings.

update public.services set title = 'Change Oil & Gear Oil',                    price = 450, active = true where id = 'oil_change';
update public.services set title = 'Chain & Sprocket Cleaning / Adjustment',   price = 350, active = true where id = 'chain_drive';
update public.services set title = 'Brake Pad / Shoe Replacement & Fluid Check', price = 650, active = true where id = 'brake_inspect';

insert into public.services (id, title, price, active) values
  ('cvt_cleaning',  'CVT Cleaning & Regreasing',                  550, true),
  ('fi_cleaning',   'FI (Fuel Injector) & Throttle Body Cleaning', 850, true),
  ('tire_patch',    'Tire Patch / Vulcanizing & Air Check',       150, true),
  ('battery_check', 'Battery Check & Charging System Test',       250, true),
  ('tune_up',       'General Tune-Up & Spark Plug Replacement',   750, true)
on conflict (id) do update set title = excluded.title, price = excluded.price, active = true;
