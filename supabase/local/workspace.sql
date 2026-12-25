-- Apply under the migration owner. No anonymous access or client-managed roles.
create schema nudge;
revoke all on schema nudge from public;
grant usage on schema nudge to authenticated;
create table nudge.workspaces(id uuid primary key, name text not null);
create table nudge.memberships(
 workspace_id uuid references nudge.workspaces on delete cascade,
 user_id uuid references auth.users on delete cascade,
 permission text not null check(permission in ('editor','viewer')),
 active boolean not null default true,
 primary key(workspace_id,user_id)
);
create table nudge.shortlist(
 workspace_id uuid not null references nudge.workspaces on delete cascade,
 lead_id text not null check(lead_id ~ '^SIG-[0-9]{3}$'),
 primary key(workspace_id,lead_id)
);
create table nudge.audit(
 workspace_id uuid not null references nudge.workspaces on delete cascade,
 actor uuid not null, action text not null, lead_id text not null,
 recorded_at timestamptz not null default clock_timestamp()
);
alter table nudge.memberships enable row level security;
alter table nudge.workspaces enable row level security;
alter table nudge.shortlist enable row level security;
alter table nudge.audit enable row level security;
grant select on nudge.memberships,nudge.workspaces,nudge.shortlist,nudge.audit to authenticated;
grant insert,delete on nudge.shortlist to authenticated;
create policy self on nudge.memberships for select to authenticated using(active and user_id=(select auth.uid()));
create policy joined on nudge.workspaces for select to authenticated using(id in (select workspace_id from nudge.memberships));
create policy visible on nudge.shortlist for select to authenticated using(workspace_id in (select workspace_id from nudge.memberships));
create policy added on nudge.shortlist for insert to authenticated with check(workspace_id in (select workspace_id from nudge.memberships where permission='editor'));
create policy removed on nudge.shortlist for delete to authenticated using(workspace_id in (select workspace_id from nudge.memberships where permission='editor'));
create policy history on nudge.audit for select to authenticated using(workspace_id in (select workspace_id from nudge.memberships));
create function nudge.log_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into nudge.audit(workspace_id,actor,action,lead_id)
 values(coalesce(new.workspace_id,old.workspace_id),auth.uid(),tg_op,coalesce(new.lead_id,old.lead_id));
 return null;
end $$;
revoke all on function nudge.log_change() from public;
create trigger record_change after insert or delete on nudge.shortlist for each row execute function nudge.log_change();
