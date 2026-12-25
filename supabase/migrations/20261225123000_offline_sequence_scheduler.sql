-- Member 4: integrates Member 3's immutable draft and membership epoch.
-- Only synthetic, verified mock contacts can be rehearsed. No network, live
-- dispatch authority, provider token, or "sent" state exists in this scheduler.

create table public.agency_mail_schedule_settings (
  workspace_id uuid primary key references public.agency_workspaces(id) on delete cascade,
  time_zone text not null,
  window_start time not null,
  window_end time not null,
  daily_cap integer not null check (daily_cap between 1 and 100),
  paused boolean not null default true,
  check (window_start < window_end and window_end <= time '24:00')
);
create table public.agency_mail_sequence_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  draft_version_id uuid not null,
  scope text not null default 'offline_mock_only' check (scope = 'offline_mock_only'),
  channel text not null default 'email' check (channel = 'email'),
  sender_email text not null check (sender_email = lower(btrim(sender_email)) and
    char_length(sender_email) <= 254 and sender_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.]example[.]test$'),
  recipient_email text not null check (recipient_email = lower(btrim(recipient_email)) and
    char_length(recipient_email) <= 254 and recipient_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.]example[.]test$'),
  subject text not null,
  body text not null,
  attachment_count integer not null default 0 check (attachment_count = 0),
  approved_by uuid references auth.users(id) on delete set null,
  approver_epoch uuid not null,
  approved_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > approved_at),
  unique (workspace_id,id),
  unique (workspace_id,draft_version_id),
  unique (workspace_id,id,lead_id),
  foreign key (workspace_id,lead_id) references public.agency_leads(workspace_id,id) on delete cascade,
  foreign key (workspace_id,draft_version_id) references public.agency_draft_versions(workspace_id,id) on delete cascade
);
create table public.agency_mail_sequence_steps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  approval_id uuid not null,
  step_number integer not null check (step_number between 1 and 5),
  scheduled_for timestamptz not null,
  queued_by uuid references auth.users(id) on delete set null,
  queue_actor_epoch uuid not null,
  queued_at timestamptz not null default now(),
  state text not null default 'scheduled' check (state in ('scheduled','simulated','cancelled')),
  simulated_at timestamptz,
  simulated_local_day date,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason in ('stale','reply','suppression','manual')),
  check ((state = 'scheduled' and simulated_at is null and simulated_local_day is null
          and cancelled_at is null and cancel_reason is null)
    or (state = 'simulated' and simulated_at is not null and simulated_local_day is not null
          and cancelled_at is null and cancel_reason is null)
    or (state = 'cancelled' and simulated_at is null and simulated_local_day is null
          and cancelled_at is not null and cancel_reason is not null)),
  unique (workspace_id,approval_id),
  foreign key (workspace_id,approval_id,lead_id)
    references public.agency_mail_sequence_approvals(workspace_id,id,lead_id) on delete cascade
);
-- Only one pending step per lead; a cancelled attempt can be replaced.
create unique index mail_sequence_one_pending on public.agency_mail_sequence_steps(workspace_id,lead_id)
  where state = 'scheduled';
create unique index mail_sequence_one_step on public.agency_mail_sequence_steps(workspace_id,lead_id,step_number)
  where state in ('scheduled','simulated');
create index mail_sequence_due on public.agency_mail_sequence_steps(workspace_id,scheduled_for,id)
  where state = 'scheduled';
create index mail_sequence_daily on public.agency_mail_sequence_steps(workspace_id,simulated_local_day)
  where state = 'simulated';

alter table public.agency_mail_schedule_settings enable row level security;
alter table public.agency_mail_sequence_approvals enable row level security;
alter table public.agency_mail_sequence_steps enable row level security;
revoke all on public.agency_mail_schedule_settings,public.agency_mail_sequence_approvals,
  public.agency_mail_sequence_steps from public,anon,authenticated;
grant select on public.agency_mail_schedule_settings,public.agency_mail_sequence_approvals,
  public.agency_mail_sequence_steps to authenticated;
create policy mail_schedule_member on public.agency_mail_schedule_settings for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy sequence_approval_member on public.agency_mail_sequence_approvals for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy sequence_step_member on public.agency_mail_sequence_steps for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));

create function nudge_private.sequence_owner_epoch(target_workspace uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare epoch uuid;
begin
  select m.authorization_epoch into epoch from public.agency_memberships m
    where m.workspace_id = target_workspace and m.user_id = auth.uid()
      and m.active and m.role = 'owner' for share;
  if not found then raise exception 'Sequence owner unavailable'; end if;
  return epoch;
end;
$$;
revoke all on function nudge_private.sequence_owner_epoch(uuid) from public,anon,authenticated;

-- Config changes and simulated releases use the same workspace lock.
-- The zone is immutable once any quota has been consumed, so changing zones
-- cannot reset a workspace's daily count.
create function nudge_private.configure_offline_mail_schedule(
  target_workspace uuid, zone text, starts time, ends time, cap integer, is_paused boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform nudge_private.lock_mail_workspace(target_workspace);
  perform nudge_private.sequence_owner_epoch(target_workspace);
  if zone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = zone)
    or starts is null or ends is null or starts >= ends or cap is null or cap not between 1 and 100
    or is_paused is null then raise exception 'Invalid schedule settings'; end if;
  if exists (select 1 from public.agency_mail_schedule_settings s where s.workspace_id = target_workspace
      and s.time_zone <> zone)
    and exists (select 1 from public.agency_mail_sequence_steps s where s.workspace_id = target_workspace
      and s.state = 'simulated') then raise exception 'Time zone locked after first simulation'; end if;
  insert into public.agency_mail_schedule_settings(workspace_id,time_zone,window_start,window_end,daily_cap,paused)
    values(target_workspace,zone,starts,ends,cap,is_paused)
    on conflict (workspace_id) do update set time_zone=excluded.time_zone,
      window_start=excluded.window_start,window_end=excluded.window_end,
      daily_cap=excluded.daily_cap,paused=excluded.paused;
end;
$$;

-- Recheck the exact current version and recipient under the same lead lock
-- that Member 3 uses when creating replacement versions and reviews.
-- This helper is private; its caller must already hold the workspace lock.
create function nudge_private.sequence_block_reason(target uuid, at_time timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.agency_mail_sequence_approvals%rowtype; l public.agency_leads%rowtype;
begin
  select * into a from public.agency_mail_sequence_approvals where id = target;
  if not found then return 'stale'; end if;
  if exists (select 1 from public.agency_mail_suppressions s where s.workspace_id = a.workspace_id
      and s.recipient_email = a.recipient_email) then return 'suppression'; end if;
  if exists (select 1 from public.agency_mail_replies r where r.workspace_id = a.workspace_id
      and r.lead_id = a.lead_id) then return 'reply'; end if;
  select * into l from public.agency_leads where workspace_id = a.workspace_id and id = a.lead_id for update;
  if not found or a.expires_at <= at_time or not l.mock or l.verification_status <> 'valid'
    or l.verification_checked_at is null or l.verification_checked_at + interval '7 days' <= at_time
    or l.permission_expires_at <= at_time or l.contact_email is distinct from a.recipient_email
    then return 'stale'; end if;
  perform 1 from public.agency_memberships m where m.workspace_id = a.workspace_id
    and m.user_id = a.approved_by and m.role = 'owner' and m.active
    and m.authorization_epoch = a.approver_epoch for share;
  if not found then return 'stale'; end if;
  perform 1 from public.agency_draft_reviews r
    join public.agency_memberships m on m.workspace_id=r.workspace_id and m.user_id=r.reviewed_by
    where r.workspace_id=a.workspace_id and r.draft_version_id=a.draft_version_id
      and m.active and m.role='owner' and m.authorization_epoch=r.reviewer_epoch for share of m;
  if not found then return 'stale'; end if;
  if not exists (select 1 from public.agency_current_drafts v where v.workspace_id = a.workspace_id
      and v.lead_id = a.lead_id and v.id = a.draft_version_id and v.channel = 'email'
      and v.mock and v.verification_status = 'valid' and v.review_scope = 'content_only'
      and v.review_is_current and v.review_expires_at > at_time
      and v.permission_expires_at > at_time and v.recipient_email = a.recipient_email
      and v.subject = a.subject and v.body = a.body) then return 'stale'; end if;
  return null;
end;
$$;
revoke all on function nudge_private.sequence_block_reason(uuid,timestamptz) from public,anon,authenticated;

-- Require the owner's explicit exact-message confirmation rather than
-- copying a content-only decision or accepting caller-supplied draft prose.
create function nudge_private.approve_offline_sequence_draft(
  target_draft uuid, sender text, recipient text, exact_subject text, exact_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v record; l public.agency_leads%rowtype; epoch uuid; approval uuid;
  old public.agency_mail_sequence_approvals%rowtype; expires timestamptz;
begin
  select d.workspace_id,d.lead_id into v from public.agency_current_drafts d
    where d.id = target_draft and nudge_private.mail_member(d.workspace_id,true);
  if not found then raise exception 'Current email draft unavailable'; end if;
  perform nudge_private.lock_mail_workspace(v.workspace_id);
  select * into l from public.agency_leads where workspace_id = v.workspace_id and id = v.lead_id for update;
  if not found then raise exception 'Current email draft unavailable'; end if;
  epoch := nudge_private.sequence_owner_epoch(l.workspace_id);
  select * into v from public.agency_current_drafts d where d.id = target_draft and d.workspace_id = l.workspace_id;
  if not found or v.channel <> 'email' or not v.mock or not l.mock
    or v.verification_status <> 'valid' or l.verification_status <> 'valid'
    or l.verification_checked_at is null or l.verification_checked_at + interval '7 days' <= now()
    or not v.review_is_current or v.review_scope is distinct from 'content_only'
    or v.recipient_email is distinct from recipient or l.contact_email is distinct from recipient
    or v.subject is distinct from exact_subject or v.body is distinct from exact_body
    or recipient is null or sender is null or sender = recipient
    or sender <> lower(btrim(sender)) or sender !~ '^[^[:space:]@]+@[^[:space:]@]+[.]example[.]test$'
    or recipient !~ '^[^[:space:]@]+@[^[:space:]@]+[.]example[.]test$'
    then raise exception 'Exact reviewed synthetic email required'; end if;
  if exists (select 1 from public.agency_mail_suppressions s where s.workspace_id = l.workspace_id
      and s.recipient_email = recipient) or exists (select 1 from public.agency_mail_replies r
      where r.workspace_id = l.workspace_id and r.lead_id = l.id) then raise exception 'Mail contact is paused'; end if;
  expires := least(now() + interval '7 days',v.review_expires_at,v.permission_expires_at,
    l.permission_expires_at,l.verification_checked_at + interval '7 days');
  if expires <= now() then raise exception 'Draft review expired'; end if;
  select * into old from public.agency_mail_sequence_approvals where workspace_id = l.workspace_id
    and draft_version_id = target_draft;
  if found then
    if old.sender_email is distinct from sender or old.approved_by is distinct from auth.uid()
      or old.approver_epoch is distinct from epoch or nudge_private.sequence_block_reason(old.id,now()) is not null
      then raise exception 'Create and review a new draft for a fresh sequence approval'; end if;
    return old.id;
  end if;
  insert into public.agency_mail_sequence_approvals(workspace_id,lead_id,draft_version_id,
    sender_email,recipient_email,subject,body,approved_by,approver_epoch,approved_at,expires_at)
    values(l.workspace_id,l.id,target_draft,sender,recipient,v.subject,v.body,auth.uid(),epoch,now(),expires)
    returning id into approval;
  return approval;
end;
$$;

-- An editor may queue an owner-approved version. Cancelled attempts do not
-- consume a sequence position; each successful simulation unlocks the next
-- position, which must have its own new current version and approval.
create function nudge_private.schedule_offline_sequence_step(target_approval uuid, not_before timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.agency_mail_sequence_approvals%rowtype;
  previous public.agency_mail_sequence_steps%rowtype; step_id uuid;
  position integer; last_simulation timestamptz; blocked text; queue_epoch uuid;
begin
  select * into a from public.agency_mail_sequence_approvals where id = target_approval
    and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Sequence approval unavailable'; end if;
  perform nudge_private.lock_mail_workspace(a.workspace_id);
  select * into previous from public.agency_mail_sequence_steps where workspace_id = a.workspace_id
    and approval_id = a.id;
  if found then
    if previous.scheduled_for is distinct from not_before then raise exception 'Schedule already exists for this version'; end if;
    return previous.id;
  end if;
  if not exists(select 1 from public.agency_mail_schedule_settings where workspace_id = a.workspace_id)
    then raise exception 'Configure sequence schedule first'; end if;
  if nudge_private.sequence_block_reason(a.id,now()) is not null then raise exception 'Sequence approval unavailable'; end if;
  if not_before is null or not_before < now() - interval '1 minute'
    or not_before >= a.expires_at then raise exception 'Schedule outside reviewed time range'; end if;
  select * into previous from public.agency_mail_sequence_steps where workspace_id = a.workspace_id
    and lead_id = a.lead_id and state = 'scheduled';
  if found then
    blocked := nudge_private.sequence_block_reason(previous.approval_id,now());
    if blocked is null then raise exception 'A sequence step is already scheduled'; end if;
    update public.agency_mail_sequence_steps set state='cancelled',cancelled_at=clock_timestamp(),cancel_reason=blocked
      where id = previous.id;
  end if;
  select coalesce(max(step_number),0)+1,max(simulated_at) into position,last_simulation
    from public.agency_mail_sequence_steps where workspace_id = a.workspace_id and lead_id = a.lead_id
      and state = 'simulated';
  if position > 5 or (last_simulation is not null and not_before < last_simulation + interval '24 hours')
    then raise exception 'Sequence step limit or follow-up delay'; end if;
  select m.authorization_epoch into queue_epoch from public.agency_memberships m
    where m.workspace_id=a.workspace_id and m.user_id=auth.uid() and m.active
      and m.role in ('owner','editor') for share;
  if not found then raise exception 'Sequence queue actor unavailable'; end if;
  insert into public.agency_mail_sequence_steps(workspace_id,lead_id,approval_id,step_number,scheduled_for,queued_by,queue_actor_epoch)
    values(a.workspace_id,a.lead_id,a.id,position,not_before,auth.uid(),queue_epoch) returning id into step_id;
  return step_id;
end;
$$;

-- Private clock-injectable core for isolated database tests only. The
-- authenticated API always obtains the clock from the database.
create function nudge_private.run_offline_sequence_at(target_workspace uuid, at_time timestamptz)
returns integer language plpgsql security definer set search_path = '' as $$
declare s public.agency_mail_schedule_settings%rowtype; j record; local_time timestamp;
  used integer; released integer := 0; blocked text;
begin
  perform nudge_private.lock_mail_workspace(target_workspace);
  perform nudge_private.sequence_owner_epoch(target_workspace);
  select * into s from public.agency_mail_schedule_settings where workspace_id = target_workspace;
  if not found then raise exception 'Configure sequence schedule first'; end if;
  -- Capture real time after waiting for the workspace lock.
  at_time := coalesce(at_time,clock_timestamp());
  local_time := at_time at time zone s.time_zone;
  select count(*)::integer into used from public.agency_mail_sequence_steps
    where workspace_id = target_workspace and state = 'simulated' and simulated_local_day = local_time::date;
  for j in select id,approval_id,queued_by,queue_actor_epoch from public.agency_mail_sequence_steps
    where workspace_id = target_workspace and state = 'scheduled' and scheduled_for <= at_time
    order by scheduled_for,id limit 100
  loop
    blocked := nudge_private.sequence_block_reason(j.approval_id,at_time);
    if blocked is null then
      perform 1 from public.agency_memberships m where m.workspace_id=target_workspace
        and m.user_id=j.queued_by and m.active and m.role in ('owner','editor')
        and m.authorization_epoch=j.queue_actor_epoch for share;
      if not found then blocked := 'stale'; end if;
    end if;
    if blocked is not null then
      update public.agency_mail_sequence_steps set state='cancelled',cancelled_at=at_time,cancel_reason=blocked where id=j.id;
    elsif not s.paused and local_time::time >= s.window_start and local_time::time < s.window_end and used < s.daily_cap then
      -- This is the local simulation terminal event, NEVER a delivery.
      update public.agency_mail_sequence_steps set state='simulated',simulated_at=at_time,
        simulated_local_day=local_time::date where id=j.id;
      used := used+1; released := released+1;
    end if;
  end loop;
  return released;
end;
$$;
revoke all on function nudge_private.run_offline_sequence_at(uuid,timestamptz) from public,anon,authenticated;
create function nudge_private.run_offline_mail_scheduler(target_workspace uuid)
returns integer language sql security definer set search_path = '' as $$
  select nudge_private.run_offline_sequence_at(target_workspace,null);
$$;

-- A reply or suppression cancels pending sequence steps in the same
-- transaction as the existing ledger's receipt. Simulations remain history.
create function nudge_private.cancel_sequence_on_mail_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'agency_mail_replies' then
    update public.agency_mail_sequence_steps set state='cancelled',cancelled_at=clock_timestamp(),cancel_reason='reply'
      where workspace_id=new.workspace_id and lead_id=new.lead_id and state='scheduled';
  else
    update public.agency_mail_sequence_steps j set state='cancelled',cancelled_at=clock_timestamp(),cancel_reason='suppression'
      from public.agency_mail_sequence_approvals a where j.workspace_id=new.workspace_id
        and a.workspace_id=j.workspace_id and a.id=j.approval_id and a.recipient_email=new.recipient_email
        and j.state='scheduled';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.cancel_sequence_on_mail_event() from public,anon,authenticated;
create trigger cancel_sequence_on_reply after insert on public.agency_mail_replies
  for each row execute function nudge_private.cancel_sequence_on_mail_event();
create trigger cancel_sequence_on_suppression after insert on public.agency_mail_suppressions
  for each row execute function nudge_private.cancel_sequence_on_mail_event();

create function nudge_private.cancel_offline_sequence_step(target_step uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare w uuid;
begin
  select workspace_id into w from public.agency_mail_sequence_steps where id=target_step
    and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Sequence step unavailable'; end if;
  perform nudge_private.lock_mail_workspace(w);
  update public.agency_mail_sequence_steps set state='cancelled',cancelled_at=clock_timestamp(),cancel_reason='manual'
    where id=target_step and workspace_id=w and state='scheduled';
end;
$$;

-- Exposed wrappers cannot set an actor, simulation timestamp or state.
revoke all on function nudge_private.configure_offline_mail_schedule(uuid,text,time,time,integer,boolean),
  nudge_private.approve_offline_sequence_draft(uuid,text,text,text,text),
  nudge_private.schedule_offline_sequence_step(uuid,timestamptz),
  nudge_private.run_offline_mail_scheduler(uuid),
  nudge_private.cancel_offline_sequence_step(uuid) from public,anon,authenticated;
grant execute on function nudge_private.configure_offline_mail_schedule(uuid,text,time,time,integer,boolean),
  nudge_private.approve_offline_sequence_draft(uuid,text,text,text,text),
  nudge_private.schedule_offline_sequence_step(uuid,timestamptz),
  nudge_private.run_offline_mail_scheduler(uuid),
  nudge_private.cancel_offline_sequence_step(uuid) to authenticated;

create function public.configure_offline_mail_schedule(workspace_id uuid,time_zone text,
  window_start time,window_end time,daily_cap integer,paused boolean)
returns void language sql security invoker set search_path = '' as $$
  select nudge_private.configure_offline_mail_schedule(workspace_id,time_zone,window_start,window_end,daily_cap,paused);
$$;
create function public.approve_offline_sequence_draft(draft_version_id uuid,sender_email text,recipient_email text,
  subject text,body text)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.approve_offline_sequence_draft(draft_version_id,sender_email,recipient_email,subject,body);
$$;
create function public.schedule_offline_sequence_step(approval_id uuid,scheduled_for timestamptz)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.schedule_offline_sequence_step(approval_id,scheduled_for);
$$;
create function public.run_offline_mail_scheduler(workspace_id uuid)
returns integer language sql security invoker set search_path = '' as $$
  select nudge_private.run_offline_mail_scheduler(workspace_id);
$$;
create function public.cancel_offline_sequence_step(step_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select nudge_private.cancel_offline_sequence_step(step_id);
$$;
revoke all on function public.configure_offline_mail_schedule(uuid,text,time,time,integer,boolean),
  public.approve_offline_sequence_draft(uuid,text,text,text,text),
  public.schedule_offline_sequence_step(uuid,timestamptz),
  public.run_offline_mail_scheduler(uuid),
  public.cancel_offline_sequence_step(uuid) from public,anon,authenticated;
grant execute on function public.configure_offline_mail_schedule(uuid,text,time,time,integer,boolean),
  public.approve_offline_sequence_draft(uuid,text,text,text,text),
  public.schedule_offline_sequence_step(uuid,timestamptz),
  public.run_offline_mail_scheduler(uuid),
  public.cancel_offline_sequence_step(uuid) to authenticated;
