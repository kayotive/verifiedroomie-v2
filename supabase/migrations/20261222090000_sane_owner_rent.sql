-- A listing's yearly rent must make sense (22 Dec 2026). Safe to run more than once.
-- The rule is checked only when a listing is created or its rent is changed, so old test rows
-- with a very low rent do not block other updates (hide, remove, activity and so on).

begin;

create or replace function public.check_listing_rent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.contribution_amount is null
     or new.contribution_amount < 10000
     or new.contribution_amount > 50000000 then
    raise exception 'The yearly rent must be between 10,000 and 50,000,000 naira.';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_check_rent on public.listings;
create trigger listings_check_rent
  before insert or update of contribution_amount on public.listings
  for each row execute function public.check_listing_rent();

commit;
