-- Member 4: restricted provider pilot, independent from all mock delivery jobs.
-- Operator must provision a workspace/provider allowlist and capability digest
-- via a privileged migration/admin connection. No default configurations.
create table nudge_private.mailbox_pilot_config (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  provider text not null check(provider in ('gmail','outlook')),
  mailbox_email text not null check(mailbox_email=lower(mailbox_email) and mailbox_email ~ '^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$' and length(mailbox_email)<=254),
  capability_sha256 text not null check(capability_sha256 ~ '^[a-f0-9]{64}$'),
  enabled boolean not null default false,
  send_enabled boolean not null default false,
  primary key(workspace_id,provider), unique(provider,mailbox_email)
);
create table nudge_private.mailbox_pilot_states (
  id uuid primary key,
  workspace_id uuid not null,
  provider text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_epoch uuid not null,
  session_id uuid not null,
  state_hash text not null unique check(state_hash ~ '^[a-f0-9]{64}$'),
  verifier_ciphertext text not null check(length(verifier_ciphertext) between 20 and 2000),
  email_at_start text not null,
  send_scope boolean not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  completed_at timestamptz,
  foreign key(workspace_id,provider) references nudge_private.mailbox_pilot_config(workspace_id,provider) on delete cascade
);
create table nudge_private.mailbox_pilot_connections (
  id uuid primary key,
  workspace_id uuid not null,
  provider text not null,
  email text not null,
  owner_id uuid references auth.users(id) on delete set null,
  owner_epoch uuid not null,
  send_scope boolean not null,
  token_ciphertext text check(length(token_ciphertext) between 20 and 32000),
  status text not null default 'connected' check(status in ('connected','disconnected','reconnect_required','resync_required')),
  cursor jsonb,
  baseline_ready boolean not null default false,
  lease_token uuid,
  lease_expires_at timestamptz,
  refresh_pending boolean not null default false,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  unique(workspace_id,provider,id),
  foreign key(workspace_id,provider) references nudge_private.mailbox_pilot_config(workspace_id,provider) on delete cascade,
  check((lease_token is null)=(lease_expires_at is null)),
  check(not refresh_pending or lease_token is not null),
  check((status='connected' and token_ciphertext is not null) or (status<>'connected' and token_ciphertext is null)),
  check(cursor is null or (jsonb_typeof(cursor)='object' and length(cursor::text)<=12000))
);
create unique index mailbox_pilot_active on nudge_private.mailbox_pilot_connections(workspace_id,provider) where status='connected';
-- Removing an Auth account must not erase its send/observation ledger and
-- thereby allow a duplicate. Invalidate the local credential on FK SET NULL.
create function nudge_private.mailbox_pilot_owner_removed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.owner_id is not null and new.owner_id is null then
    new.status:='disconnected'; new.token_ciphertext:=null; new.lease_token:=null;
    new.lease_expires_at:=null; new.refresh_pending:=false;
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.mailbox_pilot_owner_removed() from public,anon,authenticated;
create trigger mailbox_pilot_owner_removed before update of owner_id on nudge_private.mailbox_pilot_connections
  for each row execute function nudge_private.mailbox_pilot_owner_removed();
create table nudge_private.mailbox_pilot_sends (
  request_id uuid primary key,
  workspace_id uuid not null,
  provider text not null,
  connection_id uuid not null,
  email text not null,
  owner_id uuid references auth.users(id) on delete set null,
  owner_epoch uuid not null,
  state text not null default 'uncertain' check(state in ('uncertain','provider_accepted','inbox_observed')),
  provider_receipt text check(length(provider_receipt)<=512),
  approved_at timestamptz not null default now(),
  accepted_at timestamptz,
  observed_at timestamptz,
  foreign key(workspace_id,provider,connection_id) references nudge_private.mailbox_pilot_connections(workspace_id,provider,id) on delete cascade,
  unique(workspace_id,provider,request_id)
);
create index mailbox_pilot_send_recent on nudge_private.mailbox_pilot_sends(workspace_id,provider,approved_at desc);
create table nudge_private.mailbox_pilot_events (
  workspace_id uuid not null,
  provider text not null,
  email text not null,
  provider_message_id text not null check(length(provider_message_id) between 1 and 512),
  request_id uuid not null,
  received_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  primary key(workspace_id,provider,email,provider_message_id),
  foreign key(workspace_id,provider,request_id) references nudge_private.mailbox_pilot_sends(workspace_id,provider,request_id) on delete cascade
);
alter table nudge_private.mailbox_pilot_config enable row level security;
alter table nudge_private.mailbox_pilot_states enable row level security;
alter table nudge_private.mailbox_pilot_connections enable row level security;
alter table nudge_private.mailbox_pilot_sends enable row level security;
alter table nudge_private.mailbox_pilot_events enable row level security;
revoke all on nudge_private.mailbox_pilot_config,nudge_private.mailbox_pilot_states,nudge_private.mailbox_pilot_connections,
  nudge_private.mailbox_pilot_sends,nudge_private.mailbox_pilot_events from public,anon,authenticated;

-- Restricted RPC: both the verified owner session AND an out-of-band per-
-- workspace/provider server capability are necessary. The digest never leaves
-- the private table. No service role is used in the app. All state mutations
-- serialize on the existing workspace mail lock plus current owner epoch.
create function nudge_private.mailbox_pilot(target uuid, provider_name text, capability text, operation text, p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg nudge_private.mailbox_pilot_config%rowtype; s nudge_private.mailbox_pilot_states%rowtype;
  c nudge_private.mailbox_pilot_connections%rowtype; send_row nudge_private.mailbox_pilot_sends%rowtype;
  epoch uuid; aid uuid:=auth.uid(); now_at timestamptz:=clock_timestamp(); e jsonb; old_request uuid; old_received timestamptz;
  inserted_count integer:=0; n integer; lease uuid; recent jsonb;
begin
  if target is null or aid is null or provider_name not in ('gmail','outlook') or capability is null
    or length(capability) not between 43 and 128 or p is null or jsonb_typeof(p)<>'object' or length(p::text)>100000
    then raise exception 'Mailbox pilot unavailable'; end if;
  perform nudge_private.lock_mail_workspace(target);
  epoch:=nudge_private.sequence_owner_epoch(target);
  now_at:=clock_timestamp();
  select * into cfg from nudge_private.mailbox_pilot_config
    where workspace_id=target and provider=provider_name for share;
  if not found or not cfg.enabled or cfg.capability_sha256<>encode(sha256(convert_to(capability,'UTF8')),'hex')
    then raise exception 'Mailbox pilot unavailable'; end if;
  if operation='status' then
    select * into c from nudge_private.mailbox_pilot_connections where workspace_id=target and provider=provider_name
      order by created_at desc,id desc limit 1;
    select coalesce(jsonb_agg(jsonb_build_object('id',x.request_id,'state',x.state,'approved_at',x.approved_at,'observed_at',x.observed_at)
      order by x.approved_at desc),'[]'::jsonb) into recent from (select * from nudge_private.mailbox_pilot_sends
        where workspace_id=target and provider=provider_name order by approved_at desc limit 20) x;
    return jsonb_build_object('email',cfg.mailbox_email,'send_enabled',cfg.send_enabled,'connection_id',c.id,
      'status',case when c.id is null then 'not_connected' when c.status='disconnected' then 'disconnected' when c.owner_id is distinct from aid or c.owner_epoch<>epoch or c.email<>cfg.mailbox_email
        then 'reconnect_required' else c.status end,'baseline_ready',coalesce(c.baseline_ready,false),'send_scope',coalesce(c.send_scope,false),
      'last_sync_at',c.last_sync_at,'sends',recent);
  elsif operation='begin' then
    if p->>'send_scope' is null or ((p->>'send_scope')::boolean and not cfg.send_enabled) then raise exception 'Send scope unavailable'; end if;
    -- Bound outstanding state count; expired rows retain a short audit trail.
    if (select count(*) from nudge_private.mailbox_pilot_states where workspace_id=target and provider=provider_name
      and expires_at>now_at and used_at is null)>=5 then raise exception 'Too many pending authorizations'; end if;
    insert into nudge_private.mailbox_pilot_states(id,workspace_id,provider,owner_id,owner_epoch,session_id,state_hash,verifier_ciphertext,email_at_start,send_scope,expires_at)
      values((p->>'id')::uuid,target,provider_name,aid,epoch,(p->>'session_id')::uuid,p->>'state_hash',p->>'verifier_ciphertext',cfg.mailbox_email,(p->>'send_scope')::boolean,now_at+interval '10 minutes');
    return jsonb_build_object('email',cfg.mailbox_email);
  elsif operation in ('consume','connect') then
    select * into s from nudge_private.mailbox_pilot_states where workspace_id=target and provider=provider_name
      and state_hash=p->>'state_hash' and owner_id=aid and owner_epoch=epoch and session_id=(p->>'session_id')::uuid and email_at_start=cfg.mailbox_email and expires_at>now_at for update;
    if not found or s.completed_at is not null or (s.send_scope and not cfg.send_enabled) then raise exception 'Authorization unavailable'; end if;
    if operation='consume' then
      if s.used_at is not null then raise exception 'Authorization already used'; end if;
      update nudge_private.mailbox_pilot_states set used_at=now_at where id=s.id;
      return jsonb_build_object('id',s.id,'verifier_ciphertext',s.verifier_ciphertext,'email',s.email_at_start,'send_scope',s.send_scope);
    end if;
    if s.used_at is null or p->>'email' is distinct from cfg.mailbox_email or p->>'token_ciphertext' is null
      then raise exception 'Test mailbox identity unavailable'; end if;
    -- Do not replace an in-flight connection; the old attempt's outcome must remain recoverable.
    if exists(select 1 from nudge_private.mailbox_pilot_connections where workspace_id=target and provider=provider_name
      and status='connected' and lease_expires_at>now_at) then raise exception 'Mailbox busy'; end if;
    update nudge_private.mailbox_pilot_connections set status='disconnected',token_ciphertext=null,lease_token=null,lease_expires_at=null,refresh_pending=false
      where workspace_id=target and provider=provider_name and status='connected';
    insert into nudge_private.mailbox_pilot_connections(id,workspace_id,provider,email,owner_id,owner_epoch,send_scope,token_ciphertext,cursor,baseline_ready)
      values(s.id,target,provider_name,cfg.mailbox_email,aid,epoch,s.send_scope,p->>'token_ciphertext',p->'cursor',coalesce((p->>'baseline_ready')::boolean,false));
    update nudge_private.mailbox_pilot_states set completed_at=now_at,verifier_ciphertext='consumed-authorization-state' where id=s.id;
    return jsonb_build_object('id',s.id);
  end if;
  select * into c from nudge_private.mailbox_pilot_connections where id=(p->>'connection_id')::uuid and workspace_id=target and provider=provider_name for update;
  if not found then raise exception 'Mailbox connection unavailable'; end if;
  if operation='disconnect' then
    -- Stop future calls immediately. A request already sent cannot be recalled.
    update nudge_private.mailbox_pilot_connections set status='disconnected',token_ciphertext=null,lease_token=null,lease_expires_at=null,refresh_pending=false
      where id=c.id;
    return jsonb_build_object('status','disconnected');
  end if;
  if c.status<>'connected' or c.owner_id is distinct from aid or c.owner_epoch<>epoch or c.email<>cfg.mailbox_email
    or (c.send_scope and not cfg.send_enabled) then raise exception 'Mailbox connection unavailable'; end if;
  if operation='claim' then
    if c.lease_expires_at>now_at then raise exception 'Mailbox busy'; end if;
    if c.refresh_pending then
      update nudge_private.mailbox_pilot_connections set status='reconnect_required',token_ciphertext=null,
        lease_token=null,lease_expires_at=null,refresh_pending=false where id=c.id;
      return jsonb_build_object('status','reconnect_required');
    end if;
    lease:=(p->>'lease_token')::uuid;
    if lease is null then raise exception 'Lease required'; end if;
    update nudge_private.mailbox_pilot_connections set lease_token=lease,lease_expires_at=now_at+interval '2 minutes' where id=c.id;
    return jsonb_build_object('status','connected','email',c.email,'token_ciphertext',c.token_ciphertext,'send_scope',c.send_scope,
      'cursor',c.cursor,'baseline_ready',c.baseline_ready);
  end if;
  lease:=(p->>'lease_token')::uuid;
  if lease is null or c.lease_token is distinct from lease or c.lease_expires_at<=now_at then raise exception 'Mailbox lease unavailable'; end if;
  if operation='begin_refresh' then
    if c.refresh_pending then raise exception 'Refresh already pending'; end if;
    update nudge_private.mailbox_pilot_connections set refresh_pending=true where id=c.id;
  elsif operation='save_refresh' then
    if not c.refresh_pending or p->>'token_ciphertext' is null then raise exception 'Refresh unavailable'; end if;
    update nudge_private.mailbox_pilot_connections set refresh_pending=false,token_ciphertext=p->>'token_ciphertext' where id=c.id;
  elsif operation in ('release','reauthorize','resync_required') then
    update nudge_private.mailbox_pilot_connections set
      status=case when operation='resync_required' then 'resync_required' when operation='reauthorize' or c.refresh_pending then 'reconnect_required' else status end,
      token_ciphertext=case when operation<>'release' or c.refresh_pending then null else token_ciphertext end,
      lease_token=null,lease_expires_at=null,refresh_pending=false where id=c.id;
  elsif operation='reserve_send' then
    if c.refresh_pending or not cfg.send_enabled or not c.send_scope or not c.baseline_ready or
      p->>'email' is distinct from c.email or p->>'subject' is distinct from 'Nudgelark mailbox integration test' or
      p->>'body' is distinct from 'This is a controlled Nudgelark mailbox test. No outreach or response is requested.' then raise exception 'Test send not approved'; end if;
    select * into send_row from nudge_private.mailbox_pilot_sends where request_id=(p->>'request_id')::uuid;
    if found then
      if send_row.workspace_id<>target or send_row.provider<>provider_name or send_row.email<>c.email then raise exception 'Test send ID collision'; end if;
      return jsonb_build_object('submit',false,'state',send_row.state);
    end if;
    if exists(select 1 from public.agency_mail_suppressions where workspace_id=target and recipient_email=c.email)
      or exists(select 1 from public.agency_mail_schedule_settings where workspace_id=target and paused)
      then raise exception 'Mail suppression or pause blocks submission'; end if;
    if exists(select 1 from nudge_private.mailbox_pilot_sends where workspace_id=target and provider=provider_name
        and (state='uncertain' or approved_at>now_at-interval '24 hours')) then raise exception 'Test quota or uncertain send blocks submission'; end if;
    insert into nudge_private.mailbox_pilot_sends(request_id,workspace_id,provider,connection_id,email,owner_id,owner_epoch)
      values((p->>'request_id')::uuid,target,provider_name,c.id,c.email,aid,epoch);
    -- Commit uncertainty before any network submit. Never retry the ID.
    return jsonb_build_object('submit',true,'state','uncertain');
  elsif operation='accept_send' then
    update nudge_private.mailbox_pilot_sends set state='provider_accepted',accepted_at=now_at,provider_receipt=p->>'receipt'
      where workspace_id=target and provider=provider_name and connection_id=c.id and request_id=(p->>'request_id')::uuid and state='uncertain';
    if not found then raise exception 'Send reservation unavailable'; end if;
  elsif operation='commit_page' then
    if c.refresh_pending or jsonb_typeof(p->'cursor') is distinct from 'object' or jsonb_typeof(p->'events') is distinct from 'array'
      or jsonb_array_length(p->'events')>50 or p->>'baseline_ready' is null then raise exception 'Invalid sync page'; end if;
    for e in select value from jsonb_array_elements(p->'events') loop
      select * into send_row from nudge_private.mailbox_pilot_sends where workspace_id=target and provider=provider_name
        and email=c.email and request_id=(e->>'request_id')::uuid;
      if not found then continue; end if; -- no unsolicited mail records
      if (e->>'received_at')::timestamptz<send_row.approved_at-interval '5 minutes' or
        (e->>'received_at')::timestamptz>now_at+interval '5 minutes' then continue; end if;
      select request_id,received_at into old_request,old_received from nudge_private.mailbox_pilot_events where workspace_id=target and provider=provider_name
        and email=c.email and provider_message_id=e->>'provider_message_id';
      if found and (old_request<>send_row.request_id or old_received is distinct from (e->>'received_at')::timestamptz) then raise exception 'Provider event ID collision'; end if;
      insert into nudge_private.mailbox_pilot_events(workspace_id,provider,email,provider_message_id,request_id,received_at)
        values(target,provider_name,c.email,e->>'provider_message_id',send_row.request_id,(e->>'received_at')::timestamptz)
        on conflict do nothing;
      get diagnostics n = row_count; inserted_count:=inserted_count+n;
      update nudge_private.mailbox_pilot_sends set state='inbox_observed',observed_at=coalesce(observed_at,now_at) where request_id=send_row.request_id;
    end loop;
    update nudge_private.mailbox_pilot_connections set cursor=p->'cursor',baseline_ready=c.baseline_ready or (p->>'baseline_ready')::boolean,
      last_sync_at=now_at where id=c.id;
    return jsonb_build_object('inserted',inserted_count);
  else raise exception 'Unknown mailbox pilot operation'; end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function nudge_private.mailbox_pilot(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function nudge_private.mailbox_pilot(uuid,text,text,text,jsonb) to authenticated;
create function public.mailbox_pilot(workspace_id uuid,provider text,capability text,operation text,payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select nudge_private.mailbox_pilot(workspace_id,provider,capability,operation,payload);
$$;
revoke all on function public.mailbox_pilot(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mailbox_pilot(uuid,text,text,text,jsonb) to authenticated;

-- Paid recipe selection is an explicit owner action on a currently eligible
-- synthetic inbox message. The Member 3 reservation RPC separately checks the
-- durable UTC-month allowance. Saving the draft rechecks all context again.
create function nudge_private.inbox_model_recipe_allowed(target_message uuid, previous_version uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare m public.agency_inbox_messages%rowtype; prior uuid;
begin
  select * into m from public.agency_inbox_messages where id=target_message and nudge_private.mail_member(workspace_id,true);
  if not found then return false; end if;
  perform nudge_private.lock_mail_workspace(m.workspace_id);
  perform nudge_private.sequence_owner_epoch(m.workspace_id);
  if m.intent not in ('positive','negative') or nudge_private.inbox_context_count(m.id) is null then return false; end if;
  select id into prior from public.agency_inbox_response_drafts where workspace_id=m.workspace_id and message_id=m.id order by version desc limit 1;
  return prior is not distinct from previous_version;
end;
$$;
revoke all on function nudge_private.inbox_model_recipe_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function nudge_private.inbox_model_recipe_allowed(uuid,uuid) to authenticated;
create function public.inbox_model_recipe_allowed(message_id uuid,previous_id uuid)
returns boolean language sql security invoker set search_path='' as $$
  select nudge_private.inbox_model_recipe_allowed(message_id,previous_id);
$$;
revoke all on function public.inbox_model_recipe_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function public.inbox_model_recipe_allowed(uuid,uuid) to authenticated;

-- A provider attempt has its own immutable, idempotent reservation. Unknown
-- reserve/response outcomes consume the request ID and allowance; no retry or
-- refund. This supplements (does not fork) Member 3's monthly budget ledger.
create table nudge_private.inbox_model_recipe_reservations (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  request_id uuid not null,
  message_id uuid not null,
  previous_id uuid,
  owner_id uuid references auth.users(id) on delete set null,
  owner_epoch uuid not null,
  maximum_cost_microusd bigint not null check(maximum_cost_microusd>0),
  created_at timestamptz not null default now(),
  primary key(workspace_id,request_id),
  foreign key(workspace_id,message_id) references public.agency_inbox_messages(workspace_id,id) on delete cascade
);
alter table nudge_private.inbox_model_recipe_reservations enable row level security;
revoke all on nudge_private.inbox_model_recipe_reservations from public,anon,authenticated;
create function nudge_private.reserve_inbox_model_recipe(target_message uuid,previous_version uuid,request_key uuid,maximum_cost bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare m public.agency_inbox_messages%rowtype; epoch uuid;
begin
  if request_key is null or maximum_cost is null or maximum_cost<1 or maximum_cost>9007199254740991 then return false; end if;
  select * into m from public.agency_inbox_messages where id=target_message and nudge_private.mail_member(workspace_id,true);
  if not found then return false; end if;
  perform nudge_private.lock_mail_workspace(m.workspace_id);
  epoch:=nudge_private.sequence_owner_epoch(m.workspace_id);
  if not nudge_private.inbox_model_recipe_allowed(m.id,previous_version) or exists(
    select 1 from nudge_private.inbox_model_recipe_reservations where workspace_id=m.workspace_id and request_id=request_key) then return false; end if;
  if not nudge_private.reserve_ai_budget(m.workspace_id,maximum_cost) then return false; end if;
  insert into nudge_private.inbox_model_recipe_reservations(workspace_id,request_id,message_id,previous_id,owner_id,owner_epoch,maximum_cost_microusd)
    values(m.workspace_id,request_key,m.id,previous_version,auth.uid(),epoch,maximum_cost);
  return true;
end;
$$;
revoke all on function nudge_private.reserve_inbox_model_recipe(uuid,uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function nudge_private.reserve_inbox_model_recipe(uuid,uuid,uuid,bigint) to authenticated;
create function public.reserve_inbox_model_recipe(message_id uuid,previous_id uuid,request_id uuid,maximum_cost_microusd bigint)
returns boolean language sql security invoker set search_path='' as $$
  select nudge_private.reserve_inbox_model_recipe(message_id,previous_id,request_id,maximum_cost_microusd);
$$;
revoke all on function public.reserve_inbox_model_recipe(uuid,uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.reserve_inbox_model_recipe(uuid,uuid,uuid,bigint) to authenticated;
