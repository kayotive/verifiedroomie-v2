-- Temporary welcome points: new accounts start with 2 Connect Points (was 0).
-- The Terms and FAQ still say new accounts start with none, on purpose: this is a safety net for
-- people who arrive by accident before launch. On launch day run sql/launch_day_RUN_ONCE.sql,
-- which sets this back to 0.
alter table public.profiles alter column connect_points set default 2;
