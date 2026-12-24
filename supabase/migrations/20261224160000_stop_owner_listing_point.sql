-- Stop the owner's first-listing free point (24 Dec 2026). Safe to run more than once.
--
--  * Posting a listing no longer gives any point (trigger removed, function does nothing).
--  * owner_gift_until is set in the past, so every reminder that used to say "post your listing and get
--    1 free Connect Point" stops saying it by itself.
--  * The sign-up point still ends 25 Dec 2026, 00:00 Lagos time (unchanged).
--  * Nobody loses points they already hold.

begin;

drop trigger if exists gift_first_listing_trg on public.listings;

create or replace function public.gift_first_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return new;
end;
$$;
revoke all on function public.gift_first_listing() from public, anon, authenticated;

create or replace function public.promo_cutoffs()
returns table (welcome_until timestamptz, owner_gift_until timestamptz)
language sql
immutable
set search_path = ''
as $$
  select timestamptz '2026-12-25 00:00:00+01', timestamptz '2026-12-24 00:00:00+01';
$$;
revoke all on function public.promo_cutoffs() from public, anon, authenticated;

commit;
