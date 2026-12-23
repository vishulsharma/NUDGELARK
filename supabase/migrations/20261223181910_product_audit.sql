-- Record product mutations in the same transaction as the data change.
-- Audit rows contain IDs and status labels, never profile text or brief content.
create table public.agency_audit_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  actor_id uuid not null,
  action text not null check (action in
    ('workspace.created', 'profile.updated', 'opportunity.created', 'opportunity.reviewed')),
  resource_id uuid not null,
  previous_status text,
  next_status text,
  occurred_at timestamptz not null default now()
);
create index agency_audit_events_workspace_recent
  on public.agency_audit_events(workspace_id, occurred_at desc, id desc);

alter table public.agency_audit_events enable row level security;
revoke all on public.agency_audit_events from public, anon, authenticated;
grant select on public.agency_audit_events to authenticated;
create policy agency_audit_owner on public.agency_audit_events
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_audit_events.workspace_id
        and m.user_id = (select auth.uid()) and m.active and m.role = 'owner')
  );

create function nudge_private.record_agency_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  event_action text;
  event_workspace uuid;
  event_resource uuid;
  old_status text;
  new_status text;
begin
  if actor is null then raise exception 'Audit actor missing'; end if;
  if tg_table_name = 'agency_workspaces' and tg_op = 'INSERT' then
    event_action := 'workspace.created';
    event_workspace := new.id;
    event_resource := new.id;
  elsif tg_table_name = 'agency_profiles' and tg_op = 'UPDATE' then
    event_action := 'profile.updated';
    event_workspace := new.workspace_id;
    event_resource := new.workspace_id;
  elsif tg_table_name = 'agency_opportunities' and tg_op = 'INSERT' then
    event_action := 'opportunity.created';
    event_workspace := new.workspace_id;
    event_resource := new.id;
    new_status := new.status;
  elsif tg_table_name = 'agency_opportunities' and tg_op = 'UPDATE' then
    event_action := 'opportunity.reviewed';
    event_workspace := new.workspace_id;
    event_resource := new.id;
    old_status := old.status;
    new_status := new.status;
  else
    raise exception 'Unsupported audit event';
  end if;
  insert into public.agency_audit_events
    (workspace_id, actor_id, action, resource_id, previous_status, next_status)
  values (event_workspace, actor, event_action, event_resource, old_status, new_status);
  return new;
end;
$$;
revoke all on function nudge_private.record_agency_event() from public, anon, authenticated;

create trigger agency_workspace_audit after insert on public.agency_workspaces
  for each row execute function nudge_private.record_agency_event();
create trigger agency_profile_audit after update of services, target_customers, minimum_budget_inr
  on public.agency_profiles for each row
  when (old.services is distinct from new.services
    or old.target_customers is distinct from new.target_customers
    or old.minimum_budget_inr is distinct from new.minimum_budget_inr)
  execute function nudge_private.record_agency_event();
create trigger agency_opportunity_insert_audit after insert on public.agency_opportunities
  for each row execute function nudge_private.record_agency_event();
create trigger agency_opportunity_review_audit after update of status on public.agency_opportunities
  for each row when (old.status is distinct from new.status)
  execute function nudge_private.record_agency_event();
