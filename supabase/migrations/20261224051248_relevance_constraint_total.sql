-- PostgreSQL CHECK accepts UNKNOWN. Make every relevance state evaluate to
-- a definite boolean, including privileged writes with NULL metadata.
alter table public.agency_opportunities
  drop constraint agency_opportunities_relevance_check;
alter table public.agency_opportunities
  add constraint agency_opportunities_relevance_check check (
    case
      when relevance is null then
        rejection_reason is null and rated_by is null and rated_at is null
      when relevance = 'relevant' then
        rejection_reason is null and rated_at is not null
      when relevance = 'not_relevant' then
        coalesce(rejection_reason in
          ('service_mismatch', 'budget_mismatch', 'customer_mismatch',
           'timing_mismatch', 'insufficient_information', 'other'), false)
        and rated_at is not null
      else false
    end
  );
