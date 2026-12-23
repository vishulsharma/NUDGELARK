-- Human-entered opportunities for the authenticated product workspace.
-- Source content is untrusted and is never sent to a model or provider here.
create table public.agency_opportunities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  company text not null check (char_length(btrim(company)) between 2 and 120),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  service text not null check (char_length(btrim(service)) between 2 and 100),
  brief text not null check (char_length(btrim(brief)) between 20 and 4000),
  source_reference text not null check (char_length(btrim(source_reference)) between 3 and 1000),
  permission_basis text not null check (permission_basis in
    ('direct_request', 'permitted_public_source', 'authorized_other')),
  status text not null default 'new' check (status in
    ('new', 'reviewing', 'qualified', 'archived')),
  captured_at timestamptz not null default now()
);
create index agency_opportunities_workspace_recent
  on public.agency_opportunities(workspace_id, captured_at desc);
alter table public.agency_opportunities enable row level security;
revoke all on public.agency_opportunities from public, anon, authenticated;
grant select on public.agency_opportunities to authenticated;
grant insert (workspace_id, company, title, service, brief, source_reference, permission_basis)
  on public.agency_opportunities to authenticated;
grant update (status) on public.agency_opportunities to authenticated;

create policy agency_opportunity_member on public.agency_opportunities
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_opportunities.workspace_id
        and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_opportunity_add on public.agency_opportunities
  for insert to authenticated with check (
    created_by = (select auth.uid()) and
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_opportunities.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner', 'editor'))
  );
create policy agency_opportunity_review on public.agency_opportunities
  for update to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_opportunities.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner', 'editor'))
  ) with check (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_opportunities.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner', 'editor'))
  );
