-- Run with Supabase migrations. Browser clients use the publishable key and RLS.
create table public.agency_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  created_at timestamptz not null default now()
);

create table public.agency_memberships (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  active boolean not null default true,
  primary key (workspace_id, user_id)
);
create index agency_memberships_user on public.agency_memberships(user_id) where active;

create table public.agency_profiles (
  workspace_id uuid primary key references public.agency_workspaces(id) on delete cascade,
  services text not null default '' check (char_length(services) <= 500),
  target_customers text not null default '' check (char_length(target_customers) <= 1000),
  minimum_budget_inr integer not null default 0 check (minimum_budget_inr between 0 and 1000000000),
  updated_at timestamptz not null default now()
);

alter table public.agency_workspaces enable row level security;
alter table public.agency_memberships enable row level security;
alter table public.agency_profiles enable row level security;

revoke all on public.agency_workspaces, public.agency_memberships, public.agency_profiles from public, anon, authenticated;
grant select on public.agency_workspaces, public.agency_memberships, public.agency_profiles to authenticated;
grant update (services, target_customers, minimum_budget_inr) on public.agency_profiles to authenticated;

create policy agency_membership_self on public.agency_memberships
  for select to authenticated using (active and user_id = (select auth.uid()));
create policy agency_workspace_member on public.agency_workspaces
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
            where m.workspace_id = id and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_profile_member on public.agency_profiles
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
            where m.workspace_id = agency_profiles.workspace_id
              and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_profile_editor on public.agency_profiles
  for update to authenticated using (
    exists (select 1 from public.agency_memberships m
            where m.workspace_id = agency_profiles.workspace_id
              and m.user_id = (select auth.uid()) and m.active
              and m.role in ('owner', 'editor'))
  ) with check (
    exists (select 1 from public.agency_memberships m
            where m.workspace_id = agency_profiles.workspace_id
              and m.user_id = (select auth.uid()) and m.active
              and m.role in ('owner', 'editor'))
  );

-- Creation is atomic. The caller cannot choose its user ID or grant another role.
-- Keep the elevated function outside the exposed Data API schema.
create schema nudge_private;
revoke all on schema nudge_private from public;
grant usage on schema nudge_private to authenticated;
create function nudge_private.create_agency_workspace(workspace_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  created uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  if workspace_name is null or char_length(btrim(workspace_name)) not between 2 and 100
     then raise exception 'Workspace name must be 2 to 100 characters'; end if;
  -- First product slice supports one workspace per account.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if exists (select 1 from public.agency_memberships where user_id = actor)
     then raise exception 'Account already has a workspace'; end if;
  insert into public.agency_workspaces(name) values (btrim(workspace_name)) returning id into created;
  insert into public.agency_memberships(workspace_id, user_id, role)
    values (created, actor, 'owner');
  insert into public.agency_profiles(workspace_id) values (created);
  return created;
end;
$$;
revoke all on function nudge_private.create_agency_workspace(text) from public;
grant execute on function nudge_private.create_agency_workspace(text) to authenticated;
create function public.create_agency_workspace(workspace_name text)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.create_agency_workspace(workspace_name);
$$;
revoke all on function public.create_agency_workspace(text) from public;
grant execute on function public.create_agency_workspace(text) to authenticated;
