-- Retry for lost phone alerts (29 Dec 2026). Safe to run more than once.
-- The database tells the app about each new notification, and that call sometimes fails ("HTTP2 framing layer").
-- Emails already had a retry. This gives phone alerts the same safety net: the app marks each alert as pushed,
-- and the 2-minute retry job sends again any recent alert that was never marked.
alter table public.notifications add column if not exists pushed_at timestamptz;

-- Everything that exists today counts as already handled, so nobody gets old alerts again
update public.notifications set pushed_at = created_at where pushed_at is null;

create index if not exists notifications_unpushed_idx
  on public.notifications (created_at)
  where pushed_at is null;
