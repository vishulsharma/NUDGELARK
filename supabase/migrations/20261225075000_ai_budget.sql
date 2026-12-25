-- The operator approves each UTC-month allowance out of band. No allowance
-- row means no AI budget; neither this migration nor its RPC calls a provider.
create table nudge_private.ai_monthly_allowances (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  month_start date not null check (extract(day from month_start) = 1),
  cap_microusd bigint not null check (cap_microusd between 0 and 9007199254740991),
  reserved_microusd bigint not null default 0
    check (reserved_microusd >= 0 and reserved_microusd <= cap_microusd),
  primary key (workspace_id,month_start)
);
create table nudge_private.ai_budget_reservations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  month_start date not null,
  reserved_microusd bigint not null check (reserved_microusd > 0),
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id,month_start)
    references nudge_private.ai_monthly_allowances(workspace_id,month_start) on delete cascade
);
alter table nudge_private.ai_monthly_allowances enable row level security;
alter table nudge_private.ai_budget_reservations enable row level security;
revoke all on nudge_private.ai_monthly_allowances,nudge_private.ai_budget_reservations
  from public,anon,authenticated;

-- Use the signed-in user's membership, not an actor or date supplied by
-- the browser. Lock active membership against revocation while reserving.
-- The conditional UPDATE serializes reservations for a workspace-month and
-- PostgreSQL rechecks its predicate after a conflicting row update. A
-- reservation and its audit row commit together; no automatic refund.
create function nudge_private.reserve_ai_budget(target_workspace uuid, maximum_cost_microusd bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  month_utc date := date_trunc('month',timezone('UTC',now()))::date;
begin
  if actor is null or target_workspace is null or maximum_cost_microusd is null
    or maximum_cost_microusd < 1 or maximum_cost_microusd > 9007199254740991
  then return false; end if;
  perform 1 from public.agency_memberships m
    where m.workspace_id = target_workspace and m.user_id = actor
      and m.active and m.role in ('owner','editor') for share;
  if not found then return false; end if;
  update nudge_private.ai_monthly_allowances
    set reserved_microusd = reserved_microusd + maximum_cost_microusd
    where workspace_id = target_workspace and month_start = month_utc
      and maximum_cost_microusd <= cap_microusd - reserved_microusd;
  if not found then return false; end if;
  insert into nudge_private.ai_budget_reservations
    (workspace_id,month_start,reserved_microusd,actor_id)
    values (target_workspace,month_utc,maximum_cost_microusd,actor);
  return true;
end;
$$;
revoke all on function nudge_private.reserve_ai_budget(uuid,bigint) from public,anon,authenticated;
grant execute on function nudge_private.reserve_ai_budget(uuid,bigint) to authenticated;
create function public.reserve_ai_budget(workspace_id uuid, maximum_cost_microusd bigint)
returns boolean language sql security invoker set search_path = '' as $$
  select nudge_private.reserve_ai_budget(workspace_id,maximum_cost_microusd);
$$;
revoke all on function public.reserve_ai_budget(uuid,bigint) from public,anon,authenticated;
grant execute on function public.reserve_ai_budget(uuid,bigint) to authenticated;
