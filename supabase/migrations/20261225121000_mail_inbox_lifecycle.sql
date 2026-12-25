-- Member 4: offline lifecycle only. No provider, dispatch, or "sent" state.
-- The current ledger holds one reviewed snapshot per lead; it is NOT the
-- separate dispatch approval for Member 3's immutable draft version.
alter table public.agency_mail_approvals add column invalidated_at timestamptz;
alter table public.agency_mail_outbox drop constraint agency_mail_outbox_state_check;
alter table public.agency_mail_outbox
  add column cancelled_at timestamptz,
  add column cancel_reason text,
  add constraint mail_outbox_lifecycle check (
    (state = 'held' and cancelled_at is null and cancel_reason is null) or
    (state = 'cancelled' and cancelled_at is not null and
      cancel_reason is not null and cancel_reason in ('superseded','reply','suppression'))
  );
alter table public.agency_mail_replies add column opt_out boolean not null default false;
create index mail_replies_lead on public.agency_mail_replies(workspace_id,lead_id);
create index mail_approvals_lead on public.agency_mail_approvals(workspace_id,lead_id);

-- One lock namespace per workspace serializes all offline mail mutations.
-- Check the actor before taking a lock, including on direct table inserts.
create function nudge_private.lock_mail_workspace(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not nudge_private.mail_member(target,true) then
    raise exception 'Mail workspace unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text, 4));
  if not nudge_private.mail_member(target,true) then
    raise exception 'Mail workspace unavailable';
  end if;
end;
$$;
revoke all on function nudge_private.lock_mail_workspace(uuid) from public,anon,authenticated;

-- A new human snapshot supersedes the previous local review for that lead.
-- Only owners can approve. Unknown verification can be held offline, never
-- delivered. Dispatch must separately check the Member 2/3 contract.
create or replace function nudge_private.check_mail_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform nudge_private.lock_mail_workspace(new.workspace_id);
  if not exists (select 1 from public.agency_memberships m
      where m.workspace_id = new.workspace_id and m.user_id = auth.uid()
        and m.active and m.role = 'owner') then
    raise exception 'Mail review requires an active owner';
  end if;
  if not exists (select 1 from public.agency_leads l
      where l.workspace_id = new.workspace_id and l.id = new.lead_id
        and l.contact_email = new.recipient_email and l.permission_expires_at > now()) then
    raise exception 'Approval recipient or source unavailable';
  end if;
  update public.agency_mail_approvals
    set invalidated_at = clock_timestamp()
    where workspace_id = new.workspace_id and lead_id = new.lead_id
      and invalidated_at is null;
  update public.agency_mail_outbox o
    set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'superseded'
    from public.agency_mail_approvals a
    where o.workspace_id = new.workspace_id and o.approval_id = a.id
      and a.workspace_id = o.workspace_id and a.lead_id = new.lead_id
      and o.state = 'held';
  return new;
end;
$$;

-- Guard all insert paths, not just the idempotent RPC.
create function nudge_private.check_offline_mail_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform nudge_private.lock_mail_workspace(new.workspace_id);
  if not exists (select 1 from public.agency_leads l where l.workspace_id = new.workspace_id
      and l.id = new.lead_id and l.contact_email = new.sender_email) then
    raise exception 'Reply sender does not match the lead';
  end if;
  if new.received_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'Reply timestamp unavailable';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_offline_mail_reply() from public,anon,authenticated;
create trigger check_offline_mail_reply before insert on public.agency_mail_replies
  for each row execute function nudge_private.check_offline_mail_reply();

create function nudge_private.check_offline_mail_suppression()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform nudge_private.lock_mail_workspace(new.workspace_id);
  if char_length(new.recipient_email) > 254 or
    new.recipient_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Suppression recipient unavailable';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_offline_mail_suppression() from public,anon,authenticated;
create trigger check_offline_mail_suppression before insert on public.agency_mail_suppressions
  for each row execute function nudge_private.check_offline_mail_suppression();

create function nudge_private.cancel_offline_mail_on_suppression()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.agency_mail_outbox o
    set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'suppression'
    from public.agency_mail_approvals a where o.workspace_id = new.workspace_id
      and a.workspace_id = o.workspace_id and a.id = o.approval_id
      and a.recipient_email = new.recipient_email and o.state = 'held';
  return new;
end;
$$;
revoke all on function nudge_private.cancel_offline_mail_on_suppression() from public,anon,authenticated;
create trigger cancel_offline_mail_on_suppression after insert on public.agency_mail_suppressions
  for each row execute function nudge_private.cancel_offline_mail_on_suppression();

create function nudge_private.cancel_offline_mail_on_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.opt_out then
    insert into public.agency_mail_suppressions(workspace_id,recipient_email,reason)
      values(new.workspace_id,new.sender_email,'opt_out')
      on conflict (workspace_id,recipient_email) do nothing;
  end if;
  update public.agency_mail_outbox o
    set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'reply'
    from public.agency_mail_approvals a where o.workspace_id = new.workspace_id
      and a.workspace_id = o.workspace_id and a.id = o.approval_id
      and a.lead_id = new.lead_id and o.state = 'held';
  return new;
end;
$$;
revoke all on function nudge_private.cancel_offline_mail_on_reply() from public,anon,authenticated;
create trigger cancel_offline_mail_on_reply after insert on public.agency_mail_replies
  for each row execute function nudge_private.cancel_offline_mail_on_reply();

-- Replay returns the original receipt only for identical metadata. A collision
-- is refused, rather than silently accepting a different lead or event.
-- This RPC records offline/manual events, NOT verified provider webhooks.
create function nudge_private.record_offline_mail_reply(
  target_lead uuid, message_id text, sender text, received timestamptz, is_opt_out boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.agency_leads%rowtype; r public.agency_mail_replies%rowtype; receipt uuid;
begin
  select * into l from public.agency_leads
    where id = target_lead and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Mail lead unavailable'; end if;
  perform nudge_private.lock_mail_workspace(l.workspace_id);
  select * into r from public.agency_mail_replies
    where workspace_id = l.workspace_id and external_message_id = message_id;
  if found then
    if r.lead_id is distinct from target_lead or r.sender_email is distinct from sender
      or r.received_at is distinct from received or r.opt_out is distinct from is_opt_out then
      raise exception 'Inbound event ID collision';
    end if;
    return r.id;
  end if;
  insert into public.agency_mail_replies(workspace_id,lead_id,sender_email,external_message_id,received_at,opt_out)
    values(l.workspace_id,l.id,sender,message_id,received,is_opt_out) returning id into receipt;
  return receipt;
end;
$$;
revoke all on function nudge_private.record_offline_mail_reply(uuid,text,text,timestamptz,boolean)
  from public,anon,authenticated;
grant execute on function nudge_private.record_offline_mail_reply(uuid,text,text,timestamptz,boolean) to authenticated;
create function public.record_offline_mail_reply(
  lead_id uuid, message_id text, sender text, received_at timestamptz, opt_out boolean default false)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.record_offline_mail_reply(lead_id,message_id,sender,received_at,opt_out);
$$;
revoke all on function public.record_offline_mail_reply(uuid,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.record_offline_mail_reply(uuid,text,text,timestamptz,boolean) to authenticated;

-- Queueing the immutable local snapshot is idempotent, and never delivers.
create or replace function nudge_private.hold_approved_mail(target_approval uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.agency_mail_approvals%rowtype; held uuid;
begin
  select * into a from public.agency_mail_approvals where id = target_approval
    and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Mail approval unavailable'; end if;
  perform nudge_private.lock_mail_workspace(a.workspace_id);
  select * into a from public.agency_mail_approvals where id = target_approval;
  if not found or a.invalidated_at is not null or a.approved_at <= now() - interval '7 days'
    or not exists (select 1 from public.agency_memberships m where m.workspace_id = a.workspace_id
      and m.user_id = a.approved_by and m.active and m.role = 'owner')
    or not exists (select 1 from public.agency_leads l where l.workspace_id = a.workspace_id
      and l.id = a.lead_id and l.contact_email = a.recipient_email and l.permission_expires_at > now())
  then raise exception 'Mail approval unavailable'; end if;
  if exists (select 1 from public.agency_mail_suppressions s
      where s.workspace_id = a.workspace_id and s.recipient_email = a.recipient_email)
    or exists (select 1 from public.agency_mail_replies r
      where r.workspace_id = a.workspace_id and r.lead_id = a.lead_id)
  then raise exception 'Mail contact is paused'; end if;
  insert into public.agency_mail_outbox(workspace_id,approval_id,queued_by)
    values(a.workspace_id,a.id,auth.uid())
    on conflict (workspace_id,approval_id) do nothing returning id into held;
  if held is null then
    select id into held from public.agency_mail_outbox
      where workspace_id = a.workspace_id and approval_id = a.id and state = 'held';
    if held is null then raise exception 'Mail hold cancelled'; end if;
  end if;
  return held;
end;
$$;

-- Existing offline rows, if any, must honor recorded pauses immediately.
update public.agency_mail_outbox o
  set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'suppression'
  from public.agency_mail_approvals a, public.agency_mail_suppressions s
  where o.workspace_id = a.workspace_id and o.approval_id = a.id
    and s.workspace_id = a.workspace_id and s.recipient_email = a.recipient_email
    and o.state = 'held';
update public.agency_mail_outbox o
  set state = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = 'reply'
  from public.agency_mail_approvals a, public.agency_mail_replies r
  where o.workspace_id = a.workspace_id and o.approval_id = a.id
    and r.workspace_id = a.workspace_id and r.lead_id = a.lead_id
    and o.state = 'held';
-- Pre-migration snapshots have no reliable version provenance; never carry
-- them forward as a current review. No records are removed.
update public.agency_mail_approvals set invalidated_at = clock_timestamp();
update public.agency_mail_outbox set state = 'cancelled', cancelled_at = clock_timestamp(),
  cancel_reason = 'superseded' where state = 'held';
