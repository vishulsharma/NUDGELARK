-- One durable CRM deal can be handed off from each qualified opportunity.
-- Clients cannot insert deals directly or choose a workspace in the RPC.
alter table public.agency_opportunities
  add constraint agency_opportunities_workspace_id_unique unique (workspace_id, id);

create table public.agency_deals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  opportunity_id uuid not null,
  stage text not null default 'qualified'
    check (stage in ('qualified', 'proposal', 'negotiation', 'won', 'lost')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, opportunity_id),
  foreign key (workspace_id, opportunity_id)
    references public.agency_opportunities(workspace_id, id) on delete cascade
);
create index agency_deals_workspace_recent
  on public.agency_deals(workspace_id, created_at desc);
alter table public.agency_deals enable row level security;
revoke all on public.agency_deals from public, anon, authenticated;
grant select on public.agency_deals to authenticated;
grant update (stage) on public.agency_deals to authenticated;

create policy agency_deal_member on public.agency_deals
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_deals.workspace_id
        and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_deal_editor on public.agency_deals
  for update to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_deals.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner', 'editor'))
  ) with check (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_deals.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner', 'editor'))
  );

create function nudge_private.create_deal_from_opportunity(target_opportunity_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_workspace uuid;
  target_status text;
  deal_id uuid;
begin
  if actor is null or target_opportunity_id is null then
    raise exception 'Deal handoff unavailable';
  end if;
  select o.workspace_id, o.status into target_workspace, target_status
    from public.agency_opportunities o
    where o.id = target_opportunity_id and exists (
      select 1 from public.agency_memberships m
      where m.workspace_id = o.workspace_id and m.user_id = actor and m.active
        and m.role in ('owner', 'editor'));
  if not found then raise exception 'Deal handoff unavailable'; end if;

  select d.id into deal_id from public.agency_deals d
    where d.workspace_id = target_workspace and d.opportunity_id = target_opportunity_id;
  if found then return deal_id; end if;
  if target_status <> 'qualified' then raise exception 'Deal handoff unavailable'; end if;

  insert into public.agency_deals(workspace_id, opportunity_id, created_by)
    values (target_workspace, target_opportunity_id, actor)
    on conflict (workspace_id, opportunity_id) do nothing
    returning id into deal_id;
  if deal_id is null then
    select d.id into deal_id from public.agency_deals d
      where d.workspace_id = target_workspace and d.opportunity_id = target_opportunity_id;
  end if;
  return deal_id;
end;
$$;
revoke all on function nudge_private.create_deal_from_opportunity(uuid)
  from public, anon, authenticated;
grant execute on function nudge_private.create_deal_from_opportunity(uuid)
  to authenticated;
create function public.create_deal_from_opportunity(opportunity_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.create_deal_from_opportunity(opportunity_id);
$$;
revoke all on function public.create_deal_from_opportunity(uuid)
  from public, anon, authenticated;
grant execute on function public.create_deal_from_opportunity(uuid) to authenticated;

create function nudge_private.touch_agency_deal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Deal actor missing'; end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function nudge_private.touch_agency_deal()
  from public, anon, authenticated;
create trigger agency_deal_touch before update of stage on public.agency_deals
  for each row when (old.stage is distinct from new.stage)
  execute function nudge_private.touch_agency_deal();

alter table public.agency_audit_events drop constraint agency_audit_events_action_check;
alter table public.agency_audit_events add constraint agency_audit_events_action_check
  check (action in ('workspace.created', 'profile.updated', 'opportunity.created',
    'opportunity.reviewed', 'opportunity.rated', 'source.registered',
    'source.updated', 'deal.created', 'deal.stage_changed'));
create function nudge_private.record_deal_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Audit actor missing'; end if;
  insert into public.agency_audit_events
    (workspace_id, actor_id, action, resource_id, previous_status, next_status)
  values (new.workspace_id, actor,
    case when tg_op = 'INSERT' then 'deal.created' else 'deal.stage_changed' end,
    new.id, case when tg_op = 'UPDATE' then old.stage else null end, new.stage);
  return new;
end;
$$;
revoke all on function nudge_private.record_deal_event()
  from public, anon, authenticated;
create trigger agency_deal_create_audit after insert on public.agency_deals
  for each row execute function nudge_private.record_deal_event();
create trigger agency_deal_stage_audit after update of stage on public.agency_deals
  for each row when (old.stage is distinct from new.stage)
  execute function nudge_private.record_deal_event();
