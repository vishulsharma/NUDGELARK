-- Immutable, cited observations supplied by an agency or synthetic fixtures.
-- This table does not fetch a URL or attest a permission claim.
create table public.agency_signals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  signal_kind text not null check (signal_kind in ('hiring','news','website')),
  headline text not null check (char_length(btrim(headline)) between 5 and 300),
  evidence_reference text not null check (char_length(btrim(evidence_reference)) between 3 and 1000),
  source_kind text not null check (source_kind in ('agency_observation','fixture_mock')),
  source_record_id text not null check (char_length(btrim(source_record_id)) between 3 and 120),
  permission_reference text not null check (char_length(btrim(permission_reference)) between 3 and 500),
  permission_expires_at timestamptz not null,
  observed_at timestamptz not null,
  expires_at timestamptz not null,
  mock boolean generated always as (source_kind = 'fixture_mock') stored,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id,lead_id) references public.agency_leads(workspace_id,id) on delete cascade,
  unique (workspace_id,source_kind,source_record_id),
  check (observed_at < expires_at)
);
create index agency_signals_lead_recent
  on public.agency_signals(workspace_id,lead_id,observed_at desc);
alter table public.agency_signals enable row level security;
revoke all on public.agency_signals from public, anon, authenticated;
grant select on public.agency_signals to authenticated;
grant insert (workspace_id,lead_id,signal_kind,headline,evidence_reference,
  source_kind,source_record_id,permission_reference,permission_expires_at,
  observed_at,expires_at) on public.agency_signals to authenticated;

create policy agency_signal_member on public.agency_signals
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_signals.workspace_id
      and m.user_id = (select auth.uid()) and m.active
  ));
create policy agency_signal_editor_insert on public.agency_signals
  for insert to authenticated with check (created_by = (select auth.uid()) and exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_signals.workspace_id
      and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','editor')
  ));

create function nudge_private.check_agency_signal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.permission_expires_at <= now() or
     new.observed_at > now() or new.expires_at <= now() then
    raise exception 'Signal evidence unavailable or stale';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_agency_signal()
  from public, anon, authenticated;
create trigger agency_signal_check_insert before insert on public.agency_signals
  for each row execute function nudge_private.check_agency_signal();
