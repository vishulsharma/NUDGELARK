-- A removed team member must not erase shared opportunity records.
-- Insert policy still requires created_by = auth.uid(); only deletion can clear it.
alter table public.agency_opportunities
  alter column created_by drop not null;
alter table public.agency_opportunities
  drop constraint agency_opportunities_created_by_fkey;
alter table public.agency_opportunities
  add constraint agency_opportunities_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;
