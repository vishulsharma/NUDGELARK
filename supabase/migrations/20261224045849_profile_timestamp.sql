-- The authenticated role may edit profile content but not its metadata timestamp.
-- Keep updated_at server-owned and update it only when profile content changes.
create function nudge_private.touch_agency_profile()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function nudge_private.touch_agency_profile() from public, anon, authenticated;

create trigger agency_profile_touch before update of services, target_customers, minimum_budget_inr
  on public.agency_profiles for each row
  when (old.services is distinct from new.services
    or old.target_customers is distinct from new.target_customers
    or old.minimum_budget_inr is distinct from new.minimum_budget_inr)
  execute function nudge_private.touch_agency_profile();
