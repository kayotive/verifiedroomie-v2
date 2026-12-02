-- Let people clear finished cards from the Requests page.
--
-- Accepted connections are shared by two people, so removing one only hides it
-- for the person who clicked. The row is deleted for good once BOTH sides have
-- removed it. A declined request is only ever shown to the sender, so when the
-- sender removes it, the row is deleted straight away.
-- No Connect Points are refunded or charged by removing a card.

alter table public.connections
  add column if not exists hidden_by_requester boolean not null default false,
  add column if not exists hidden_by_receiver boolean not null default false;

create or replace function public.remove_connection(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.connections%rowtype;
begin
  if me is null then
    raise exception 'Please log in first.';
  end if;

  select * into c from public.connections where id = p_id for update;
  if not found or (c.requester_id <> me and c.receiver_id <> me) then
    raise exception 'This card could not be found.';
  end if;

  if c.status = 'pending' then
    raise exception 'Waiting requests cannot be removed. Use Cancel request instead.';
  end if;

  -- Declined: only the sender ever sees it, so delete it outright.
  if c.status <> 'accepted' then
    if c.requester_id <> me then
      raise exception 'This card could not be found.';
    end if;
    delete from public.connections where id = c.id;
    return;
  end if;

  -- Accepted: hide it for me, and delete once both people have removed it.
  if c.requester_id = me then
    c.hidden_by_requester := true;
  else
    c.hidden_by_receiver := true;
  end if;

  if c.hidden_by_requester and c.hidden_by_receiver then
    delete from public.connections where id = c.id;
  else
    update public.connections
       set hidden_by_requester = c.hidden_by_requester,
           hidden_by_receiver = c.hidden_by_receiver
     where id = c.id;
  end if;
end;
$$;

revoke all on function public.remove_connection(uuid) from public, anon;
grant execute on function public.remove_connection(uuid) to authenticated;