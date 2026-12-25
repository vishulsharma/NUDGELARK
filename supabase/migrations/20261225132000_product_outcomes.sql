-- A single statement gives the snapshot one read timestamp. Use caller RLS for
-- all tables and the existing current-review view. No tenant ID is accepted.
-- An account without exactly one active workspace gets NULL, never a zero row.
create function public.product_outcomes()
returns jsonb language sql stable security invoker set search_path = ''
return (
  with membership as (
    select workspace_id, count(*) over () as memberships
    from public.agency_memberships
    where active and user_id = (select auth.uid())
  ), cohort as (
    select l.workspace_id, l.id, r.status, d.stage,
      exists (
        select 1 from public.agency_current_drafts v
        where v.workspace_id = l.workspace_id and v.lead_id = l.id
          and not v.mock and v.review_is_current
      ) as approved
    from membership m
    join public.agency_leads l on l.workspace_id = m.workspace_id
    left join public.agency_lead_reviews r
      on r.workspace_id = l.workspace_id and r.lead_id = l.id
    left join public.agency_deals d
      on d.workspace_id = l.workspace_id and d.lead_id = l.id
    where m.memberships = 1 and l.source_kind = 'agency_csv'
      and not l.mock and l.permission_expires_at > now()
  ), by_signal as (
    -- One lead may have several signal types, or repeated evidence of one type.
    select s.signal_kind as kind, count(distinct c.id) as leads,
      count(distinct c.id) filter (where c.status = 'qualified') as qualified,
      count(distinct c.id) filter (where c.stage = 'won') as won
    from cohort c
    join public.agency_signals s on s.workspace_id = c.workspace_id and s.lead_id = c.id
    where not s.mock and s.observed_at <= now() and s.expires_at > now()
      and s.permission_expires_at > now()
    group by s.signal_kind
  )
  select jsonb_build_object(
    'imported', count(*),
    'qualified', count(*) filter (where status = 'qualified'),
    'archived', count(*) filter (where status = 'archived'),
    'approved', count(*) filter (where approved),
    'crm', count(stage),
    'won', count(*) filter (where stage = 'won'),
    'signals', coalesce((select jsonb_agg(by_signal order by kind) from by_signal), '[]'::jsonb)
  )
  from cohort
  having exists (select 1 from membership where memberships = 1)
);
revoke all on function public.product_outcomes() from public, anon, authenticated;
grant execute on function public.product_outcomes() to authenticated;
