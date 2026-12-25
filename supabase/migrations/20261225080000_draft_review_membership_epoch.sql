-- Content review authority is tied to the approver's membership lifecycle.
-- Preserve historical decisions, but approvals made before this migration are
-- deliberately not current: create a fresh immutable draft and review it.
alter table public.agency_memberships
  add column authorization_epoch uuid not null default gen_random_uuid();

create function nudge_private.refresh_membership_authorization_epoch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.authorization_epoch := gen_random_uuid();
  elsif new.active is distinct from old.active or new.role is distinct from old.role
    or new.workspace_id is distinct from old.workspace_id or new.user_id is distinct from old.user_id then
    new.authorization_epoch := gen_random_uuid();
  else
    new.authorization_epoch := old.authorization_epoch;
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.refresh_membership_authorization_epoch() from public,anon,authenticated;
create trigger agency_membership_authorization_epoch
  before insert or update on public.agency_memberships
  for each row execute function nudge_private.refresh_membership_authorization_epoch();

alter table public.agency_draft_reviews add column reviewer_epoch uuid;

create function nudge_private.capture_draft_review_membership_epoch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.reviewed_by is distinct from auth.uid() then
    raise exception 'Draft reviewer unavailable';
  end if;
  select m.authorization_epoch into new.reviewer_epoch
    from public.agency_memberships m
    where m.workspace_id = new.workspace_id and m.user_id = new.reviewed_by
      and m.active and m.role = 'owner' for share;
  if not found then raise exception 'Draft reviewer unavailable'; end if;
  return new;
end;
$$;
revoke all on function nudge_private.capture_draft_review_membership_epoch() from public,anon,authenticated;
create trigger agency_draft_review_membership_epoch
  before insert on public.agency_draft_reviews
  for each row execute function nudge_private.capture_draft_review_membership_epoch();

create or replace function nudge_private.draft_content_review_current(target_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agency_draft_versions v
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
