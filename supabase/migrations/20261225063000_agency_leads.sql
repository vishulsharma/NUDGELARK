-- Tenant-scoped lead intake; provider records in this slice are mocks only.
create table public.agency_leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  company text not null check (char_length(btrim(company)) between 2 and 120),
  domain text not null check (char_length(domain) between 3 and 253 and domain = lower(btrim(domain))),
  service text not null check (char_length(btrim(service)) between 2 and 100),
  brief text check (brief is null or char_length(brief) <= 2000),
  contact_email text check (contact_email is null or
    (char_length(contact_email) <= 254 and contact_email = lower(btrim(contact_email)) and
     contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  source_kind text not null check (source_kind in ('agency_csv','licensed_provider_mock')),
  source_reference text not null check (char_length(btrim(source_reference)) between 3 and 500),
  license_ref text check (license_ref is null or char_length(btrim(license_ref)) between 3 and 500),
  permission_expires_at timestamptz not null,
  provider_record_id text check (provider_record_id is null or
    provider_record_id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  mock boolean generated always as (source_kind = 'licensed_provider_mock') stored,
  verification_status text not null default 'unknown'
    check (verification_status in ('valid','invalid','risky','unknown')),
  verification_checked_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (source_kind = 'agency_csv' or
    (provider_record_id is not null and license_ref is not null)),
  check (source_kind <> 'agency_csv' or
    (verification_status = 'unknown' and verification_checked_at is null)),
  check (source_kind <> 'licensed_provider_mock' or
    (domain like '%.example.test' and
     (contact_email is null or contact_email like '%@%.example.test'))),
  unique (workspace_id, id)
);
create unique index agency_leads_domain_dedupe
  on public.agency_leads(workspace_id,domain) where contact_email is null;
create unique index agency_leads_email_dedupe
  on public.agency_leads(workspace_id,contact_email) where contact_email is not null;
create unique index agency_leads_provider_dedupe
  on public.agency_leads(workspace_id,source_kind,provider_record_id)
  where provider_record_id is not null;
alter table public.agency_leads enable row level security;
revoke all on public.agency_leads from public, anon, authenticated;
grant select on public.agency_leads to authenticated;
grant insert (workspace_id,company,domain,service,brief,contact_email,
  source_kind,source_reference,license_ref,permission_expires_at,provider_record_id)
  on public.agency_leads to authenticated;
grant update (verification_status) on public.agency_leads to authenticated;

create policy agency_lead_member on public.agency_leads
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_leads.workspace_id
      and m.user_id = (select auth.uid()) and m.active
  ));
create policy agency_lead_editor_insert on public.agency_leads
  for insert to authenticated with check (created_by = (select auth.uid()) and exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_leads.workspace_id
      and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','editor')
  ));
create policy agency_lead_editor_update on public.agency_leads
  for update to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_leads.workspace_id
      and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','editor')
  )) with check (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_leads.workspace_id
      and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','editor')
  ));

create function nudge_private.check_agency_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.permission_expires_at <= now() then
      raise exception 'Lead source permission unavailable';
    end if;
  else
    if auth.uid() is null then raise exception 'Lead verifier missing'; end if;
    new.verification_checked_at := now();
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.check_agency_lead()
  from public, anon, authenticated;
create trigger agency_lead_check_insert before insert on public.agency_leads
  for each row execute function nudge_private.check_agency_lead();
create trigger agency_lead_check_verification before update of verification_status
  on public.agency_leads for each row execute function nudge_private.check_agency_lead();
