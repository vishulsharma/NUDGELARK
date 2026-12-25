-- Member 3: explicit review and CRM handoff for imported leads, plus immutable
-- content-only draft versions. No mail credentials, delivery or provider calls.
create table public.agency_lead_reviews (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  status text not null check (status in ('new','reviewing','qualified','archived')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz not null default now(),
  primary key (workspace_id,lead_id),
  foreign key (workspace_id,lead_id)
    references public.agency_leads(workspace_id,id) on delete cascade
);

-- Preserve the earlier opportunity handoff and its unique key. Each deal is
-- linked to exactly one source, either an opportunity or an imported lead.
alter table public.agency_deals alter column opportunity_id drop not null;
alter table public.agency_deals add column lead_id uuid;
alter table public.agency_deals
  add constraint agency_deal_one_source check (
    (opportunity_id is null) <> (lead_id is null)),
  add constraint agency_deal_lead_unique unique (workspace_id,lead_id),
  add constraint agency_deal_lead_fk foreign key (workspace_id,lead_id)
    references public.agency_leads(workspace_id,id) on delete cascade;

create table public.agency_draft_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  lead_id uuid not null,
  channel text not null check (channel in ('email','linkedin','x')),
  version integer not null check (version between 1 and 100),
  style text not null check (style in ('standard','concise')),
  recipient_email text,
  recipient_label text not null,
  verification_status text not null check (verification_status in ('valid','invalid','risky','unknown')),
  subject text,
  body text not null check (char_length(body) between 1 and 1000),
  evidence jsonb not null check (jsonb_typeof(evidence) = 'array'),
  permission_expires_at timestamptz not null,
  mock boolean not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,lead_id,channel,version),
  foreign key (workspace_id,lead_id)
    references public.agency_leads(workspace_id,id) on delete cascade,
  check ((channel = 'email' and subject is not null and char_length(subject) between 1 and 200)
    or (channel <> 'email' and subject is null and recipient_email is null)),
  check (channel <> 'x' or char_length(body) <= 280)
);

-- Approval here means a human reviewed this precise content/recipient version.
-- It is not permission to send. A sender is not yet bound; the delivery team
-- must obtain separate dispatch approval, verify freshness/suppression/roles,
-- reject mocks and bind the sender, recipient, channel, subject and body.
create table public.agency_draft_reviews (
  workspace_id uuid not null references public.agency_workspaces(id) on delete cascade,
  draft_version_id uuid not null,
  decision text not null check (decision in ('approved','rejected')),
  review_scope text not null default 'content_only' check (review_scope = 'content_only'),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (workspace_id,draft_version_id),
  foreign key (workspace_id,draft_version_id)
    references public.agency_draft_versions(workspace_id,id) on delete cascade,
  check ((decision = 'approved' and expires_at is not null and expires_at > reviewed_at)
    or (decision = 'rejected' and expires_at is null))
);

alter table public.agency_lead_reviews enable row level security;
alter table public.agency_draft_versions enable row level security;
alter table public.agency_draft_reviews enable row level security;
revoke all on public.agency_lead_reviews,public.agency_draft_versions,public.agency_draft_reviews
  from public,anon,authenticated;
grant select on public.agency_lead_reviews,public.agency_draft_versions,public.agency_draft_reviews
  to authenticated;

create policy agency_lead_review_member on public.agency_lead_reviews
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_lead_reviews.workspace_id
      and m.user_id = (select auth.uid()) and m.active
  ));
create policy agency_draft_version_member on public.agency_draft_versions
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_draft_versions.workspace_id
      and m.user_id = (select auth.uid()) and m.active
  ));
create policy agency_draft_review_member on public.agency_draft_reviews
  for select to authenticated using (exists (
    select 1 from public.agency_memberships m where m.workspace_id = agency_draft_reviews.workspace_id
      and m.user_id = (select auth.uid()) and m.active
  ));

-- A content approval is current only for an active reviewer, the latest
-- version and the still-qualified lead under live source permission. This
-- helper checks current tenant membership before reporting even this boolean.
-- It is not a dispatch gate or a mail approval.
create function nudge_private.draft_content_review_current(target_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agency_draft_versions v
    join public.agency_draft_reviews r on r.workspace_id = v.workspace_id and r.draft_version_id = v.id
    join public.agency_leads l on l.workspace_id = v.workspace_id and l.id = v.lead_id
    join public.agency_lead_reviews q on q.workspace_id = v.workspace_id and q.lead_id = v.lead_id
    where v.id = target_version and r.decision = 'approved' and r.expires_at > now()
      and v.permission_expires_at > now() and l.permission_expires_at > now()
      and q.status = 'qualified' and q.reviewed_at <= r.reviewed_at
      and exists(select 1 from public.agency_memberships m
        where m.workspace_id = v.workspace_id and m.user_id = auth.uid() and m.active)
      and exists(select 1 from public.agency_memberships m
        where m.workspace_id = v.workspace_id and m.user_id = r.reviewed_by and m.active and m.role = 'owner')
      and not exists(select 1 from public.agency_draft_versions newer
        where newer.workspace_id = v.workspace_id and newer.lead_id = v.lead_id
          and newer.channel = v.channel and newer.version > v.version)
  );
$$;
revoke all on function nudge_private.draft_content_review_current(uuid) from public,anon,authenticated;
grant execute on function nudge_private.draft_content_review_current(uuid) to authenticated;

-- Current versions are a security-invoker view so underlying tenant RLS
-- applies to both the draft and its optional content decision.
create view public.agency_current_drafts with (security_invoker = true) as
  select distinct on (v.workspace_id,v.lead_id,v.channel)
    v.*, r.decision as review_decision, r.review_scope, r.reviewed_by,
    r.reviewed_at, r.expires_at as review_expires_at,
    nudge_private.draft_content_review_current(v.id) as review_is_current
  from public.agency_draft_versions v
  left join public.agency_draft_reviews r
    on r.workspace_id = v.workspace_id and r.draft_version_id = v.id
  order by v.workspace_id,v.lead_id,v.channel,v.version desc;
revoke all on public.agency_current_drafts from public,anon,authenticated;
grant select on public.agency_current_drafts to authenticated;

alter table public.agency_audit_events drop constraint agency_audit_events_action_check;
alter table public.agency_audit_events add constraint agency_audit_events_action_check
  check (action in ('workspace.created','profile.updated','opportunity.created',
    'opportunity.reviewed','opportunity.rated','source.registered','source.updated',
    'deal.created','deal.stage_changed','lead.reviewed','draft.created','draft.reviewed'));

-- Private role lookup for the RPCs. A client cannot supply workspace or actor.
create function nudge_private.crm_membership_role(target_workspace uuid)
returns text language sql volatile security definer set search_path = '' as $$
  -- Hold the actor's membership row while mutating, so a concurrent role
  -- change cannot race an already-authorized mutation to commit.
  select m.role from public.agency_memberships m
    where m.workspace_id = target_workspace and m.user_id = auth.uid() and m.active for share;
$$;
revoke all on function nudge_private.crm_membership_role(uuid) from public,anon,authenticated;

create function nudge_private.set_imported_lead_review(target_lead uuid, target_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.agency_leads%rowtype;
  prior text;
  actor uuid := auth.uid();
begin
  if actor is null or target_status is null or
    target_status not in ('new','reviewing','qualified','archived') then
    raise exception 'Lead review unavailable';
  end if;
  -- Serializes review, handoff and draft creation for a single lead.
  select * into l from public.agency_leads x where x.id = target_lead
    and nudge_private.crm_membership_role(x.workspace_id) in ('owner','editor') for update;
  if not found then raise exception 'Lead review unavailable'; end if;
  if target_status = 'qualified' and l.permission_expires_at <= now() then
    raise exception 'Lead permission expired';
  end if;
  select status into prior from public.agency_lead_reviews
    where workspace_id = l.workspace_id and lead_id = l.id;
  if coalesce(prior,'new') = target_status then return l.id; end if;
  insert into public.agency_lead_reviews(workspace_id,lead_id,status,reviewed_by)
    values (l.workspace_id,l.id,target_status,actor)
    on conflict (workspace_id,lead_id) do update set
      status = excluded.status, reviewed_by = excluded.reviewed_by, reviewed_at = now();
  insert into public.agency_audit_events(workspace_id,actor_id,action,resource_id,previous_status,next_status)
    values(l.workspace_id,actor,'lead.reviewed',l.id,coalesce(prior,'new'),target_status);
  return l.id;
end;
$$;
revoke all on function nudge_private.set_imported_lead_review(uuid,text) from public,anon,authenticated;
grant execute on function nudge_private.set_imported_lead_review(uuid,text) to authenticated;
create function public.set_imported_lead_review(lead_id uuid,status text)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.set_imported_lead_review(lead_id,status);
$$;
revoke all on function public.set_imported_lead_review(uuid,text) from public,anon,authenticated;
grant execute on function public.set_imported_lead_review(uuid,text) to authenticated;

create function nudge_private.create_deal_from_lead(target_lead uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.agency_leads%rowtype;
  deal uuid;
  actor uuid := auth.uid();
begin
  select * into l from public.agency_leads x where x.id = target_lead
    and nudge_private.crm_membership_role(x.workspace_id) in ('owner','editor') for update;
  if actor is null or not found then raise exception 'Lead handoff unavailable'; end if;
  select id into deal from public.agency_deals
    where workspace_id = l.workspace_id and lead_id = l.id;
  if found then return deal; end if;
  if l.mock or l.permission_expires_at <= now() or not exists (
    select 1 from public.agency_lead_reviews r
    where r.workspace_id = l.workspace_id and r.lead_id = l.id and r.status = 'qualified'
  ) then raise exception 'Lead handoff unavailable'; end if;
  insert into public.agency_deals(workspace_id,lead_id,created_by)
    values (l.workspace_id,l.id,actor) returning id into deal;
  return deal;
end;
$$;
revoke all on function nudge_private.create_deal_from_lead(uuid) from public,anon,authenticated;
grant execute on function nudge_private.create_deal_from_lead(uuid) to authenticated;
create function public.create_deal_from_lead(lead_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.create_deal_from_lead(lead_id);
$$;
revoke all on function public.create_deal_from_lead(uuid) from public,anon,authenticated;
grant execute on function public.create_deal_from_lead(uuid) to authenticated;

-- Fixed template drafts deliberately use only two authorized lead fields.
-- The RPC accepts no prose, externally supplied citations or recipient address.
-- Source data is interpolated as literal plain text; nothing executes it.
create function nudge_private.create_lead_draft(target_lead uuid,target_channel text,target_style text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.agency_leads%rowtype;
  actor uuid := auth.uid();
  draft_id uuid;
  draft_version integer;
  company_text text;
  service_text text;
  draft_subject text;
  draft_body text;
begin
  if actor is null or target_channel is null or target_channel not in ('email','linkedin','x')
    or target_style is null or target_style not in ('standard','concise') then
    raise exception 'Draft unavailable';
  end if;
  select * into l from public.agency_leads x where x.id = target_lead
    and nudge_private.crm_membership_role(x.workspace_id) in ('owner','editor') for update;
  if not found or l.permission_expires_at <= now() or not exists (
    select 1 from public.agency_lead_reviews r
    where r.workspace_id = l.workspace_id and r.lead_id = l.id and r.status = 'qualified'
  ) then raise exception 'Draft unavailable'; end if;
  select coalesce(max(v.version),0)+1 into draft_version
    from public.agency_draft_versions v
    where v.workspace_id = l.workspace_id and v.lead_id = l.id and v.channel = target_channel;
  if draft_version > 100 then raise exception 'Draft version limit reached'; end if;

  company_text := btrim(regexp_replace(l.company,'[[:space:][:cntrl:]]+',' ','g'));
  service_text := btrim(regexp_replace(l.service,'[[:space:][:cntrl:]]+',' ','g'));
  if company_text = '' or service_text = '' then raise exception 'Draft evidence unavailable'; end if;
  if target_channel = 'email' then
    draft_subject := case when target_style = 'standard' then 'A conversation about ' else 'Regarding ' end || service_text;
    draft_body := 'Hello ' || company_text || E' team,\n\nWould you be open to a brief conversation about ' ||
      service_text || '?' ||
      case when target_style = 'standard' then ' If this is relevant, I would be happy to share more details.' else '' end ||
      E'\n\nBest regards';
  elsif target_channel = 'linkedin' then
    draft_body := 'Hi ' || company_text || ' team, would you be open to a brief conversation about ' ||
      service_text || '?' ||
      case when target_style = 'standard' then ' Happy to share details if useful.' else '' end;
  else
    draft_body := 'Hi ' || company_text || ' team, ' ||
      case when target_style = 'standard' then 'are you open to discussing ' else 'open to discussing ' end ||
      service_text || '?';
  end if;

  insert into public.agency_draft_versions(
    workspace_id,lead_id,channel,version,style,recipient_email,recipient_label,
    verification_status,subject,body,evidence,permission_expires_at,mock,created_by)
  values (l.workspace_id,l.id,target_channel,draft_version,target_style,
    case when target_channel = 'email' then l.contact_email else null end,
    company_text,l.verification_status,draft_subject,draft_body,
    jsonb_build_array(
      jsonb_build_object('id','lead:'||l.id::text||':company','label','Company',
        'text',company_text,'source_reference',l.source_reference,'mock',l.mock),
      jsonb_build_object('id','lead:'||l.id::text||':service','label','Service',
        'text',service_text,'source_reference',l.source_reference,'mock',l.mock)
    ),l.permission_expires_at,l.mock,actor) returning id into draft_id;
  insert into public.agency_audit_events(workspace_id,actor_id,action,resource_id,next_status)
    values(l.workspace_id,actor,'draft.created',draft_id,'proposal');
  return draft_id;
end;
$$;
revoke all on function nudge_private.create_lead_draft(uuid,text,text) from public,anon,authenticated;
grant execute on function nudge_private.create_lead_draft(uuid,text,text) to authenticated;
create function public.create_lead_draft(lead_id uuid,channel text,style text)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.create_lead_draft(lead_id,channel,style);
$$;
revoke all on function public.create_lead_draft(uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_lead_draft(uuid,text,text) to authenticated;

create function nudge_private.review_lead_draft(target_version uuid,target_decision text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v public.agency_draft_versions%rowtype;
  l public.agency_leads%rowtype;
  actor uuid := auth.uid();
  prior text;
  approval_expires timestamptz;
begin
  if actor is null or target_decision is null or target_decision not in ('approved','rejected') then
    raise exception 'Draft review unavailable';
  end if;
  select d.* into v from public.agency_draft_versions d where d.id = target_version
    and nudge_private.crm_membership_role(d.workspace_id) = 'owner';
  if not found then raise exception 'Draft review unavailable'; end if;
  -- Lock the same lead as create_lead_draft to serialize supersession/review.
  select * into l from public.agency_leads x where x.workspace_id = v.workspace_id
    and x.id = v.lead_id and nudge_private.crm_membership_role(x.workspace_id) = 'owner' for update;
  if not found or exists (select 1 from public.agency_draft_versions d
      where d.workspace_id = v.workspace_id and d.lead_id = v.lead_id
      and d.channel = v.channel and d.version > v.version) then
    raise exception 'Draft version is no longer current';
  end if;
  if target_decision = 'approved' then
    approval_expires := least(now() + interval '7 days',v.permission_expires_at,l.permission_expires_at);
    if approval_expires <= now() or not exists (
      select 1 from public.agency_lead_reviews r
      where r.workspace_id = l.workspace_id and r.lead_id = l.id and r.status = 'qualified'
    ) then raise exception 'Draft evidence or qualification unavailable'; end if;
  end if;
  select r.decision into prior from public.agency_draft_reviews r
    where r.workspace_id = v.workspace_id and r.draft_version_id = v.id;
  if found then
    if prior = target_decision then
      if prior = 'approved' and not nudge_private.draft_content_review_current(v.id) then
        raise exception 'Create a new draft version for a fresh content review';
      end if;
      return v.id;
    end if;
    raise exception 'Create a new draft version for a different decision';
  end if;
  insert into public.agency_draft_reviews(workspace_id,draft_version_id,decision,reviewed_by,expires_at)
    values(v.workspace_id,v.id,target_decision,actor,approval_expires);
  insert into public.agency_audit_events(workspace_id,actor_id,action,resource_id,next_status)
    values(v.workspace_id,actor,'draft.reviewed',v.id,target_decision);
  return v.id;
end;
$$;
revoke all on function nudge_private.review_lead_draft(uuid,text) from public,anon,authenticated;
grant execute on function nudge_private.review_lead_draft(uuid,text) to authenticated;
create function public.review_lead_draft(draft_version_id uuid,decision text)
returns uuid language sql security invoker set search_path = '' as $$
  select nudge_private.review_lead_draft(draft_version_id,decision);
$$;
revoke all on function public.review_lead_draft(uuid,text) from public,anon,authenticated;
grant execute on function public.review_lead_draft(uuid,text) to authenticated;
