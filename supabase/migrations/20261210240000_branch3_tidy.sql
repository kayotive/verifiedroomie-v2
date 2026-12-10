-- Branch 3 review (10 Dec 2026): automatic (trigger) functions are not meant to be called by anyone. Safe to run again.
revoke execute on function public.block_role_switch_in_group() from public, anon, authenticated;
revoke execute on function public.group_members_after_delete() from public, anon, authenticated;
