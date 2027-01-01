-- Anonymous tally of requests that ended without an answer (1 Jan 2027). Safe to run more than once.
-- The app deletes a request when the sender cancels it or when nobody answers in 3 days, so those
-- could not be counted. This keeps one anonymous line for each: the kind of request and when it
-- ended. It stores NO names, ids or any personal details. Lines older than 90 days are deleted.

create table if not exists public.request_end_log (
  id bigint generated always as identity primary key,
  type text not null,
  kind text not null,
  ended_at timestamptz not null default now()
);
alter table public.request_end_log enable row level security;
revoke all on public.request_end_log from anon, authenticated;

create or replace function public.log_request_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_kind text;
begin
  begin
    if old.status = 'pending' then
      if tg_table_name = 'roommate_requests' then
        v_type := 'seeker_to_seeker';
      else
        select case when pa.user_type = 'seeker' and pb.user_type = 'owner' then 'seeker_to_owner'
                    when pa.user_type = 'owner' and pb.user_type = 'seeker' then 'owner_to_seeker'
                    else 'other' end
          into v_type
          from public.profiles pa, public.profiles pb
         where pa.id = old.requester_id and pb.id = old.receiver_id;
      end if;
      v_kind := case when auth.uid() is null then 'expired'
                     when auth.uid() = old.requester_id then 'cancelled'
                     else 'other' end;
      if v_type is not null then
        insert into public.request_end_log (type, kind) values (v_type, v_kind);
      end if;
    end if;
  exception when others then
    null;
  end;
  return old;
end;
$$;
revoke execute on function public.log_request_end() from public, anon, authenticated;

drop trigger if exists log_request_end_trg on public.connections;
create trigger log_request_end_trg after delete on public.connections
  for each row execute function public.log_request_end();
drop trigger if exists log_request_end_trg on public.roommate_requests;
create trigger log_request_end_trg after delete on public.roommate_requests
  for each row execute function public.log_request_end();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('purge-request-end-log') where exists (select 1 from cron.job where jobname = 'purge-request-end-log');
    perform cron.schedule('purge-request-end-log', '20 2 * * *', $c$delete from public.request_end_log where ended_at < now() - interval '90 days'$c$);
  end if;
end $$;

create or replace function public.admin_connection_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Admins only.';
  end if;

  with ev as (
    select case when pa.user_type = 'seeker' and pb.user_type = 'owner' then 'seeker_to_owner'
                when pa.user_type = 'owner' and pb.user_type = 'seeker' then 'owner_to_seeker'
                else 'other' end as t,
           c.created_at, case c.status when 'accepted' then 'accepted' when 'rejected' then 'declined' when 'declined' then 'declined' else 'pending' end as s,
           c.requester_id as a, c.receiver_id as b
      from public.connections c
      join public.profiles pa on pa.id = c.requester_id
      join public.profiles pb on pb.id = c.receiver_id
     where not coalesce(pa.is_admin, false) and not coalesce(pb.is_admin, false)
    union all
    select 'seeker_to_seeker', r.created_at,
           case r.status when 'accepted' then 'accepted' when 'declined' then 'declined' else 'pending' end,
           r.requester_id, r.receiver_id
      from public.roommate_requests r
      join public.profiles pa on pa.id = r.requester_id
      join public.profiles pb on pb.id = r.receiver_id
     where not coalesce(pa.is_admin, false) and not coalesce(pb.is_admin, false)
    union all
    select 'join_group', g.created_at,
           case g.status when 'accepted' then 'accepted' when 'rejected' then 'declined' else 'pending' end,
           g.seeker_id, null::uuid
      from public.group_requests g
      join public.profiles pa on pa.id = g.seeker_id
     where not coalesce(pa.is_admin, false)
    union all
    select 'group_invite', i.created_at,
           case i.status when 'accepted' then 'accepted' when 'declined' then 'declined' else 'pending' end,
           i.invited_by, i.invitee_id
      from public.group_invites i
      join public.profiles pa on pa.id = i.invited_by
      join public.profiles pb on pb.id = i.invitee_id
     where not coalesce(pa.is_admin, false) and not coalesce(pb.is_admin, false)
  )
  select jsonb_build_object(
    'types', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.total desc)
        from (
          select t as type,
                 count(*) filter (where (created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date) as today,
                 count(*) filter (where created_at >= now() - interval '7 days') as d7,
                 count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days') as prev7,
                 count(*) filter (where created_at >= now() - interval '30 days') as d30,
                 count(*) as total,
                 count(*) filter (where created_at >= now() - interval '30 days' and s = 'accepted') as accepted30,
                 count(*) filter (where created_at >= now() - interval '30 days' and s = 'declined') as declined30,
                 count(*) filter (where created_at >= now() - interval '30 days' and s = 'pending') as pending30
            from ev group by t
        ) g
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d::date, 'n', coalesce(x.n, 0)) order by d)
        from generate_series((now() at time zone 'Africa/Lagos')::date - 13, (now() at time zone 'Africa/Lagos')::date, interval '1 day') d
        left join (select (created_at at time zone 'Africa/Lagos')::date as day, count(*) as n from ev group by 1) x on x.day = d::date
    ), '[]'::jsonb),
    'ended', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.type)
        from (
          select l.type,
                 count(*) filter (where l.kind = 'cancelled') as cancelled,
                 count(*) filter (where l.kind = 'expired') as expired,
                 count(*) filter (where l.kind = 'other') as other
            from public.request_end_log l
           where l.ended_at >= now() - interval '30 days'
           group by l.type
        ) g
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
               'type', e.t, 'at', e.created_at, 'status', e.s,
               'a', e.a, 'a_name', nullif(btrim(pa.full_name), ''),
               'b', e.b, 'b_name', nullif(btrim(pb.full_name), '')) order by e.created_at desc)
        from (select * from ev order by created_at desc limit 40) e
        left join public.profiles pa on pa.id = e.a
        left join public.profiles pb on pb.id = e.b
    ), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_connection_activity() from public, anon;
grant execute on function public.admin_connection_activity() to authenticated;
