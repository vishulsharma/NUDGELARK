-- Offline discovery only. The fixtures are owned by the database function.
-- Clients cannot supply source evidence, permission dates or tenant IDs.
create table public.agency_discovery_briefs (
  workspace_id uuid primary key references public.agency_workspaces(id) on delete cascade,
  revision integer not null default 1,
  service text not null check (service in ('Website redesign', 'Search optimization')),
  freshness_days integer not null check (freshness_days between 1 and 14),
  enabled boolean not null default true,
  fixture_epoch timestamptz not null default now(),
  next_scan_at timestamptz not null default now(),
  last_scan_at timestamptz
);

create table public.agency_discovery_shortlist (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_discovery_briefs on delete cascade,
  brief_revision integer not null,
  fixture_key text not null,
  company text not null,
  domain text not null,
  service text not null,
  signal_kind text not null check (signal_kind in ('hiring', 'news', 'website')),
  headline text not null,
  evidence_reference text not null,
  observed_at timestamptz not null,
  expires_at timestamptz not null,
  handed_off_lead_id uuid,
  unique (workspace_id, brief_revision, fixture_key),
  foreign key (workspace_id, handed_off_lead_id)
    references public.agency_leads(workspace_id, id) on delete set null (handed_off_lead_id)
);
alter table public.agency_discovery_briefs enable row level security;
alter table public.agency_discovery_shortlist enable row level security;
revoke all on public.agency_discovery_briefs, public.agency_discovery_shortlist from public, anon, authenticated;
grant select on public.agency_discovery_briefs, public.agency_discovery_shortlist to authenticated;
create policy discovery_brief_member on public.agency_discovery_briefs for select to authenticated using (
  exists (select 1 from public.agency_memberships m where m.workspace_id = agency_discovery_briefs.workspace_id
    and m.user_id = (select auth.uid()) and m.active)
);
create policy discovery_shortlist_member on public.agency_discovery_shortlist for select to authenticated using (
  exists (select 1 from public.agency_memberships m where m.workspace_id = agency_discovery_shortlist.workspace_id
    and m.user_id = (select auth.uid()) and m.active)
);

create function nudge_private.discovery_editor_workspace()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target_workspace uuid;
  actor_role text;
begin
  select m.workspace_id, m.role into strict target_workspace, actor_role
    from public.agency_memberships m
    where m.user_id = auth.uid() and m.active for share;
  if actor_role not in ('owner', 'editor') then
    raise exception 'Discovery editor access required' using errcode = '42501';
  end if;
  return target_workspace;
exception
  when no_data_found or too_many_rows then
    raise exception 'Discovery editor access required' using errcode = '42501';
end;
$$;
revoke all on function nudge_private.discovery_editor_workspace() from public, anon, authenticated;

create function public.save_offline_discovery_brief(target_service text, target_freshness integer)
returns void language plpgsql security definer set search_path = '' as $$
declare target_workspace uuid := nudge_private.discovery_editor_workspace();
begin
  insert into public.agency_discovery_briefs(workspace_id, service, freshness_days)
  values (target_workspace, target_service, target_freshness)
  on conflict (workspace_id) do update
    set service = excluded.service, freshness_days = excluded.freshness_days,
        revision = agency_discovery_briefs.revision + 1,
        next_scan_at = now(), last_scan_at = null
    where (agency_discovery_briefs.service, agency_discovery_briefs.freshness_days)
      is distinct from (excluded.service, excluded.freshness_days);
end;
$$;

create function public.set_offline_discovery_enabled(target_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target_workspace uuid := nudge_private.discovery_editor_workspace();
begin
  update public.agency_discovery_briefs set enabled = target_enabled where workspace_id = target_workspace;
end;
$$;

create function public.run_due_offline_discovery()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  target_workspace uuid := nudge_private.discovery_editor_workspace();
  brief public.agency_discovery_briefs%rowtype;
  scanned_at timestamptz := now();
begin
  select * into brief from public.agency_discovery_briefs where workspace_id = target_workspace for update;
  if not found or not brief.enabled or brief.next_scan_at > scanned_at then
    return false;
  end if;

  -- Fixed fixture dates keep a repeated scan from making stale evidence fresh.
  insert into public.agency_discovery_shortlist
    (workspace_id, brief_revision, fixture_key, company, domain, service,
     signal_kind, headline, evidence_reference, observed_at, expires_at)
  select target_workspace, brief.revision, f.key, f.company, f.domain, f.service,
    f.kind, f.headline, 'Offline fixture ' || f.key,
    brief.fixture_epoch - make_interval(days => f.age),
    brief.fixture_epoch - make_interval(days => f.age) + make_interval(days => brief.freshness_days)
  from (values
    ('discovery-v1-orchid-hiring', 'Orchid Studio', 'orchid-studio.example.test', 'Website redesign',
     'hiring', 'Synthetic job listing for a web design lead', 0),
    ('discovery-v1-willow-website', 'Willow Systems', 'willow-systems.example.test', 'Website redesign',
     'website', 'Synthetic announcement of a site migration', 2),
    ('discovery-v1-larch-news', 'Larch Software', 'larch-software.example.test', 'Search optimization',
     'news', 'Synthetic announcement of a new content program', 0),
    ('discovery-v1-reed-stale', 'Reed Labs', 'reed-labs.example.test', 'Website redesign',
     'hiring', 'Expired synthetic hiring observation', 20)
  ) as f(key, company, domain, service, kind, headline, age)
  where f.service = brief.service
    and brief.fixture_epoch - make_interval(days => f.age) + make_interval(days => brief.freshness_days) > scanned_at
  on conflict (workspace_id, brief_revision, fixture_key) do nothing;

  update public.agency_discovery_briefs set last_scan_at = scanned_at, next_scan_at = scanned_at + interval '24 hours'
    where workspace_id = target_workspace;
  return true;
end;
$$;

create function public.accept_offline_discovery(candidate_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_workspace uuid := nudge_private.discovery_editor_workspace();
  brief public.agency_discovery_briefs%rowtype;
  candidate public.agency_discovery_shortlist%rowtype;
  saved_lead_id uuid;
begin
  select * into brief from public.agency_discovery_briefs where workspace_id = target_workspace for update;
  select * into candidate from public.agency_discovery_shortlist s
    where s.id = candidate_id and s.workspace_id = target_workspace for update;
  if not found or candidate.brief_revision <> brief.revision or candidate.expires_at <= now()
    or candidate.observed_at < now() - make_interval(days => brief.freshness_days) then
    raise exception 'Suggestion unavailable for handoff';
  end if;
  if candidate.handed_off_lead_id is not null then return candidate.handed_off_lead_id; end if;

  insert into public.agency_leads(workspace_id, company, domain, service, brief, source_kind,
    source_reference, license_ref, permission_expires_at, provider_record_id, created_by)
  values (target_workspace, candidate.company, candidate.domain, candidate.service, candidate.headline,
    'licensed_provider_mock', candidate.evidence_reference, 'synthetic-license-for-tests',
    candidate.expires_at, candidate.fixture_key, actor)
  on conflict do nothing
  returning id into saved_lead_id;
  if saved_lead_id is null then
    select l.id into saved_lead_id from public.agency_leads l
      where l.workspace_id = target_workspace and l.source_kind = 'licensed_provider_mock'
        and l.provider_record_id = candidate.fixture_key and l.permission_expires_at > now()
        and l.domain = candidate.domain and l.company = candidate.company and l.service = candidate.service
        and l.source_reference = candidate.evidence_reference and l.contact_email is null;
    if not found then raise exception 'Fixture conflicts with an existing lead'; end if;
  end if;

  insert into public.agency_signals(workspace_id, lead_id, signal_kind, headline, evidence_reference,
    source_kind, source_record_id, permission_reference, permission_expires_at, observed_at, expires_at, created_by)
  values (target_workspace, saved_lead_id, candidate.signal_kind, candidate.headline, candidate.evidence_reference,
    'fixture_mock', candidate.fixture_key, 'Offline fixture permission', candidate.expires_at,
    candidate.observed_at, candidate.expires_at, actor)
  on conflict (workspace_id, source_kind, source_record_id) do nothing;

  if not exists (select 1 from public.agency_signals s where s.workspace_id = target_workspace
    and s.lead_id = saved_lead_id and s.source_kind = 'fixture_mock'
    and s.source_record_id = candidate.fixture_key and s.expires_at > now() and s.permission_expires_at > now()
    and s.signal_kind = candidate.signal_kind and s.headline = candidate.headline
    and s.evidence_reference = candidate.evidence_reference and s.observed_at = candidate.observed_at) then
    raise exception 'Fixture evidence conflicts with an existing signal';
  end if;
  update public.agency_discovery_shortlist set handed_off_lead_id = saved_lead_id where id = candidate.id;
  return saved_lead_id;
end;
$$;

revoke all on function public.save_offline_discovery_brief(text,integer), public.set_offline_discovery_enabled(boolean),
  public.run_due_offline_discovery(), public.accept_offline_discovery(uuid) from public, anon, authenticated;
grant execute on function public.save_offline_discovery_brief(text,integer), public.set_offline_discovery_enabled(boolean),
  public.run_due_offline_discovery(), public.accept_offline_discovery(uuid) to authenticated;
