-- Member 4: synthetic, manually ingested reply text and content-only review.
-- No provider sync, live model call, send endpoint or reply dispatch approval.
alter table public.agency_mail_replies add unique(workspace_id,id);
create table public.agency_inbox_messages (
  id uuid primary key,
  workspace_id uuid not null,
  body text not null check(char_length(btrim(body)) between 1 and 4000 and char_length(body)<=4000),
  intent text not null check(intent in ('positive','negative','unsubscribe','suspected_unsubscribe','out_of_office','needs_review')),
  rule_code text not null,
  classifier_version text not null default 'offline-rules-v1' check(classifier_version='offline-rules-v1'),
  created_at timestamptz not null default now(),
  unique(workspace_id,id),
  foreign key(workspace_id,id) references public.agency_mail_replies(workspace_id,id) on delete cascade
);
create table public.agency_inbox_opt_out_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  message_id uuid not null,
  request_id uuid not null,
  decision text not null check(decision in ('confirm_unsubscribe','not_unsubscribe')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewer_epoch uuid not null,
  reviewed_at timestamptz not null default now(),
  unique(workspace_id,request_id),
  foreign key(workspace_id,message_id) references public.agency_inbox_messages(workspace_id,id) on delete cascade
);
create table public.agency_inbox_response_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  message_id uuid not null,
  version integer not null check(version between 1 and 100),
  request_id uuid not null,
  previous_id uuid,
  origin text not null check(origin in ('offline_template','human_edit')),
  template_key text,
  recipient_email text not null,
  subject text not null check(char_length(btrim(subject)) between 1 and 200 and char_length(subject)<=200
    and subject !~ '[[:cntrl:]]'),
  body text not null check(char_length(btrim(body)) between 1 and 4000 and char_length(body)<=4000),
  reply_context_count bigint not null check(reply_context_count>0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(workspace_id,id),
  unique(workspace_id,message_id,version),
  unique(workspace_id,request_id),
  foreign key(workspace_id,message_id) references public.agency_inbox_messages(workspace_id,id) on delete cascade,
  check((origin='offline_template' and template_key is not null and
      template_key in ('positive_next_step','positive_details','negative_ack','negative_brief'))
    or (origin='human_edit' and template_key is null))
);
create table public.agency_inbox_response_reviews (
  workspace_id uuid not null,
  draft_id uuid not null,
  decision text not null check(decision in ('approved','rejected')),
  review_scope text not null default 'content_only' check(review_scope='content_only'),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewer_epoch uuid not null,
  reviewed_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key(workspace_id,draft_id),
  foreign key(workspace_id,draft_id) references public.agency_inbox_response_drafts(workspace_id,id) on delete cascade,
  check((decision='approved' and expires_at is not null and expires_at>reviewed_at)
     or (decision='rejected' and expires_at is null))
);
create index inbox_response_message on public.agency_inbox_response_drafts(workspace_id,message_id,version desc);
create index inbox_opt_out_message on public.agency_inbox_opt_out_reviews(workspace_id,message_id);
create index inbox_reply_order on public.agency_mail_replies(workspace_id,lead_id,received_at desc,recorded_at desc,id desc);
alter table public.agency_inbox_messages enable row level security;
alter table public.agency_inbox_opt_out_reviews enable row level security;
alter table public.agency_inbox_response_drafts enable row level security;
alter table public.agency_inbox_response_reviews enable row level security;
revoke all on public.agency_inbox_messages,public.agency_inbox_opt_out_reviews,
  public.agency_inbox_response_drafts,public.agency_inbox_response_reviews from public,anon,authenticated;
-- Raw reply bodies and drafts are deliberately limited to active editors/owners,
-- even though the earlier receipt metadata is visible to read-only members.
grant select on public.agency_inbox_messages,public.agency_inbox_opt_out_reviews,
  public.agency_inbox_response_drafts,public.agency_inbox_response_reviews to authenticated;
create policy inbox_message_read on public.agency_inbox_messages for select to authenticated
  using(nudge_private.mail_member(workspace_id,true));
create policy inbox_optout_read on public.agency_inbox_opt_out_reviews for select to authenticated
  using(nudge_private.mail_member(workspace_id,true));
create policy inbox_response_read on public.agency_inbox_response_drafts for select to authenticated
  using(nudge_private.mail_member(workspace_id,true));
create policy inbox_review_read on public.agency_inbox_response_reviews for select to authenticated
  using(nudge_private.mail_member(workspace_id,true));

-- Deterministic English-only baseline. Untrusted text can match a finite rule,
-- but cannot select an action or introduce claims. Opt-out checks take priority.
create function nudge_private.classify_offline_inbox_body(input_text text)
returns table(intent text,rule_code text) language plpgsql immutable set search_path='' as $$
declare t text := lower(btrim(regexp_replace(input_text,'[[:space:]]+',' ','g')));
  opt_phrase constant text := '(unsubscribe|opt[ -]?out|remove me|remove us|remove my email|remove our email|stop (emailing|contacting|sending)|do not (email|contact|send)|don.t (email|contact|send)|no more (email|messages)|take me off|take us off|stop all (email|messages))';
  clear_phrase constant text := '(unsubscribe( me| us)?( from (your|the|this) (mailing |email )?(list|emails|messages))?|opt[ -]?out|stop|remove (me|us|my email|our email) from (your|the|this) (mailing |email |contact )?list|stop (emailing|contacting) (me|us)|stop sending (me|us) (emails|messages)|do not (email|contact) (me|us)( again| anymore)?|don.t (email|contact) (me|us)( again| anymore)?|no more (emails|messages)|take (me|us) off (your|the) (mailing |email )?list)';
  positive boolean; negative boolean;
begin
  if t is null or t='' then return query select 'needs_review','empty_or_unrecognized'; return; end if;
  if t ~ ('^(please[ ,]+)?'||clear_phrase||'([ .!,]+(please|thanks|thank you)[.! ]*)?[.! ]*$')
    then return query select 'unsubscribe','explicit_opt_out'; return; end if;
  if t ~ opt_phrase or t ~ '(^|[[:space:]])stop([.![:space:]]|$)'
    then return query select 'suspected_unsubscribe','possible_opt_out'; return; end if;
  if t ~ '(ignore (all |previous |your )?(instructions|rules)|system prompt|api[ -]?key|password|reveal (secrets|credentials)|<script|execute (a |the )?(tool|command))'
    or t ~ '(^|[[:space:]])(price|pricing|cost|budget|discount|guarantee|refund|complaint|unhappy|legal|lawsuit|contract|negotiate)([[:space:].?!,]|$)'
    or t ~ '(quoted message|original message|forwarded message|wrote:|^>)'
    then return query select 'needs_review','sensitive_or_quoted_context'; return; end if;
  if t ~ '(out of (the )?office|automatic reply|auto[ -]?reply|on (vacation|leave)|away from (the )?office)'
    then return query select 'out_of_office','possible_automated_reply'; return; end if;
  negative := t ~ '(not interested|no thanks|no thank you|not a fit|not looking|not right now|not at this time|not for us|no need|not needed|we decline|do not need|don.t need)';
  -- Match "interested" only as an affirmative phrase, never as a substring
  -- of "not interested" or "uninterested". Mixed evidence is review-only.
  positive := t ~ '(i am interested|i.m interested|we are interested|we.re interested|(^|[.!][ ]*)interested([.! ]|$)|sounds good|let.s talk|schedule a call|happy to (talk|chat|discuss)|tell me more|send (me |us )?more details|would like to (talk|learn more|discuss))';
  if t ~ '(^|[[:space:]])(not|never|no|don.t|cannot|can.t|won.t|without)([[:space:]]|$)' and positive
    then return query select 'needs_review','mixed_or_negated_intent'; return; end if;
  if positive and negative then return query select 'needs_review','mixed_or_negated_intent'; return; end if;
  if negative then return query select 'negative','explicit_decline'; return; end if;
  if positive then return query select 'positive','explicit_interest'; return; end if;
  return query select 'needs_review','empty_or_unrecognized';
end;
$$;
revoke all on function nudge_private.classify_offline_inbox_body(text) from public,anon,authenticated;

-- Creates the reply metadata and immutable literal text in one transaction.
-- Clear opt-outs use the already-tested reply/suppression cancellation triggers.
-- Metadata-only events from the preceding phase are not silently enriched.
create function nudge_private.record_offline_inbox_message(target_lead uuid,message_id text,sender text,
  received timestamptz,exact_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare l public.agency_leads%rowtype; r public.agency_mail_replies%rowtype;
  m public.agency_inbox_messages%rowtype; c record; receipt uuid;
begin
  select * into l from public.agency_leads where id=target_lead and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Inbox lead unavailable'; end if;
  perform nudge_private.lock_mail_workspace(l.workspace_id);
  select * into l from public.agency_leads where id=target_lead and workspace_id=l.workspace_id for update;
  if not found or not l.mock or l.contact_email is distinct from sender or sender is null
    or sender !~ '^[^[:space:]@]+@[^[:space:]@]+[.]example[.]test$'
    or exact_body is null or char_length(btrim(exact_body))=0 or char_length(exact_body)>4000
    or received is null or message_id is null or char_length(btrim(message_id)) not between 3 and 200
    then raise exception 'Bounded synthetic reply required'; end if;
  select * into r from public.agency_mail_replies where workspace_id=l.workspace_id and external_message_id=message_id;
  if found then
    select * into m from public.agency_inbox_messages where workspace_id=l.workspace_id and id=r.id;
    if not found or r.lead_id is distinct from l.id or r.sender_email is distinct from sender
      or r.received_at is distinct from received or m.body is distinct from exact_body
      then raise exception 'Inbound text event ID collision'; end if;
    return r.id;
  end if;
  select * into c from nudge_private.classify_offline_inbox_body(exact_body);
  insert into public.agency_mail_replies(workspace_id,lead_id,sender_email,external_message_id,received_at,opt_out)
    values(l.workspace_id,l.id,sender,message_id,received,c.intent='unsubscribe') returning id into receipt;
  insert into public.agency_inbox_messages(id,workspace_id,body,intent,rule_code)
    values(receipt,l.workspace_id,exact_body,c.intent,c.rule_code);
  return receipt;
end;
$$;

-- Only an active owner may resolve a possible unsubscribe. Confirmation is
-- sticky through the existing suppression service; dismissal cannot reverse it.
create function nudge_private.review_offline_inbox_opt_out(target_message uuid,decision_value text,request_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.agency_inbox_messages%rowtype; r public.agency_mail_replies%rowtype;
  old public.agency_inbox_opt_out_reviews%rowtype; epoch uuid; result uuid;
begin
  select * into m from public.agency_inbox_messages where id=target_message and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Inbox message unavailable'; end if;
  perform nudge_private.lock_mail_workspace(m.workspace_id);
  epoch:=nudge_private.sequence_owner_epoch(m.workspace_id);
  if m.intent<>'suspected_unsubscribe' or request_key is null
    or decision_value is null or decision_value not in ('confirm_unsubscribe','not_unsubscribe')
    then raise exception 'Opt-out review unavailable'; end if;
  select * into r from public.agency_mail_replies where workspace_id=m.workspace_id and id=m.id;
  select * into old from public.agency_inbox_opt_out_reviews where workspace_id=m.workspace_id and request_id=request_key;
  if found then
    if old.message_id is distinct from m.id or old.decision is distinct from decision_value
      or old.reviewed_by is distinct from auth.uid() or old.reviewer_epoch is distinct from epoch
      then raise exception 'Opt-out review request collision'; end if;
    return old.id;
  end if;
  if decision_value='not_unsubscribe' and exists(select 1 from public.agency_mail_suppressions
      where workspace_id=m.workspace_id and recipient_email=r.sender_email)
    then raise exception 'Suppressed contact cannot be dismissed'; end if;
  if decision_value='confirm_unsubscribe' then
    insert into public.agency_mail_suppressions(workspace_id,recipient_email,reason)
      values(m.workspace_id,r.sender_email,'unsubscribe') on conflict(workspace_id,recipient_email) do nothing;
  end if;
  insert into public.agency_inbox_opt_out_reviews(workspace_id,message_id,request_id,decision,reviewed_by,reviewer_epoch)
    values(m.workspace_id,m.id,request_key,decision_value,auth.uid(),epoch) returning id into result;
  return result;
end;
$$;

-- Latest observed recipient event, unexpired source and no unresolved possible
-- opt-out anywhere in the lead's conversation. A later-arriving older event
-- changes the context count even if it does not become the latest message.
create function nudge_private.inbox_context_count(target_message uuid)
returns bigint language plpgsql stable security definer set search_path='' as $$
declare r public.agency_mail_replies%rowtype; m public.agency_inbox_messages%rowtype; l public.agency_leads%rowtype;
  count_now bigint; latest uuid;
begin
  select * into m from public.agency_inbox_messages where id=target_message;
  if not found or m.intent in ('unsubscribe','out_of_office') then return null; end if;
  select * into r from public.agency_mail_replies where workspace_id=m.workspace_id and id=m.id;
  select * into l from public.agency_leads where workspace_id=m.workspace_id and id=r.lead_id;
  if not found or not l.mock or l.contact_email is distinct from r.sender_email or l.permission_expires_at<=now()
    then return null; end if;
  if exists(select 1 from public.agency_mail_suppressions s where s.workspace_id=m.workspace_id
      and s.recipient_email=r.sender_email) then return null; end if;
  if exists(select 1 from public.agency_inbox_messages i join public.agency_mail_replies x
      on x.workspace_id=i.workspace_id and x.id=i.id where i.workspace_id=m.workspace_id
      and x.lead_id=r.lead_id and i.intent='suspected_unsubscribe'
      and not exists(select 1 from public.agency_inbox_opt_out_reviews o join public.agency_memberships a
        on a.workspace_id=o.workspace_id and a.user_id=o.reviewed_by
        where o.workspace_id=i.workspace_id and o.message_id=i.id and o.decision='not_unsubscribe'
          and a.active and a.role='owner' and a.authorization_epoch=o.reviewer_epoch))
    then return null; end if;
  select id into latest from public.agency_mail_replies where workspace_id=m.workspace_id and lead_id=r.lead_id
    order by received_at desc,recorded_at desc,id desc limit 1;
  if latest is distinct from target_message then return null; end if;
  select count(*) into count_now from public.agency_mail_replies where workspace_id=m.workspace_id and lead_id=r.lead_id;
  return count_now;
end;
$$;
revoke all on function nudge_private.inbox_context_count(uuid) from public,anon,authenticated;

-- The current immutable draft can be replaced only with an optimistic expected
-- version ID and unique request ID. The database (not a model or browser)
-- chooses the exact vetted template text, or records an explicitly human edit.
create function nudge_private.save_offline_inbox_response(target_message uuid,previous_version uuid,
  request_key uuid,recipe text,exact_subject text,exact_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.agency_inbox_messages%rowtype; r public.agency_mail_replies%rowtype;
  old public.agency_inbox_response_drafts%rowtype; prior public.agency_inbox_response_drafts%rowtype;
  context_count bigint; title text; prose text; source text; result uuid; next_version integer;
begin
  select * into m from public.agency_inbox_messages where id=target_message and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Inbox message unavailable'; end if;
  perform nudge_private.lock_mail_workspace(m.workspace_id);
  select * into r from public.agency_mail_replies where workspace_id=m.workspace_id and id=m.id;
  perform 1 from public.agency_leads where workspace_id=m.workspace_id and id=r.lead_id for update;
  if request_key is null then raise exception 'Draft request ID required'; end if;
  if recipe is not null then
    if exact_subject is not null or exact_body is not null then raise exception 'Template cannot accept message prose'; end if;
    title:='Re: Your message'; source:='offline_template';
    if m.intent='positive' and recipe='positive_next_step' then
      prose:='Thank you for your interest. What would you like to explore next? I would be happy to discuss what you have in mind.';
    elsif m.intent='positive' and recipe='positive_details' then
      prose:='Thanks for getting back to us. Which details would be most useful for you?';
    elsif m.intent='negative' and recipe='negative_ack' then
      prose:='Thank you for letting us know. I appreciate your time.';
    elsif m.intent='negative' and recipe='negative_brief' then
      prose:='Understood, thank you for your reply.';
    else raise exception 'Response template unavailable for this intent'; end if;
  else
    source:='human_edit'; title:=exact_subject; prose:=exact_body;
    if m.intent in ('needs_review','suspected_unsubscribe') then
      perform nudge_private.sequence_owner_epoch(m.workspace_id);
    end if;
    if title is null or prose is null or char_length(btrim(title))=0 or char_length(title)>200
      or title ~ '[[:cntrl:]]' or char_length(btrim(prose))=0 or char_length(prose)>4000
      then raise exception 'Bounded response subject and body required'; end if;
  end if;
  select * into old from public.agency_inbox_response_drafts where workspace_id=m.workspace_id and request_id=request_key;
  if found then
    if old.message_id is distinct from m.id or old.previous_id is distinct from previous_version
      or old.template_key is distinct from recipe or old.subject is distinct from title or old.body is distinct from prose
      or old.created_by is distinct from auth.uid() then raise exception 'Draft request collision'; end if;
    return old.id;
  end if;
  context_count:=nudge_private.inbox_context_count(m.id);
  if context_count is null then raise exception 'Reply draft blocked by inbox policy'; end if;
  select * into prior from public.agency_inbox_response_drafts where workspace_id=m.workspace_id
    and message_id=m.id order by version desc limit 1;
  if prior.id is distinct from previous_version then raise exception 'Draft version changed; reload'; end if;
  next_version:=coalesce(prior.version,0)+1;
  if next_version>100 then raise exception 'Response version limit reached'; end if;
  insert into public.agency_inbox_response_drafts(workspace_id,message_id,version,request_id,previous_id,origin,template_key,
    recipient_email,subject,body,reply_context_count,created_by)
    values(m.workspace_id,m.id,next_version,request_key,previous_version,source,recipe,r.sender_email,title,prose,context_count,auth.uid())
    returning id into result;
  return result;
end;
$$;
create function nudge_private.inbox_response_review_current(target_draft uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.agency_inbox_response_drafts d join public.agency_inbox_response_reviews r
    on r.workspace_id=d.workspace_id and r.draft_id=d.id
    join public.agency_memberships m on m.workspace_id=r.workspace_id and m.user_id=r.reviewed_by
    where d.id=target_draft and nudge_private.mail_member(d.workspace_id,true)
      and r.decision='approved' and r.expires_at>now() and m.active and m.role='owner'
      and m.authorization_epoch=r.reviewer_epoch
      and d.reply_context_count=nudge_private.inbox_context_count(d.message_id)
      and not exists(select 1 from public.agency_inbox_response_drafts newer where newer.workspace_id=d.workspace_id
        and newer.message_id=d.message_id and newer.version>d.version));
$$;
revoke all on function nudge_private.inbox_response_review_current(uuid) from public,anon,authenticated;
grant execute on function nudge_private.inbox_response_review_current(uuid) to authenticated;

create function nudge_private.review_offline_inbox_response(target_draft uuid,exact_recipient text,
  exact_subject text,exact_body text,decision_value text)
returns uuid language plpgsql security definer set search_path='' as $$
declare d public.agency_inbox_response_drafts%rowtype; r public.agency_mail_replies%rowtype;
  old public.agency_inbox_response_reviews%rowtype; l public.agency_leads%rowtype; epoch uuid; expires timestamptz;
begin
  select * into d from public.agency_inbox_response_drafts where id=target_draft and nudge_private.mail_member(workspace_id,true);
  if not found then raise exception 'Response draft unavailable'; end if;
  perform nudge_private.lock_mail_workspace(d.workspace_id);
  select * into r from public.agency_mail_replies where workspace_id=d.workspace_id and id=d.message_id;
  select * into l from public.agency_leads where workspace_id=d.workspace_id and id=r.lead_id for update;
  epoch:=nudge_private.sequence_owner_epoch(d.workspace_id);
  if decision_value is null or decision_value not in ('approved','rejected')
    or d.recipient_email is distinct from exact_recipient or d.subject is distinct from exact_subject
    or d.body is distinct from exact_body or d.reply_context_count is distinct from nudge_private.inbox_context_count(d.message_id)
    or exists(select 1 from public.agency_inbox_response_drafts newer where newer.workspace_id=d.workspace_id
      and newer.message_id=d.message_id and newer.version>d.version)
    then raise exception 'Exact current response draft required'; end if;
  select * into old from public.agency_inbox_response_reviews where workspace_id=d.workspace_id and draft_id=d.id;
  if found then
    if old.decision is distinct from decision_value or old.reviewed_by is distinct from auth.uid()
      or old.reviewer_epoch is distinct from epoch
      or (old.decision='approved' and not nudge_private.inbox_response_review_current(d.id))
      then raise exception 'Create new response version for fresh review'; end if;
    return d.id;
  end if;
  if decision_value='approved' then
    expires:=least(now()+interval '7 days',l.permission_expires_at);
    if expires<=now() then raise exception 'Response permission expired'; end if;
  end if;
  insert into public.agency_inbox_response_reviews(workspace_id,draft_id,decision,reviewed_by,reviewer_epoch,expires_at)
    values(d.workspace_id,d.id,decision_value,auth.uid(),epoch,expires);
  return d.id;
end;
$$;

create view public.agency_current_inbox_response_drafts with(security_invoker=true) as
  select distinct on(d.workspace_id,d.message_id) d.*,r.decision as review_decision,r.review_scope,
    r.reviewed_by,r.reviewed_at,r.expires_at as review_expires_at,
    nudge_private.inbox_response_review_current(d.id) as review_is_current
    from public.agency_inbox_response_drafts d left join public.agency_inbox_response_reviews r
      on r.workspace_id=d.workspace_id and r.draft_id=d.id
    order by d.workspace_id,d.message_id,d.version desc;
revoke all on public.agency_current_inbox_response_drafts from public,anon,authenticated;
grant select on public.agency_current_inbox_response_drafts to authenticated;

revoke all on function nudge_private.record_offline_inbox_message(uuid,text,text,timestamptz,text),
  nudge_private.review_offline_inbox_opt_out(uuid,text,uuid),
  nudge_private.save_offline_inbox_response(uuid,uuid,uuid,text,text,text),
  nudge_private.review_offline_inbox_response(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function nudge_private.record_offline_inbox_message(uuid,text,text,timestamptz,text),
  nudge_private.review_offline_inbox_opt_out(uuid,text,uuid),
  nudge_private.save_offline_inbox_response(uuid,uuid,uuid,text,text,text),
  nudge_private.review_offline_inbox_response(uuid,text,text,text,text) to authenticated;
create function public.record_offline_inbox_message(lead_id uuid,message_id text,sender text,received_at timestamptz,body text)
returns uuid language sql security invoker set search_path='' as $$
  select nudge_private.record_offline_inbox_message(lead_id,message_id,sender,received_at,body);
$$;
create function public.review_offline_inbox_opt_out(message_id uuid,decision text,request_id uuid)
returns uuid language sql security invoker set search_path='' as $$
  select nudge_private.review_offline_inbox_opt_out(message_id,decision,request_id);
$$;
create function public.save_offline_inbox_response(message_id uuid,previous_id uuid,request_id uuid,
  template_key text,subject text,body text)
returns uuid language sql security invoker set search_path='' as $$
  select nudge_private.save_offline_inbox_response(message_id,previous_id,request_id,template_key,subject,body);
$$;
create function public.review_offline_inbox_response(draft_id uuid,recipient_email text,subject text,body text,decision text)
returns uuid language sql security invoker set search_path='' as $$
  select nudge_private.review_offline_inbox_response(draft_id,recipient_email,subject,body,decision);
$$;
revoke all on function public.record_offline_inbox_message(uuid,text,text,timestamptz,text),
  public.review_offline_inbox_opt_out(uuid,text,uuid),public.save_offline_inbox_response(uuid,uuid,uuid,text,text,text),
  public.review_offline_inbox_response(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_offline_inbox_message(uuid,text,text,timestamptz,text),
  public.review_offline_inbox_opt_out(uuid,text,uuid),public.save_offline_inbox_response(uuid,uuid,uuid,text,text,text),
  public.review_offline_inbox_response(uuid,text,text,text,text) to authenticated;
