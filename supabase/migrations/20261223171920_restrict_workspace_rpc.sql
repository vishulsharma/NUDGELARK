-- Supabase grants EXECUTE to anon on public functions by default.
-- The owner creation RPC is only for signed-in users.
revoke execute on function public.create_agency_workspace(text) from anon;
