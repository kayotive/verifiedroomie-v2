-- Removes the free Connect Points that came with accounts (welcome gift and owner first-apartment gift).
-- Every account keeps only the points it paid for (or that an admin added by hand), up to what it holds now.
-- Admin accounts are not touched. Run it ONCE.
--
-- Every change is written to the points history with the reason "free_points_removed", and the list of
-- who lost how many points is saved in public.free_points_removed, so it can be undone for one person
-- if someone complains (see sql/undo_free_points_removed_one_user.sql).

create table if not exists public.free_points_removed (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  balance_before integer not null,
  balance_after integer not null,
  points_removed integer not null,
  removed_at timestamptz not null default now()
);
alter table public.free_points_removed enable row level security;
revoke all on public.free_points_removed from anon, authenticated;

do $$
begin
  perform set_config('vr.reason', 'free_points_removed', true);

  with calc as (
    select p.id,
           p.connect_points as before_pts,
           least(
             p.connect_points,
             greatest(
               coalesce((select sum(pay.points) from public.payments pay
                          where pay.user_id = p.id and pay.status = 'paid'), 0),
               coalesce((select sum(l.delta) from public.points_ledger l
                          where l.user_id = p.id and l.reason in ('purchase', 'admin_credit')), 0)
             )
           ) as keep_pts
      from public.profiles p
     where p.connect_points > 0
       and not coalesce(p.is_admin, false)
  ),
  upd as (
    update public.profiles p
       set connect_points = c.keep_pts
      from calc c
     where p.id = c.id
       and c.keep_pts < c.before_pts
    returning p.id as uid, c.before_pts, c.keep_pts
  )
  insert into public.free_points_removed (user_id, balance_before, balance_after, points_removed)
  select uid, before_pts, keep_pts, before_pts - keep_pts from upd;
end;
$$;
