-- Aggregate customer ICP only; raw customer CSV rows are not stored here.
create function nudge_private.valid_icp_evidence(evidence jsonb, sample_size integer)
returns boolean language plpgsql immutable set search_path = '' as $$
declare dimension text; entries jsonb; item jsonb; total integer;
begin
  if evidence is null or sample_size is null or
     pg_catalog.length(evidence::text) > 32768 or
     pg_catalog.jsonb_typeof(evidence) <> 'object' or
     (select count(*) from pg_catalog.jsonb_object_keys(evidence)) <> 2 or
     evidence->'version' <> '1'::jsonb or
     pg_catalog.jsonb_typeof(evidence->'dimensions') <> 'object' or
     (select count(*) from pg_catalog.jsonb_object_keys(evidence->'dimensions')) <> 4 then
    return false;
  end if;
  foreach dimension in array array['industries','regions','services','size_bands'] loop
    entries := evidence->'dimensions'->dimension;
    if entries is null or pg_catalog.jsonb_typeof(entries) <> 'array' or
       pg_catalog.jsonb_array_length(entries) > 50 then return false; end if;
    total := 0;
    for item in select value from pg_catalog.jsonb_array_elements(entries) loop
      if pg_catalog.jsonb_typeof(item) <> 'object' or
         (select count(*) from pg_catalog.jsonb_object_keys(item)) <> 2 or
         pg_catalog.jsonb_typeof(item->'value') <> 'string' or
         pg_catalog.length(pg_catalog.btrim(item->>'value')) not between 1 and 100 or
         pg_catalog.jsonb_typeof(item->'count') <> 'number' or
         (item->>'count') !~ '^[1-9][0-9]*$' or
         pg_catalog.length(item->>'count') > 3 then return false; end if;
      total := total + (item->>'count')::integer;
    end loop;
    if total > sample_size then return false; end if;
  end loop;
  return true;
exception when others then return false;
end;
$$;
revoke all on function nudge_private.valid_icp_evidence(jsonb,integer)
  from public, anon, authenticated;
grant execute on function nudge_private.valid_icp_evidence(jsonb,integer)
  to authenticated;
create table public.agency_icps (
  workspace_id uuid primary key references public.agency_workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  industries text check (industries is null or char_length(industries) <= 500),
  regions text check (regions is null or char_length(regions) <= 500),
  services text check (services is null or char_length(services) <= 500),
  size_bands text check (size_bands is null or char_length(size_bands) <= 500),
  sample_size integer not null check (sample_size between 3 and 500),
  source_kind text not null default 'customer_csv' check (source_kind = 'customer_csv'),
  source_evidence jsonb not null check (
    nudge_private.valid_icp_evidence(source_evidence,sample_size)
  ),
  source_imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id) on delete set null
);
alter table public.agency_icps enable row level security;
revoke all on public.agency_icps from public, anon, authenticated;
grant select on public.agency_icps to authenticated;
grant insert (workspace_id,name,industries,regions,services,size_bands,
  sample_size,source_evidence) on public.agency_icps to authenticated;
grant update (name,industries,regions,services,size_bands,
  sample_size,source_evidence) on public.agency_icps to authenticated;

create policy agency_icp_member on public.agency_icps
  for select to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_icps.workspace_id
        and m.user_id = (select auth.uid()) and m.active)
  );
create policy agency_icp_editor_insert on public.agency_icps
  for insert to authenticated with check (
    updated_by = (select auth.uid()) and
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_icps.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner','editor'))
  );
create policy agency_icp_editor_update on public.agency_icps
  for update to authenticated using (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_icps.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner','editor'))
  ) with check (
    exists (select 1 from public.agency_memberships m
      where m.workspace_id = agency_icps.workspace_id
        and m.user_id = (select auth.uid()) and m.active
        and m.role in ('owner','editor'))
  );

create function nudge_private.touch_agency_icp()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'ICP actor missing'; end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' and (
    old.sample_size is distinct from new.sample_size or
    old.source_evidence is distinct from new.source_evidence) then
    new.source_imported_at := now();
  end if;
  return new;
end;
$$;
revoke all on function nudge_private.touch_agency_icp()
  from public, anon, authenticated;
create trigger agency_icp_touch_insert before insert on public.agency_icps
  for each row execute function nudge_private.touch_agency_icp();
create trigger agency_icp_touch_update before update of
  name,industries,regions,services,size_bands,sample_size,source_evidence
  on public.agency_icps
  for each row execute function nudge_private.touch_agency_icp();
