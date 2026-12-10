-- Branch 5 review (10 Dec 2026): when points are added automatically after a payment, the person now also gets
-- an in-app notice (and email), not only the "Payment received" page. Before, someone who closed the page before
-- the bank confirmed saw nothing when the points arrived later. Same safe, once-only crediting as before.
create or replace function public.credit_payment(p_ref text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_pay public.payments%rowtype;
begin
  select * into v_pay from public.payments where tx_ref = p_ref for update;
  if not found then
    return 'unknown';
  end if;
  if v_pay.status = 'paid' then
    return 'already';
  end if;

  update public.payments set status = 'paid', paid_at = now() where id = v_pay.id;
  update public.profiles set connect_points = connect_points + v_pay.points where id = v_pay.user_id;
  perform public.group_notify(
    v_pay.user_id, 'points_credited',
    'Thank you for your payment. We added ' || v_pay.points || ' Connect Points to your account.',
    '/dashboard'
  );
  return 'credited';
end;
$function$;

revoke all on function public.credit_payment(text) from public, anon, authenticated;
grant execute on function public.credit_payment(text) to service_role;
