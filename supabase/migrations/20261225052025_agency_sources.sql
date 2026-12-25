-- Explicit agency-provided source registry. This schema does not fetch URLs,
-- access inboxes, or verify the owner's permission claim.
create table public.agency_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  kind text not null check (kind in ('agency_inbound', 'agency_export')),
  label text not null check (char_length(btrim(label)) between 2 and 120),
  permission_basis text not null check (
    (kind = 'agency_inbound' and permission_basis = 'direct_request') or
    (kind = 'agency_export' and permission_basis = 'authorized_other')
  ),
  permission_scope text not null default 'internal_evaluation'
    check (permission_scope = 'internal_evaluation'),
  permission_evidence text not null
    check (char_length(btrim(permission_evidence)) between 10 and 1000),
  permission_expires_at timestamptz not null,
  enabled boolean not null default false,
  asserted_by uuid default auth.uid() references auth.users(id) on delete set null,
  asserted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create index agency_sources_workspace on public.agency_sources(workspace_id, created_at desc);
alter table public.agency_sources enable row level security;
revoke all on public.agency_sources from public, anon, authenticated;
grant select on public.agency_sources to authenticated;
grant insert (workspace_id, kind, label, permission_basis,
  permission_evidence, permission_expires_at) on public.agency_sources to authenticated;
grant update (enabled, permission_evidence, permission_expires_at)
  on public.agency_sources to authenticated;

create policy agency_source_member on public.agency_sources
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_sources.workspace_id
        and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_source_owner_insert on public.agency_sources
  for insert to authenticated with check (
    asserted_by = (select auth.uid()) and not enabled and
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_sources.workspace_id
        and m.user_id = (select auth.uid()) and m.active and m.role = 'owner')
  );
create policy agency_source_owner_update on public.agency_sources
  for update to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_sources.workspace_id
        and m.user_id = (select auth.uid()) and m.active and m.role = 'owner')
  ) with check (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_sources.workspace_id
        and m.user_id = (select auth.uid()) and m.active and m.role = 'owner')
  );

-- Keep attestation metadata server-owned; a source cannot be enabled after expiry.
create function nudge_private.check_agency_source()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Source actor missing'; end if;
  if new.enabled and new.permission_expires_at <= now() then
    raise exception 'Source permission expired';
  end if;
  if tg_op = 'UPDATE' and
     (old.permission_evidence is distinct from new.permission_evidence or
      old.permission_expires_at is distinct from new.permission_expires_at) then
    new.asserted_by := auth.uid();
    new.asserted_at := now();
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_agency_source() from public, anon, authenticated;
create trigger agency_source_check before insert or update on public.agency_sources
  for each row execute function nudge_private.check_agency_source();

-- Manual opportunities keep these fields NULL; an explicit import supplies both.
alter table public.agency_opportunities
  add column source_id uuid,
  add column external_item_id text,
  add column imported_at timestamptz,
  add constraint agency_opportunity_import_pair check (
    case when source_id is null then external_item_id is null and imported_at is null
      else external_item_id is not null and
        char_length(btrim(external_item_id)) between 1 and 500 and
        imported_at is not null end
  ),
  add constraint agency_opportunity_source_fk
    foreign key (workspace_id, source_id)
    references public.agency_sources(workspace_id, id);
create unique index agency_opportunity_source_item
  on public.agency_opportunities(workspace_id, source_id, external_item_id)
  where source_id is not null;
grant insert (source_id, external_item_id) on public.agency_opportunities to authenticated;

create function nudge_private.check_imported_opportunity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare source_row public.agency_sources%rowtype;
begin
  if new.source_id is null then return new; end if;
  select * into source_row from public.agency_sources
    where id = new.source_id and workspace_id = new.workspace_id;
  if not found or not source_row.enabled or
     source_row.permission_expires_at <= now() then
    raise exception 'Source unavailable or expired';
  end if;
  if new.permission_basis <> source_row.permission_basis then
    raise exception 'Source permission basis mismatch';
  end if;
  new.imported_at := now();
  return new;
end;
$$;
revoke all on function nudge_private.check_imported_opportunity() from public, anon, authenticated;
create trigger agency_opportunity_import_check before insert on public.agency_opportunities
  for each row execute function nudge_private.check_imported_opportunity();

-- The owner-only audit table records source changes without permission evidence.
alter table public.agency_audit_events drop constraint agency_audit_events_action_check;
alter table public.agency_audit_events add constraint agency_audit_events_action_check
  check (action in ('workspace.created', 'profile.updated', 'opportunity.created',
    'opportunity.reviewed', 'opportunity.rated', 'source.registered', 'source.updated'));
create function nudge_private.record_source_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Audit actor missing'; end if;
  insert into public.agency_audit_events(workspace_id, actor_id, action, resource_id)
  values (new.workspace_id, actor,
    case when tg_op = 'INSERT' then 'source.registered' else 'source.updated' end,
    new.id);
  return new;
end;
$$;
revoke all on function nudge_private.record_source_event() from public, anon, authenticated;
create trigger agency_source_audit after insert or update on public.agency_sources
  for each row execute function nudge_private.record_source_event();
