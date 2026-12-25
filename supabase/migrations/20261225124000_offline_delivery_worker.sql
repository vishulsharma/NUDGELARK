-- Member 4: durable offline delivery queue and a fictitious provider ledger.
-- Scheduler state 'simulated' now means admitted to the mock queue, never sent.
-- No authenticated/anon user can invoke the executor or invent a receipt.
alter table public.agency_mail_sequence_steps add unique(workspace_id,id);

create table public.agency_mail_delivery_jobs (
  step_id uuid primary key,
  workspace_id uuid not null,
  state text not null default 'queued' check (state in
    ('queued','leased','retry_wait','uncertain','mock_confirmed','failed','cancelled')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  next_action_at timestamptz not null,
  lease_token uuid,
  lease_expires_at timestamptz,
  cancel_requested_reason text check (cancel_requested_reason in ('manual','reply','suppression','stale')),
  terminal_reason text,
  confirmed_at timestamptz,
  mock_receipt_id uuid unique,
  unique(workspace_id,step_id),
  foreign key(workspace_id,step_id) references public.agency_mail_sequence_steps(workspace_id,id) on delete cascade,
  check ((state='leased' and lease_token is not null and lease_expires_at is not null)
    or (state<>'leased' and lease_token is null and lease_expires_at is null)),
  check ((state='mock_confirmed' and confirmed_at is not null and mock_receipt_id is not null)
    or (state<>'mock_confirmed' and confirmed_at is null and mock_receipt_id is null)),
  check ((state in ('failed','cancelled') and terminal_reason is not null)
    or (state not in ('failed','cancelled') and terminal_reason is null))
);
create index mail_delivery_due on public.agency_mail_delivery_jobs(workspace_id,state,next_action_at);
create index mail_delivery_leases on public.agency_mail_delivery_jobs(workspace_id,lease_expires_at)
  where state='leased';

create table public.agency_mail_delivery_attempts (
  workspace_id uuid not null,
  step_id uuid not null,
  attempt_number integer not null check (attempt_number between 1 and 3),
  lease_token uuid not null unique,
  claimed_at timestamptz not null,
  outcome text not null default 'claimed' check (outcome in
    ('claimed','accepted','transient','permanent','unknown','deferred','cancelled')),
  submitted_at timestamptz,
  quota_day date,
  resolution text check (resolution in ('mock_confirmed','retry_wait','uncertain','failed','cancelled')),
  resolved_at timestamptz,
  primary key(workspace_id,step_id,attempt_number),
  foreign key(workspace_id,step_id) references public.agency_mail_delivery_jobs(workspace_id,step_id) on delete cascade,
  check ((submitted_at is null) = (quota_day is null)),
  check ((resolution is null) = (resolved_at is null))
);
create index mail_delivery_quota on public.agency_mail_delivery_attempts(workspace_id,quota_day)
  where quota_day is not null;

-- This is the local fake provider's authoritative acceptance ledger. A stable
-- per-step key gives the mock provider its own idempotency boundary.
create table nudge_private.mock_mail_receipts (
  workspace_id uuid not null,
  step_id uuid primary key,
  receipt_id uuid not null unique default gen_random_uuid(),
  accepted_at timestamptz not null,
  foreign key(workspace_id,step_id) references public.agency_mail_delivery_jobs(workspace_id,step_id) on delete cascade
);
revoke all on nudge_private.mock_mail_receipts from public,anon,authenticated;
alter table public.agency_mail_delivery_jobs enable row level security;
alter table public.agency_mail_delivery_attempts enable row level security;
revoke all on public.agency_mail_delivery_jobs,public.agency_mail_delivery_attempts from public,anon,authenticated;
grant select on public.agency_mail_delivery_jobs,public.agency_mail_delivery_attempts to authenticated;
create policy mail_delivery_job_member on public.agency_mail_delivery_jobs for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy mail_delivery_attempt_member on public.agency_mail_delivery_attempts for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));

create function nudge_private.enqueue_mock_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.state='scheduled' and new.state='simulated' then
    insert into public.agency_mail_delivery_jobs(step_id,workspace_id,next_action_at)
      values(new.id,new.workspace_id,new.simulated_at) on conflict(step_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger enqueue_mock_delivery after update of state on public.agency_mail_sequence_steps
  for each row execute function nudge_private.enqueue_mock_delivery();
-- Do not backfill historic simulations; they were never approved for this worker.

create function nudge_private.require_previous_mock_receipt()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.step_number>1 and not exists (
    select 1 from public.agency_mail_sequence_steps prior
    join public.agency_mail_delivery_jobs j on j.workspace_id=prior.workspace_id and j.step_id=prior.id
    where prior.workspace_id=new.workspace_id and prior.lead_id=new.lead_id
      and prior.step_number=new.step_number-1 and prior.state='simulated'
      and j.state='mock_confirmed' and new.scheduled_for>=j.confirmed_at+interval '24 hours'
  ) then raise exception 'Previous mock delivery must be confirmed and follow-up delay satisfied'; end if;
  return new;
end;
$$;
create trigger require_previous_mock_receipt before insert on public.agency_mail_sequence_steps
  for each row execute function nudge_private.require_previous_mock_receipt();

-- All worker entry points are private database-executor APIs. Their actor
-- context must be an active owner (the local harness uses a synthetic owner).
create function nudge_private.lock_mock_delivery_workspace(target uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform nudge_private.lock_mail_workspace(target);
  perform nudge_private.sequence_owner_epoch(target);
end;
$$;
create function nudge_private.mock_delivery_block_reason(target uuid, at_time timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare s public.agency_mail_sequence_steps%rowtype; j public.agency_mail_delivery_jobs%rowtype; reason text;
begin
  select * into j from public.agency_mail_delivery_jobs where step_id=target;
  if not found then return 'stale'; end if;
  if j.cancel_requested_reason is not null then return j.cancel_requested_reason; end if;
  select * into s from public.agency_mail_sequence_steps where workspace_id=j.workspace_id and id=target;
  if not found or s.state<>'simulated' then return 'stale'; end if;
  reason := nudge_private.sequence_block_reason(s.approval_id,at_time);
  if reason is not null then return reason; end if;
  perform 1 from public.agency_memberships m where m.workspace_id=s.workspace_id
    and m.user_id=s.queued_by and m.active and m.role in ('owner','editor')
    and m.authorization_epoch=s.queue_actor_epoch for share;
  if not found then return 'stale'; end if;
  return null;
end;
$$;
create function nudge_private.mock_delivery_quota_day(target uuid, at_time timestamptz)
returns date language plpgsql security definer set search_path='' as $$
declare s public.agency_mail_schedule_settings%rowtype; local_time timestamp; used integer;
begin
  select * into s from public.agency_mail_schedule_settings where workspace_id=target;
  if not found or s.paused then return null; end if;
  local_time := at_time at time zone s.time_zone;
  if local_time::time<s.window_start or local_time::time>=s.window_end then return null; end if;
  select count(*)::integer into used from public.agency_mail_delivery_attempts
    where workspace_id=target and quota_day=local_time::date;
  if used>=s.daily_cap then return null; end if;
  return local_time::date;
end;
$$;

-- The lease is a fencing token; an expired token is never allowed to submit.
-- Each claim consumes one of three bounded attempts, even after a crash.
create function nudge_private.claim_mock_delivery(target_workspace uuid, at_time timestamptz default null)
returns table(step_id uuid,lease_token uuid,attempt_number integer) language plpgsql security definer set search_path='' as $$
declare j public.agency_mail_delivery_jobs%rowtype; token uuid; blocked text;
begin
  perform nudge_private.lock_mock_delivery_workspace(target_workspace);
  at_time := coalesce(at_time,clock_timestamp());
  for j in select x.* from public.agency_mail_delivery_jobs x
    where x.workspace_id=target_workspace and x.state in ('queued','retry_wait') and x.next_action_at<=at_time
    order by x.next_action_at,x.step_id limit 100
  loop
    blocked := nudge_private.mock_delivery_block_reason(j.step_id,at_time);
    if blocked is not null then
      update public.agency_mail_delivery_jobs x set state='cancelled',terminal_reason=blocked where x.step_id=j.step_id;
    elsif j.attempt_count>=3 then
      update public.agency_mail_delivery_jobs x set state='failed',terminal_reason='attempts_exhausted' where x.step_id=j.step_id;
    elsif nudge_private.mock_delivery_quota_day(target_workspace,at_time) is not null then
      token := gen_random_uuid();
      update public.agency_mail_delivery_jobs x set state='leased',attempt_count=j.attempt_count+1,
        lease_token=token,lease_expires_at=at_time+interval '60 seconds' where x.step_id=j.step_id;
      insert into public.agency_mail_delivery_attempts(workspace_id,step_id,attempt_number,lease_token,claimed_at)
        values(target_workspace,j.step_id,j.attempt_count+1,token,at_time);
      return query select j.step_id,token,j.attempt_count+1;
      return;
    end if;
  end loop;
end;
$$;

-- The mock provider call and its receipt are committed separately from
-- worker finalization. This emulates a crash after provider acceptance.
-- Fault modes are private fixture inputs, not public API fields.
create function nudge_private.submit_mock_delivery(target_workspace uuid,target_step uuid,token uuid,
  fault text default 'accept',at_time timestamptz default null)
returns text language plpgsql security definer set search_path='' as $$
declare j public.agency_mail_delivery_jobs%rowtype; a public.agency_mail_delivery_attempts%rowtype;
  blocked text; result text; day_key date;
begin
  perform nudge_private.lock_mock_delivery_workspace(target_workspace);
  at_time := coalesce(at_time,clock_timestamp());
  if fault is null or fault not in ('accept','transient','permanent','timeout_accepted','timeout_absent')
    then raise exception 'Invalid mock fault'; end if;
  select * into j from public.agency_mail_delivery_jobs where workspace_id=target_workspace and step_id=target_step;
  if not found or j.state<>'leased' or j.lease_token is distinct from token or j.lease_expires_at<=at_time
    then raise exception 'Delivery lease unavailable'; end if;
  select * into a from public.agency_mail_delivery_attempts where workspace_id=target_workspace
    and step_id=target_step and lease_token=token;
  if not found then raise exception 'Delivery attempt unavailable'; end if;
  if a.outcome<>'claimed' then return a.outcome; end if;
  -- An existing receipt is authoritative even if a reply arrived afterward.
  if exists(select 1 from nudge_private.mock_mail_receipts where workspace_id=target_workspace and step_id=target_step)
    then result:='accepted';
  else
    blocked := nudge_private.mock_delivery_block_reason(target_step,at_time);
    day_key := nudge_private.mock_delivery_quota_day(target_workspace,at_time);
    if blocked is not null then
      result:='cancelled';
      update public.agency_mail_delivery_jobs set cancel_requested_reason=blocked where step_id=target_step;
    elsif day_key is null then result:='deferred';
    else
      -- Conservative: every possible submission reserves today's quota,
      -- even a definitive failure; no refund or second reservation on replay.
      update public.agency_mail_delivery_attempts set submitted_at=at_time,quota_day=day_key
        where lease_token=token;
      if fault in ('accept','timeout_accepted') then
        insert into nudge_private.mock_mail_receipts(workspace_id,step_id,accepted_at)
          values(target_workspace,target_step,at_time) on conflict(step_id) do nothing;
      end if;
      result := case fault when 'accept' then 'accepted' when 'transient' then 'transient'
        when 'permanent' then 'permanent' else 'unknown' end;
    end if;
  end if;
  update public.agency_mail_delivery_attempts set outcome=result where lease_token=token;
  return result;
end;
$$;

-- Resolve a definite absence or an observed receipt. An unavailable lookup
-- must never call this function with "absent"; it remains uncertain instead.
create function nudge_private.resolve_mock_delivery(target_step uuid,at_time timestamptz,
  definite_permanent boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare j public.agency_mail_delivery_jobs%rowtype; r nudge_private.mock_mail_receipts%rowtype;
  result text; reason text; due timestamptz;
begin
  select * into j from public.agency_mail_delivery_jobs where step_id=target_step;
  if not found or j.state not in ('leased','uncertain') then raise exception 'Delivery resolution unavailable'; end if;
  select * into r from nudge_private.mock_mail_receipts where workspace_id=j.workspace_id and step_id=j.step_id;
  due := at_time;
  if found then result:='mock_confirmed';
  else
    reason := nudge_private.mock_delivery_block_reason(target_step,at_time);
    if reason is not null then result:='cancelled';
    elsif definite_permanent then result:='failed'; reason:='permanent_failure';
    elsif j.attempt_count>=3 then result:='failed'; reason:='attempts_exhausted';
    else
      result:='retry_wait';
      due := at_time + case when j.attempt_count=1 then interval '1 minute' else interval '5 minutes' end;
    end if;
  end if;
  update public.agency_mail_delivery_jobs set state=result,next_action_at=due,lease_token=null,lease_expires_at=null,
    terminal_reason=case when result in ('failed','cancelled') then reason else null end,
    confirmed_at=case when result='mock_confirmed' then r.accepted_at else null end,
    mock_receipt_id=case when result='mock_confirmed' then r.receipt_id else null end where step_id=target_step;
  update public.agency_mail_delivery_attempts set resolution=result,resolved_at=at_time
    where workspace_id=j.workspace_id and step_id=j.step_id and attempt_number=j.attempt_count;
  return result;
end;
$$;

create function nudge_private.finish_mock_delivery(target_workspace uuid,target_step uuid,token uuid,
  at_time timestamptz default null)
returns text language plpgsql security definer set search_path='' as $$
declare j public.agency_mail_delivery_jobs%rowtype; outcome text;
begin
  perform nudge_private.lock_mock_delivery_workspace(target_workspace);
  at_time := coalesce(at_time,clock_timestamp());
  select * into j from public.agency_mail_delivery_jobs where workspace_id=target_workspace and step_id=target_step;
  if not found or j.state<>'leased' or j.lease_token is distinct from token or j.lease_expires_at<=at_time
    then raise exception 'Delivery lease unavailable'; end if;
  select a.outcome into outcome from public.agency_mail_delivery_attempts a where a.lease_token=token;
  if not found or outcome='claimed' then raise exception 'Delivery submission unavailable'; end if;
  if outcome='unknown' then
    update public.agency_mail_delivery_jobs set state='uncertain',next_action_at=at_time+interval '1 minute',
      lease_token=null,lease_expires_at=null where step_id=target_step;
    update public.agency_mail_delivery_attempts set resolution='uncertain',resolved_at=at_time where lease_token=token;
    return 'uncertain';
  end if;
  return nudge_private.resolve_mock_delivery(target_step,at_time,outcome='permanent');
end;
$$;

-- Expired leases are uncertain, not retryable. Reconcile independently of
-- the pause/window: recording an accepted historical receipt cannot send.
create function nudge_private.reconcile_mock_deliveries(target_workspace uuid,lookup_available boolean default true,
  at_time timestamptz default null)
returns integer language plpgsql security definer set search_path='' as $$
declare j public.agency_mail_delivery_jobs%rowtype; resolved integer:=0;
begin
  perform nudge_private.lock_mock_delivery_workspace(target_workspace);
  at_time := coalesce(at_time,clock_timestamp());
  if lookup_available is null then raise exception 'Lookup status required'; end if;
  for j in select * from public.agency_mail_delivery_jobs where workspace_id=target_workspace
    and ((state='leased' and lease_expires_at<=at_time) or (state='uncertain' and next_action_at<=at_time))
    order by next_action_at,step_id limit 100
  loop
    update public.agency_mail_delivery_jobs set state='uncertain',lease_token=null,lease_expires_at=null,
      next_action_at=at_time+interval '1 minute' where step_id=j.step_id;
    update public.agency_mail_delivery_attempts set resolution='uncertain',resolved_at=at_time
      where workspace_id=j.workspace_id and step_id=j.step_id and attempt_number=j.attempt_count;
    if lookup_available then
      -- This fake provider's local ledger has authoritative absence once the
      -- old token is fenced. Real providers may not have this guarantee.
      perform nudge_private.resolve_mock_delivery(j.step_id,at_time,
        exists(select 1 from public.agency_mail_delivery_attempts a where a.workspace_id=j.workspace_id
          and a.step_id=j.step_id and a.attempt_number=j.attempt_count and a.outcome='permanent'));
      resolved:=resolved+1;
    end if;
  end loop;
  return resolved;
end;
$$;

-- Cancellation of an in-flight/unknown operation is a request, not proof
-- that the provider did not accept. Reconciliation preserves accepted history.
create function nudge_private.request_mock_delivery_cancel(target_step uuid,reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.agency_mail_delivery_jobs set cancel_requested_reason=coalesce(cancel_requested_reason,reason),
    state=case when state in ('queued','retry_wait') then 'cancelled' else state end,
    terminal_reason=case when state in ('queued','retry_wait') then reason else terminal_reason end
    where step_id=target_step and state in ('queued','retry_wait','leased','uncertain');
end;
$$;
create function nudge_private.cancel_delivery_on_mail_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare target record; reason text;
begin
  if tg_table_name='agency_mail_replies' then
    reason:='reply';
    for target in select s.id from public.agency_mail_sequence_steps s where s.workspace_id=new.workspace_id
      and s.lead_id=new.lead_id and s.state='simulated'
    loop perform nudge_private.request_mock_delivery_cancel(target.id,reason); end loop;
  else
    reason:='suppression';
    for target in select s.id from public.agency_mail_sequence_steps s join public.agency_mail_sequence_approvals a
      on a.workspace_id=s.workspace_id and a.id=s.approval_id where s.workspace_id=new.workspace_id
      and a.recipient_email=new.recipient_email and s.state='simulated'
    loop perform nudge_private.request_mock_delivery_cancel(target.id,reason); end loop;
  end if;
  return new;
end;
$$;
create trigger cancel_delivery_on_reply after insert on public.agency_mail_replies
  for each row execute function nudge_private.cancel_delivery_on_mail_event();
create trigger cancel_delivery_on_suppression after insert on public.agency_mail_suppressions
  for each row execute function nudge_private.cancel_delivery_on_mail_event();

create or replace function nudge_private.cancel_offline_sequence_step(target_step uuid)
returns void language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
  select workspace_id into w from public.agency_mail_sequence_steps where id=target_step
    and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Sequence step unavailable'; end if;
  perform nudge_private.lock_mail_workspace(w);
  update public.agency_mail_sequence_steps set state='cancelled',cancelled_at=clock_timestamp(),cancel_reason='manual'
    where id=target_step and workspace_id=w and state='scheduled';
  perform nudge_private.request_mock_delivery_cancel(target_step,'manual');
end;
$$;

revoke all on function nudge_private.enqueue_mock_delivery(),nudge_private.require_previous_mock_receipt(),
  nudge_private.lock_mock_delivery_workspace(uuid),nudge_private.mock_delivery_block_reason(uuid,timestamptz),
  nudge_private.mock_delivery_quota_day(uuid,timestamptz),nudge_private.claim_mock_delivery(uuid,timestamptz),
  nudge_private.submit_mock_delivery(uuid,uuid,uuid,text,timestamptz),
  nudge_private.resolve_mock_delivery(uuid,timestamptz,boolean),
  nudge_private.finish_mock_delivery(uuid,uuid,uuid,timestamptz),
  nudge_private.reconcile_mock_deliveries(uuid,boolean,timestamptz),
  nudge_private.request_mock_delivery_cancel(uuid,text),nudge_private.cancel_delivery_on_mail_event()
  from public,anon,authenticated;
