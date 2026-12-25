-- A context token belongs to one workspace. A previous value cannot recur
-- when an editor reverts a profile or re-imports earlier ICP evidence.
alter table public.agency_workspaces
  add column draft_context_id uuid not null default gen_random_uuid();
-- Existing versions have no provable context and remain historical.
alter table public.agency_draft_versions add column draft_context_id uuid;

create function nudge_private.rotate_draft_context(target_workspace uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pending_step uuid;
begin
  -- Serialize with the mail scheduler and submitter. Use the same lock key
  -- as lock_mail_workspace even during migration and parent-row cascades.
  perform pg_advisory_xact_lock(hashtextextended(target_workspace::text, 4));
  update public.agency_workspaces set draft_context_id = gen_random_uuid()
    where id = target_workspace;
  if not found then return; end if;

  update public.agency_mail_sequence_steps
    set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'stale'
    where workspace_id = target_workspace and state = 'scheduled';
  -- Queued jobs stop immediately. A leased or uncertain job still requires
  -- reconciliation. Never erase a receipt or resubmit an ambiguous attempt.
  for pending_step in
    select step_id from public.agency_mail_delivery_jobs
    where workspace_id = target_workspace and state in ('queued','retry_wait','leased','uncertain')
  loop
    perform nudge_private.request_mock_delivery_cancel(pending_step, 'stale');
  end loop;
end;
$$;
revoke all on function nudge_private.rotate_draft_context(uuid) from public, anon, authenticated;

create function nudge_private.on_draft_context_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  metadata text[] := array['updated_at','updated_by','source_imported_at'];
begin
  -- Saving the same facts and account-deletion metadata changes are harmless.
  if tg_op = 'UPDATE' and (to_jsonb(old) - metadata) = (to_jsonb(new) - metadata)
    then return null; end if;
  perform nudge_private.rotate_draft_context(
    case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end);
  return null;
end;
$$;
revoke all on function nudge_private.on_draft_context_change() from public, anon, authenticated;
create trigger refresh_profile_draft_context after insert or update or delete on public.agency_profiles
  for each row execute function nudge_private.on_draft_context_change();
create trigger refresh_icp_draft_context after insert or update or delete on public.agency_icps
  for each row execute function nudge_private.on_draft_context_change();

-- Draft creation and owner decisions take a shared lock against context
-- rotation. An approval must be bound to the same facts as its proposal.
create function nudge_private.bind_draft_context()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  current_context uuid;
begin
  select w.draft_context_id into strict current_context
    from public.agency_workspaces w where w.id = new.workspace_id for share;
  if tg_table_name = 'agency_draft_versions' then
    new.draft_context_id := current_context;
  elsif not exists (
    select 1 from public.agency_draft_versions v
      where v.workspace_id = new.workspace_id and v.id = new.draft_version_id
        and v.draft_context_id = current_context
  ) then
    raise exception 'Business context changed. Generate a new proposal before review.';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.bind_draft_context() from public, anon, authenticated;
create trigger bind_proposal_context before insert on public.agency_draft_versions
  for each row execute function nudge_private.bind_draft_context();
create trigger check_proposal_context before insert on public.agency_draft_reviews
  for each row execute function nudge_private.bind_draft_context();

-- Retain the reviewer epoch, lead qualification, tenant, source permission
-- and version checks from 20261225080000, adding the context relationship.
create or replace function nudge_private.draft_content_review_current(target_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agency_draft_versions v
    join public.agency_workspaces w on w.id = v.workspace_id and w.draft_context_id = v.draft_context_id
    join public.agency_draft_reviews r on r.workspace_id = v.workspace_id and r.draft_version_id = v.id
    join public.agency_leads l on l.workspace_id = v.workspace_id and l.id = v.lead_id
    join public.agency_lead_reviews q on q.workspace_id = v.workspace_id and q.lead_id = v.lead_id
    where v.id = target_version and r.decision = 'approved' and r.expires_at > now()
      and v.permission_expires_at > now() and l.permission_expires_at > now()
      and q.status = 'qualified' and q.reviewed_at <= r.reviewed_at
      and exists(select 1 from public.agency_memberships m
        where m.workspace_id = v.workspace_id and m.user_id = auth.uid() and m.active)
      and exists(select 1 from public.agency_memberships m
        where m.workspace_id = v.workspace_id and m.user_id = r.reviewed_by and m.active and m.role = 'owner'
          and m.authorization_epoch = r.reviewer_epoch)
      and not exists(select 1 from public.agency_draft_versions newer
        where newer.workspace_id = v.workspace_id and newer.lead_id = v.lead_id
          and newer.channel = v.channel and newer.version > v.version)
  );
$$;

create or replace view public.agency_current_drafts with (security_invoker = true) as
  select distinct on (v.workspace_id,v.lead_id,v.channel)
    v.id,v.workspace_id,v.lead_id,v.channel,v.version,v.style,v.recipient_email,v.recipient_label,
    v.verification_status,v.subject,v.body,v.evidence,v.permission_expires_at,v.mock,v.created_by,v.created_at,
    r.decision as review_decision, r.review_scope, r.reviewed_by,
    r.reviewed_at, r.expires_at as review_expires_at,
    nudge_private.draft_content_review_current(v.id) as review_is_current,
    coalesce(v.draft_context_id = w.draft_context_id, false) as context_is_current
  from public.agency_draft_versions v
  join public.agency_workspaces w on w.id = v.workspace_id
  left join public.agency_draft_reviews r
    on r.workspace_id = v.workspace_id and r.draft_version_id = v.id
  order by v.workspace_id,v.lead_id,v.channel,v.version desc;

-- Cancel pending work associated with unbound pre-migration versions.
select nudge_private.rotate_draft_context(workspace_id)
  from (select distinct workspace_id from public.agency_draft_versions where draft_context_id is null) legacy;
