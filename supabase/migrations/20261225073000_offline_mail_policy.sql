-- Offline policy ledger only. There is no sender, provider token or sent state.
create table public.agency_mail_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  recipient_email text not null check (recipient_email = lower(btrim(recipient_email)) and
    recipient_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  approved_by uuid default auth.uid() references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  unique (workspace_id,id),
  foreign key (workspace_id,lead_id) references public.agency_leads(workspace_id,id) on delete cascade
);
create table public.agency_mail_suppressions (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  recipient_email text not null check (recipient_email = lower(btrim(recipient_email))),
  reason text not null check (reason in ('unsubscribe','opt_out','manual','bounce')),
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id,recipient_email)
);
create table public.agency_mail_replies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  sender_email text not null check (sender_email = lower(btrim(sender_email))),
  external_message_id text not null check (char_length(btrim(external_message_id)) between 3 and 200),
  received_at timestamptz not null,
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (workspace_id,external_message_id),
  foreign key (workspace_id,lead_id) references public.agency_leads(workspace_id,id) on delete cascade
);
create table public.agency_mail_outbox (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  approval_id uuid not null,
  state text not null default 'held' check (state = 'held'),
  queued_by uuid default auth.uid() references auth.users(id) on delete set null,
  queued_at timestamptz not null default now(),
  unique (workspace_id,approval_id),
  foreign key (workspace_id,approval_id)
    references public.agency_mail_approvals(workspace_id,id) on delete cascade
);

create function nudge_private.check_mail_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.agency_leads l
      where l.workspace_id = new.workspace_id and l.id = new.lead_id
        and l.contact_email = new.recipient_email) then
    raise exception 'Approval recipient must match the lead';
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_mail_approval() from public,anon,authenticated;
create trigger mail_approval_recipient before insert on public.agency_mail_approvals
  for each row execute function nudge_private.check_mail_approval();

alter table public.agency_mail_approvals enable row level security;
alter table public.agency_mail_suppressions enable row level security;
alter table public.agency_mail_replies enable row level security;
alter table public.agency_mail_outbox enable row level security;
revoke all on public.agency_mail_approvals,public.agency_mail_suppressions,
  public.agency_mail_replies,public.agency_mail_outbox from public,anon,authenticated;
grant select on public.agency_mail_approvals,public.agency_mail_suppressions,
  public.agency_mail_replies,public.agency_mail_outbox to authenticated;
grant insert (workspace_id,lead_id,recipient_email,subject,body)
  on public.agency_mail_approvals to authenticated;
grant insert (workspace_id,recipient_email,reason)
  on public.agency_mail_suppressions to authenticated;
grant insert (workspace_id,lead_id,sender_email,external_message_id,received_at)
  on public.agency_mail_replies to authenticated;

create function nudge_private.mail_member(workspace uuid, writing boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.agency_memberships m
    where m.workspace_id = workspace and m.user_id = auth.uid() and m.active
      and (not writing or m.role in ('owner','editor')));
$$;
revoke all on function nudge_private.mail_member(uuid,boolean) from public,anon,authenticated;
grant execute on function nudge_private.mail_member(uuid,boolean) to authenticated;
create policy mail_approvals_read on public.agency_mail_approvals for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy mail_approvals_write on public.agency_mail_approvals for insert to authenticated
  with check (approved_by = auth.uid() and nudge_private.mail_member(workspace_id,true));
create policy mail_suppressions_read on public.agency_mail_suppressions for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy mail_suppressions_write on public.agency_mail_suppressions for insert to authenticated
  with check (recorded_by = auth.uid() and nudge_private.mail_member(workspace_id,true));
create policy mail_replies_read on public.agency_mail_replies for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));
create policy mail_replies_write on public.agency_mail_replies for insert to authenticated
  with check (recorded_by = auth.uid() and nudge_private.mail_member(workspace_id,true));
create policy mail_outbox_read on public.agency_mail_outbox for select to authenticated
  using (nudge_private.mail_member(workspace_id,false));

-- Queue is idempotent and deliberately cannot dispatch. Recheck active role,
-- exact approval recipient, suppression and any reply when recording a hold.
create function nudge_private.hold_approved_mail(target_approval uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.agency_mail_approvals%rowtype; held uuid;
begin
  select * into a from public.agency_mail_approvals where id = target_approval;
  if not found or not nudge_private.mail_member(a.workspace_id,true) then
    raise exception 'Mail approval unavailable'; end if;
  if exists (select 1 from public.agency_mail_suppressions s
      where s.workspace_id = a.workspace_id and s.recipient_email = a.recipient_email)
     or exists (select 1 from public.agency_mail_replies r
      where r.workspace_id = a.workspace_id and r.lead_id = a.lead_id) then
    raise exception 'Mail contact is paused'; end if;
  insert into public.agency_mail_outbox(workspace_id,approval_id,queued_by)
    values (a.workspace_id,a.id,auth.uid())
    on conflict (workspace_id,approval_id) do nothing returning id into held;
  if held is null then
    select id into held from public.agency_mail_outbox
      where workspace_id = a.workspace_id and approval_id = a.id;
  end if;
  return held;
end;
$$;
revoke all on function nudge_private.hold_approved_mail(uuid) from public,anon,authenticated;
grant execute on function nudge_private.hold_approved_mail(uuid) to authenticated;
create function public.hold_approved_mail(approval_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.hold_approved_mail(approval_id);
$$;
revoke all on function public.hold_approved_mail(uuid) from public,anon,authenticated;
grant execute on function public.hold_approved_mail(uuid) to authenticated;
