-- One current, explicit relevance decision per opportunity. Unrated rows stay null.
-- Reasons are fixed codes so pilot reporting never stores free-text judgments here.
alter table public.agency_opportunities
  add column relevance text,
  add column rejection_reason text,
  add column rated_by uuid references auth.users(id) on delete set null,
  add column rated_at timestamptz;
alter table public.agency_opportunities
  add constraint agency_opportunities_relevance_check check (
    (relevance is null and rejection_reason is null and rated_by is null and rated_at is null)
    or (relevance = 'relevant' and rejection_reason is null and rated_at is not null)
    or (relevance = 'not_relevant' and rejection_reason is not null
      and rejection_reason in
      ('service_mismatch', 'budget_mismatch', 'customer_mismatch',
       'timing_mismatch', 'insufficient_information', 'other')
      and rated_at is not null)
  );
grant update (relevance, rejection_reason) on public.agency_opportunities to authenticated;
create index agency_opportunities_workspace_relevance
  on public.agency_opportunities(workspace_id, relevance)
  where relevance is not null;

-- The app cannot supply the actor or timestamp. A decision may be revised but
-- cannot be silently cleared; unrated is reserved for opportunities never rated.
create function nudge_private.touch_opportunity_rating()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Rating actor missing'; end if;
  if new.relevance is null then raise exception 'Rating cannot be cleared'; end if;
  new.rated_by := auth.uid();
  new.rated_at := now();
  return new;
end;
$$;
revoke all on function nudge_private.touch_opportunity_rating() from public, anon, authenticated;
create trigger agency_opportunity_rating_touch
  before update of relevance, rejection_reason on public.agency_opportunities
  for each row when (old.relevance is distinct from new.relevance
    or old.rejection_reason is distinct from new.rejection_reason)
  execute function nudge_private.touch_opportunity_rating();

-- Rating revisions share the owner-only audit stream, without brief content.
alter table public.agency_audit_events
  drop constraint agency_audit_events_action_check;
alter table public.agency_audit_events
  add constraint agency_audit_events_action_check check (action in
    ('workspace.created', 'profile.updated', 'opportunity.created',
     'opportunity.reviewed', 'opportunity.rated'));
alter table public.agency_audit_events
  add column previous_relevance text,
  add column next_relevance text,
  add column previous_rejection_reason text,
  add column next_rejection_reason text;

create function nudge_private.record_opportunity_rating()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Audit actor missing'; end if;
  insert into public.agency_audit_events
    (workspace_id, actor_id, action, resource_id,
     previous_relevance, next_relevance,
     previous_rejection_reason, next_rejection_reason)
  values
    (new.workspace_id, actor, 'opportunity.rated', new.id,
     old.relevance, new.relevance,
     old.rejection_reason, new.rejection_reason);
  return new;
end;
$$;
revoke all on function nudge_private.record_opportunity_rating() from public, anon, authenticated;
create trigger agency_opportunity_rating_audit
  after update of relevance, rejection_reason on public.agency_opportunities
  for each row when (old.relevance is distinct from new.relevance
    or old.rejection_reason is distinct from new.rejection_reason)
  execute function nudge_private.record_opportunity_rating();
