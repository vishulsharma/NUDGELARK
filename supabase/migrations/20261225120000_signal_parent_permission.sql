-- A fresh signal cannot renew an expired lead's permission.
create or replace function nudge_private.check_agency_signal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.permission_expires_at <= now() or
     new.observed_at > now() or new.expires_at <= now() then
    raise exception 'Signal evidence unavailable or stale';
  end if;

  if not exists (
    select 1
    from public.agency_leads lead
    where lead.workspace_id = new.workspace_id
      and lead.id = new.lead_id
      and lead.permission_expires_at > now()
      and (not lead.mock or new.source_kind = 'fixture_mock')
  ) then
    raise exception 'Signal lead unavailable or out of scope';
  end if;

  return new;
end;
$$;
