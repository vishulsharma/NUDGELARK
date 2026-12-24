-- Reveal only whether the caller has any membership, including a revoked one.
-- The ordinary membership policy deliberately hides inactive rows.
create function public.account_has_workspace()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in required'; end if;
  return exists (
    select 1 from public.agency_memberships m where m.user_id = actor
  );
end;
$$;
revoke all on function public.account_has_workspace() from public, anon, authenticated;
grant execute on function public.account_has_workspace() to authenticated;
