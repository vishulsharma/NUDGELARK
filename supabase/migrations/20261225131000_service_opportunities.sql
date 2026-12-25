-- A review replaces the entire set of service observations atomically.
-- Missing evidence never inherits an earlier open state.
create table public.agency_service_reviews (
  workspace_id uuid not null,
  opportunity_id uuid not null,
  revision integer not null check (revision > 0),
  evidence text not null check (char_length(btrim(evidence)) between 3 and 500),
  checked_at timestamptz not null,
  expires_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null,
  services jsonb not null check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) between 1 and 20),
  primary key (workspace_id, opportunity_id, revision),
  foreign key (workspace_id, opportunity_id)
    references public.agency_opportunities(workspace_id, id) on delete cascade,
  check (checked_at <= recorded_at and expires_at > recorded_at
    and expires_at <= checked_at + interval '30 days')
);
alter table public.agency_service_reviews enable row level security;
revoke all on public.agency_service_reviews from public, anon, authenticated;
grant select on public.agency_service_reviews to authenticated;
create policy agency_service_member on public.agency_service_reviews
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m
      where m.workspace_id = agency_service_reviews.workspace_id
        and m.user_id = (select auth.uid()) and m.active
  ));

-- Derive the workspace, authorize and lock the same rows during review and CRM insertion.
create function nudge_private.lock_service_scope(target_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  tenant uuid;
  source uuid;
begin
  select o.workspace_id, o.source_id into tenant, source
  from public.agency_opportunities o
  join public.agency_memberships m on m.workspace_id = o.workspace_id
  where o.id = target_id and m.user_id = auth.uid() and m.active
    and m.role in ('owner','editor')
  for update of o for share of m;
  if not found then raise exception 'Opportunity unavailable'; end if;
  if source is not null then
    perform 1 from public.agency_sources s
      where s.workspace_id = tenant and s.id = source and s.enabled
        and s.permission_expires_at > clock_timestamp() for share;
    if not found then raise exception 'Source unavailable'; end if;
  end if;
  return tenant;
end;
$$;
revoke all on function nudge_private.lock_service_scope(uuid) from public, anon, authenticated;

create function nudge_private.record_service_review(
  target_id uuid, expected_revision integer, evidence text,
  checked_at timestamptz, expires_at timestamptz, items jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  tenant uuid := nudge_private.lock_service_scope(target_id);
  previous public.agency_service_reviews%rowtype;
  service jsonb;
  names text[] := '{}';
  normalized text;
begin
  select r.* into previous from public.agency_service_reviews r
    where r.workspace_id = tenant and r.opportunity_id = target_id
    order by r.revision desc limit 1;
  if expected_revision is distinct from coalesce(previous.revision, 0)
     or checked_at < previous.checked_at then
    raise exception 'Outdated service review';
  end if;
  if evidence is null or evidence !~ '[^[:space:]]' or evidence ~ '[[:cntrl:]]'
     or checked_at is null or expires_at is null or not isfinite(checked_at)
     or not isfinite(expires_at) or expires_at <= clock_timestamp()
     or jsonb_typeof(items) is distinct from 'array'
     or jsonb_array_length(items) not between 1 and 20 then
    raise exception 'Invalid service review';
  end if;
  for service in select value from jsonb_array_elements(items) loop
    normalized := lower(btrim(regexp_replace(service->>'name', '[[:space:]]+', ' ', 'g')));
    if jsonb_typeof(service) is distinct from 'object'
      or jsonb_typeof(service->'name') is distinct from 'string'
      or jsonb_typeof(service->'status') is distinct from 'string'
      or service - 'name' - 'status' <> '{}'::jsonb
      or char_length(service->>'name') > 100 or char_length(normalized) < 2
      or (service->>'name') ~ '[[:cntrl:]]'
      or normalized = any(names)
      or service->>'status' not in ('open','filled','expired','unknown') then
      raise exception 'Invalid or duplicate service';
    end if;
    names := array_append(names, normalized);
  end loop;
  insert into public.agency_service_reviews
    (workspace_id, opportunity_id, revision, evidence, checked_at, expires_at, recorded_by, services)
    values (tenant, target_id, expected_revision + 1, btrim(evidence), checked_at, expires_at, auth.uid(), items);
  return expected_revision + 1;
end;
$$;
create function public.record_service_review(
  target_id uuid, expected_revision integer, evidence text,
  checked_at timestamptz, expires_at timestamptz, items jsonb
) returns integer language sql security invoker set search_path = '' as $$
  select nudge_private.record_service_review(target_id, expected_revision, evidence, checked_at, expires_at, items);
$$;
revoke all on function public.record_service_review(uuid,integer,text,timestamptz,timestamptz,jsonb),
  nudge_private.record_service_review(uuid,integer,text,timestamptz,timestamptz,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_service_review(uuid,integer,text,timestamptz,timestamptz,jsonb),
  nudge_private.record_service_review(uuid,integer,text,timestamptz,timestamptz,jsonb)
  to authenticated;

-- A single RLS-scoped read for the page. Never fall back to an older revision on expiry.
create function public.opportunity_service_reviews(ids uuid[])
returns table(opportunity_id uuid, revision integer, permitted boolean,
  evidence text, checked_at timestamptz, expires_at timestamptz, services jsonb)
language sql stable security invoker set search_path = '' as $$
  select o.id, coalesce(r.revision, 0),
    o.source_id is null or coalesce(s.enabled and s.permission_expires_at > now(), false),
    r.evidence, r.checked_at, r.expires_at,
    case when r.expires_at <= now() then
      (select jsonb_agg(case when item->>'status' = 'open' then
        jsonb_set(item, '{status}', '"expired"') else item end order by ord)
        from jsonb_array_elements(r.services) with ordinality as entries(item,ord))
      else coalesce(r.services, '[]'::jsonb) end
  from public.agency_opportunities o
  left join public.agency_sources s on s.id = o.source_id and s.workspace_id = o.workspace_id
  left join lateral (
    select v.* from public.agency_service_reviews v
      where v.workspace_id = o.workspace_id and v.opportunity_id = o.id
      order by v.revision desc limit 1
  ) r on true
  where o.id = any(ids);
$$;
revoke all on function public.opportunity_service_reviews(uuid[]) from public, anon, authenticated;
grant execute on function public.opportunity_service_reviews(uuid[]) to authenticated;

-- Imported leads use a separate review contract. Preserve existing deals as history.
create function nudge_private.require_open_service()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  current_review public.agency_service_reviews%rowtype;
begin
  perform nudge_private.lock_service_scope(new.opportunity_id);
  select r.* into current_review from public.agency_service_reviews r
    where r.workspace_id = new.workspace_id and r.opportunity_id = new.opportunity_id
    order by r.revision desc limit 1;
  if not found or current_review.expires_at <= clock_timestamp()
     or not current_review.services @> '[{"status":"open"}]'::jsonb
     or not exists (select 1 from public.agency_opportunities o
       where o.id = new.opportunity_id and o.workspace_id = new.workspace_id and o.status = 'qualified') then
    raise exception 'A qualified opportunity with an open service is required';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.require_open_service() from public, anon, authenticated;
create trigger agency_deal_service_gate before insert on public.agency_deals
  for each row when (new.opportunity_id is not null)
  execute function nudge_private.require_open_service();
