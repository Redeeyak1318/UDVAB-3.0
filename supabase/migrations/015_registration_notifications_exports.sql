begin;
-- Replace only the capability allowlist. Preserve existing arrays and assignment scope.
do $cap$
declare constraint_name text;
begin
  select conname into strict constraint_name from pg_constraint
    where conrelid='udvab_private.registration_permissions'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%export_records%';
  execute format('alter table udvab_private.registration_permissions drop constraint %I',constraint_name);
end $cap$;
alter table udvab_private.registration_permissions add constraint registration_scope_allowlist check (
  global_caps <@ array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy','manage_notifications']::text[]
  and assigned_caps <@ array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy','manage_notifications']::text[]);
create or replace function udvab_private.registration_allowed(cap text, target uuid) returns boolean
language sql stable set search_path='' as $$
  select coalesce(cap=any(array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy','manage_notifications']::text[]) and target is not null and
    exists(select from public.events where id=target) and
    case udvab_private.member_role()
      when 'owner' then true
      when 'admin' then exists (
        select from udvab_private.registration_permissions p where p.member_id=auth.uid()
          and (cap=any(p.global_caps) or (cap=any(p.assigned_caps) and exists (
            select from udvab_private.registration_assignments a
            where a.member_id=p.member_id and a.event_id=target))))
      else false end,false)
$$;

create function public.registration_tools() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(e.id,jsonb_build_object('notify',udvab_private.registration_allowed('manage_notifications',e.id),
    'download',udvab_private.registration_allowed('export_records',e.id),'finance',udvab_private.registration_allowed('verify_payment',e.id))),'{}')
    from public.events e where udvab_private.registration_allowed('view_records',e.id)
$$;

create table udvab_private.registration_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null, registration_id uuid not null,
  foreign key(registration_id,event_id) references udvab_private.registrations(id,event_id) on delete restrict,
  transaction_id text not null default pg_current_xact_id()::text,
  unique(registration_id,transaction_id),
  kinds text[] not null check(cardinality(kinds)>0),
  fingerprint text not null, recipient_key text,
  state text not null check(state in ('queued','awaiting','processing','sent','failed','unknown','suppressed')),
  created_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check(attempts between 0 and 3),
  attempted_at timestamptz, lease_until timestamptz, ticket uuid,
  worker uuid references public.admin_members(user_id) on delete restrict,
  sending boolean not null default false,
  failure text check(failure in ('authorization','configuration','temporary','permanent','unknown','interrupted','superseded')),
  check((state='processing')=(lease_until is not null) and (lease_until is null)=(ticket is null)
    and (ticket is null)=(worker is null) and (not sending or state='processing'))
);
create index outbox_event on udvab_private.registration_outbox(event_id,created_at desc,id);
create index outbox_ready on udvab_private.registration_outbox(event_id,state,lease_until);
create table udvab_private.notification_attempts (
  notification_id uuid not null references udvab_private.registration_outbox(id) on delete restrict,
  claim_id uuid not null unique,
  attempt integer not null check(attempt between 1 and 3),
  primary key(notification_id,attempt),
  actor uuid not null references public.admin_members(user_id) on delete restrict,
  reserved_at timestamptz not null default clock_timestamp(), started_at timestamptz, finished_at timestamptz,
  outcome text check(outcome in ('accepted','authorization','configuration','temporary','permanent','unknown','interrupted','superseded'))
);
create index notification_rate on udvab_private.notification_attempts(reserved_at);
alter table udvab_private.registration_outbox enable row level security;
alter table udvab_private.notification_attempts enable row level security;
revoke all on udvab_private.registration_outbox,udvab_private.notification_attempts from public,anon,authenticated,service_role;

create function udvab_private.notification_recipient(r udvab_private.registrations)
returns table(address text,binding text) language sql stable set search_path='' as $$
  select m.verified_email,encode(sha256(convert_to(jsonb_build_array(r.id,m.id,m.account_id,m.verified_email)::text,'UTF8')),'hex')
  from udvab_private.registration_members m where m.registration_id=r.id and m.provider_slot=0
    and m.member_role=case when r.entry_type='team' then 'leader' else 'individual' end
    and m.membership='confirmed' and m.confirmed_at is not null and m.anonymized_at is null
    and m.identity_source='google_signin' and m.account_id is not null and udvab_private.record_visible(r)
    and m.verified_email=udvab_private.google_email(m.account_id)
$$;
create function udvab_private.notification_snapshot(r udvab_private.registrations)
returns text language sql stable set search_path='' as $$
  select encode(sha256(convert_to(jsonb_build_array(r.id,r.approval_state,r.allocation,r.withdrawal_state,
    r.payment_state,r.payment_stamp,r.duplicate_state,r.correction_state,r.identity_ack,
    coalesce(r.managed,r.imported),r.proposal_key is distinct from r.reviewed_key,
    e.title,e.registration_fee,e.fee_basis,e.schedule_override,s.payment)::text,'UTF8')),'hex')
  from public.events e left join udvab_private.registration_settings s on s.event_id=e.id where e.id=r.event_id
$$;
create function udvab_private.capture_registration_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  r udvab_private.registrations%rowtype; binding_key text;
  kind text:=case new.action when 'imported' then 'received' when 'automatic_approval' then 'approved'
    when 'manual_approval' then 'approved' when 'manual_promotion' then 'promoted'
    when 'automatic_promotion' then 'promoted' else new.action end;
begin
  if kind not in ('received','approved','registration_rejected','decision_reopened','payment_verified',
    'payment_rejected','payment_reversed','waitlisted','promoted','allocated','withdrawal_accepted',
    'withdrawal_declined','administrative_withdrawal','reinstated_for_review','material_reconsideration') then return new; end if;
  select * into strict r from udvab_private.registrations where id=new.registration_id;
  if not udvab_private.record_visible(r) then return new; end if;
  select binding into binding_key from udvab_private.notification_recipient(r);
  with obsolete as (
    update udvab_private.registration_outbox set state='suppressed',failure='superseded',
      ticket=null,worker=null,lease_until=null
      where registration_id=r.id and transaction_id<>pg_current_xact_id()::text and not sending
        and state in ('queued','awaiting','failed','processing') returning id,attempts
  ) update udvab_private.notification_attempts a set finished_at=clock_timestamp(),outcome='superseded'
      from obsolete x where a.notification_id=x.id and a.attempt=x.attempts and a.finished_at is null;
  insert into udvab_private.registration_outbox as o(event_id,registration_id,kinds,fingerprint,recipient_key,state)
    values(r.event_id,r.id,array[kind],udvab_private.notification_snapshot(r),binding_key,
      case when binding_key is null then 'awaiting' else 'queued' end)
    on conflict(registration_id,transaction_id) do update set
      kinds=case when kind=any(o.kinds) then o.kinds else array_append(o.kinds,kind) end,
      fingerprint=excluded.fingerprint,recipient_key=excluded.recipient_key,state=excluded.state
    where o.attempts=0;
  return new;
end $$;
create trigger registration_notice after insert on udvab_private.registration_history
  for each row execute function udvab_private.capture_registration_notice();

create function udvab_private.notice_state(o udvab_private.registration_outbox,r udvab_private.registrations)
returns text language plpgsql stable set search_path='' as $$
begin
  if o.state in ('sent','suppressed','unknown') then return o.state; end if;
  if o.sending then return case when o.lease_until<=statement_timestamp() then 'unknown' else 'processing' end; end if;
  if not udvab_private.record_visible(r) or o.fingerprint<>udvab_private.notification_snapshot(r)
    or o.recipient_key is distinct from (select binding from udvab_private.notification_recipient(r))
    then return 'suppressed'; end if;
  if o.state<>'awaiting' and r.allocation in ('allocated','waitlisted') and not exists(
    select from public.events e join udvab_private.registration_settings s on s.event_id=e.id
    where e.id=r.event_id and (udvab_private.decision_facts(r,e,s)->>'ready')::boolean
  ) then return 'suppressed'; end if;
  if o.state='processing' and o.lease_until<=statement_timestamp() then return 'failed'; end if;
  return o.state;
end $$;

create function public.notification_workspace(target uuid,page_no integer,category text,delivery text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not (udvab_private.registration_allowed('view_records',target) and udvab_private.registration_allowed('manage_notifications',target))
    then raise insufficient_privilege; end if;
  if page_no is null or page_no not between 1 and 999999 or length(category)>64 or length(delivery)>32
    then raise invalid_parameter_value; end if;
  return (
    with entries as materialized (
      select o.*,udvab_private.notice_state(o,r) status,
        case when o.recipient_key is not null then (select left(address,1)||'•••@•••'
          from udvab_private.notification_recipient(r) where binding=o.recipient_key) end as masked from udvab_private.registration_outbox o
        join udvab_private.registrations r on r.id=o.registration_id and r.event_id=o.event_id where o.event_id=target
    ), filtered as (select * from entries where (category='' or category=any(kinds)) and (delivery='' or delivery=status)),
    results as (
      select id,kinds,status,attempts,attempted_at as latest,created_at as created,
        case when status='suppressed' then 'superseded' when status='unknown' then 'unknown'
          when status='failed' and state='processing' then 'interrupted' else failure end as error,
        status='failed' and attempts<3 and coalesce(failure,'interrupted') not in ('permanent','unknown')
          and attempted_at<=statement_timestamp()-interval '1 minute' as retry,
        case when recipient_key is not null and status not in ('suppressed','unknown') then masked end as recipient
      from filtered order by created_at desc,id limit 12 offset (page_no-1)*12
    )
    select jsonb_build_object('title',(select title from public.events where id=target),
      'counts',coalesce((select jsonb_object_agg(status,n) from (select status,count(*) n from entries group by status) grouped),'{}'),
      'total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(results) from results),'[]'))
  );
end $$;

-- Signed server-only commands. Claim and dispatch use different single-use tickets.
create function udvab_private.handle_notice(msg jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  actor uuid; target uuid; op text; item uuid; result_code text;
  o udvab_private.registration_outbox%rowtype; r udvab_private.registrations%rowtype;
  next_ticket uuid:=gen_random_uuid(); stamp timestamptz; recipient text; subject_title text;
begin
  actor:=udvab_private.authorize_management(null,false);

  target:=(msg->>'event')::uuid; op:=msg->>'operation'; item:=(msg->>'id')::uuid;
  if msg->>'actor' is distinct from actor::text or op is null or op not in ('claim','retry','dispatch','finish')
    or not udvab_private.registration_allowed('view_records',target)
    or not udvab_private.registration_allowed('manage_notifications',target) then raise insufficient_privilege; end if;
  select title into strict subject_title from public.events where id=target for update;
  stamp:=clock_timestamp();
  if (msg->>'expires')::bigint is null or (msg->>'expires')::bigint not between extract(epoch from stamp) and extract(epoch from stamp)+90
    then raise insufficient_privilege; end if;
  if msg-array['operation','actor','event','id','ticket','nonce','result','expires']<>'{}'::jsonb then raise insufficient_privilege; end if;
  if op in ('claim','retry') then
    -- Recovery never resubmits a send which may have reached Gmail.
    with expired as (
      update udvab_private.registration_outbox set state=case when sending then 'unknown' else 'failed' end,
        failure=case when sending then 'unknown' else 'interrupted' end,sending=false,worker=null,ticket=null,lease_until=null
      where id in (select id from udvab_private.registration_outbox where event_id=target and state='processing'
        and lease_until<=stamp order by lease_until limit 30 for update skip locked) returning id,attempts,failure
    ) update udvab_private.notification_attempts a set finished_at=stamp,outcome=x.failure
      from expired x where a.notification_id=x.id and a.attempt=x.attempts;
    if (select count(*) from udvab_private.notification_attempts where reserved_at>stamp-interval '1 minute')>=10
      or (select count(*) from udvab_private.notification_attempts where reserved_at>stamp-interval '24 hours')>=100
      then return jsonb_build_object('status','limited'); end if;
    select q.* into o from udvab_private.registration_outbox q join udvab_private.registrations reg on reg.id=q.registration_id
      where q.event_id=target and q.attempts<3 and
       ((op='claim' and item is null and q.state='queued') or
        (op='retry' and q.id=item and q.state='failed' and q.failure in ('authorization','configuration','temporary','interrupted')
          and q.attempted_at<=stamp-interval '1 minute'))
        and udvab_private.notice_state(q,reg)=q.state
      order by q.created_at,q.id limit 1 for update of q skip locked;
    if not found then return jsonb_build_object('status','empty'); end if;
    update udvab_private.registration_outbox set state='processing',ticket=next_ticket,worker=actor,attempted_at=stamp,
      lease_until=stamp+interval '60 seconds',attempts=attempts+1,failure=null where id=o.id;
    insert into udvab_private.notification_attempts(notification_id,attempt,actor,reserved_at,claim_id) values(o.id,o.attempts+1,actor,stamp,(msg->>'nonce')::uuid);
    return jsonb_build_object('status','reserved','id',o.id,'ticket',next_ticket);
  end if;
  select * into o from udvab_private.registration_outbox where event_id=target and id=item for update;
  if not found or o.state<>'processing' or o.worker is distinct from actor or o.ticket is distinct from (msg->>'ticket')::uuid
    or o.lease_until<=stamp then raise serialization_failure; end if;
  if op='dispatch' then
    if o.sending then raise serialization_failure; end if;
    select * into strict r from udvab_private.registrations where event_id=target and id=o.registration_id for update;
    select address into recipient from udvab_private.notification_recipient(r);
    if recipient is null or udvab_private.notice_state(o,r)<>'processing' then result_code:='superseded';
    else
      update udvab_private.registration_outbox set sending=true,ticket=next_ticket,lease_until=stamp+interval '60 seconds' where id=item;
      update udvab_private.notification_attempts set started_at=stamp where notification_id=item and attempt=o.attempts;
      return jsonb_build_object('status','dispatch','ticket',next_ticket,'to',recipient,'title',subject_title,
        'reference',r.id,'kinds',o.kinds,'approval',r.approval_state,'allocation',r.allocation,'withdrawal',r.withdrawal_state);
    end if;
  else
    result_code:=msg->>'result';
    if result_code is null or result_code not in ('accepted','authorization','configuration','temporary','permanent','unknown')
      or (not o.sending and result_code not in ('authorization','configuration','temporary')) then raise invalid_parameter_value; end if;
  end if;
  update udvab_private.notification_attempts set finished_at=stamp,outcome=result_code where notification_id=item and attempt=o.attempts;
  update udvab_private.registration_outbox set state=case result_code when 'accepted' then 'sent' when 'unknown' then 'unknown'
    when 'superseded' then 'suppressed' else 'failed' end,
    failure=case when result_code<>'accepted' then result_code end,sending=false,ticket=null,worker=null,lease_until=null where id=item;
  return jsonb_build_object('status',result_code);
end $$;

create function public.process_registration_notice(envelope text,signature text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text;
begin
  if auth.uid() is null or envelope is null or octet_length(envelope)>2048 or signature is null
    or signature !~ '^[0-9a-f]{64}$' or
    has_column_privilege('anon','vault.decrypted_secrets','decrypted_secret','SELECT') or
    has_column_privilege('authenticated','vault.decrypted_secrets','decrypted_secret','SELECT')
    then raise insufficient_privilege; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='udvab_form_signing_key';
  if secret is null or secret !~ '^[0-9a-f]{64}$' or sha256(decode(signature,'hex')) is distinct from
    sha256(extensions.hmac(convert_to('udvab-notice-v1:'||envelope,'UTF8'),convert_to(secret,'UTF8'),'sha256'))
    then raise insufficient_privilege; end if;
  return udvab_private.handle_notice(envelope::jsonb);
end $$;

create function public.registration_export(target uuid,options jsonb,confirmation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=udvab_private.authorize_management(null,false);
  e public.events%rowtype; s udvab_private.registration_settings%rowtype;
  finance boolean:=udvab_private.registration_allowed('verify_payment',target);
  mode text:=options->>'mode'; cols text[]; f jsonb:=options->'filters';
  roster boolean:=mode in ('roster','members'); output jsonb; token text; n int; registrations_count int; bytes bigint;
begin
  if not udvab_private.registration_allowed('view_records',target) or not udvab_private.registration_allowed('export_records',target)
    then raise insufficient_privilege; end if;
  if jsonb_typeof(options) is distinct from 'object' or octet_length(options::text)>2048
    or options-array['mode','columns','filters']<>'{}'::jsonb or jsonb_typeof(f) is distinct from 'object'
    or jsonb_typeof(options->'columns') is distinct from 'array' or mode is null
    or mode not in ('summary','roster','members','allocated','waiting','payments')
    or f-array['type','approval','allocation','payment','withdrawal','review','pending','duplicates','members']<>'{}'::jsonb
    or coalesce(f->>'type','') not in ('','individual','team')
    or coalesce(f->>'approval','') not in ('','approved','rejected','pending')
    or coalesce(f->>'allocation','') not in ('','allocated','released','pending','waitlisted')
    or coalesce(f->>'payment','') not in ('','pending','verified','rejected','not_required')
    or coalesce(f->>'withdrawal','') not in ('','none','declined','requested','withdrawn')
    or coalesce(f->>'review','') not in ('','blocked','eligible')
    or coalesce(f->>'pending','') not in ('','yes','no')
    or coalesce(f->>'duplicates','') not in ('','review','duplicate','distinct','primary')
    or coalesce(f->>'members','') not in ('','complete','missing') then raise invalid_parameter_value; end if;
  cols:=array(select jsonb_array_elements_text(options->'columns'));
  if cardinality(cols)=0 or cardinality(cols)<>(select count(distinct v) from unnest(cols) v)
    or not cols <@ array['reference','event','type','team','leader','participant','role','institution','department',
      'email','phone','size','submitted','approval','payment','amount','allocation','withdrawal','membership','verification','queued']
    or (not roster and cols && array['participant','role']) then raise invalid_parameter_value; end if;
  if not finance and (mode='payments' or cols && array['payment','amount'] or coalesce(f->>'payment','')<>'')
    then raise insufficient_privilege; end if;
  select * into strict e from public.events where id=target for share;
  select * into s from udvab_private.registration_settings where event_id=target for share;
  with src as materialized (
    select r.id,r.entry_type,r.approval_state,r.allocation,r.withdrawal_state,r.queued_at,r.submitted_at,
      coalesce(r.managed,r.imported) doc,udvab_private.decision_facts(r,e,s) facts,
      r.correction_state='requested' or r.proposal_key is distinct from r.reviewed_key as pending
    from udvab_private.registrations r where r.event_id=target and udvab_private.record_visible(r)
      and (mode<>'allocated' or (r.approval_state='approved' and r.allocation='allocated' and r.withdrawal_state<>'withdrawn'))
      and (mode<>'waiting' or r.allocation='waitlisted') and (mode<>'members' or r.entry_type='team')
      and (coalesce(f->>'type','')='' or r.entry_type=f->>'type')
      and (coalesce(f->>'approval','')='' or r.approval_state=f->>'approval')
      and (coalesce(f->>'allocation','')='' or r.allocation=f->>'allocation')
      and (coalesce(f->>'withdrawal','')='' or r.withdrawal_state=f->>'withdrawal')
      and (coalesce(f->>'duplicates','')='' or exists(select from udvab_private.record_candidates(r) c
        where (case when c.changed then 'review' else c.state end)=f->>'duplicates'))
  ), chosen as (
    select x.*,m.id as member_key,m.provider_slot slot,m.membership,m.member_role,m.identity_source,m.confirmed_at,m.account_id,m.verified_email,
      m.unverified_details member_doc from src x left join udvab_private.registration_members m on m.registration_id=x.id
        and m.membership<>'removed' and m.anonymized_at is null and (roster or m.provider_slot=0)
    where (coalesce(f->>'payment','')='' or facts->>'pay'=f->>'payment')
      and (coalesce(f->>'review','')='' or (facts->>'eligible')::boolean=(f->>'review'='eligible'))
      and (coalesce(f->>'pending','')='' or pending=(f->>'pending'='yes'))
      and (coalesce(f->>'members','')='' or ((facts->'blocks') ?| array['member_structure','member_incomplete','team_size','collection_deferred'])=(f->>'members'='missing'))
    order by case when mode='waiting' then queued_at end,x.id,m.provider_slot,m.id limit 2001
  ), projected as materialized (
    select id,slot,member_key,queued_at,(select jsonb_object_agg(k,v) from jsonb_each(jsonb_build_object(
      'reference',id,'event',e.title,'type',entry_type,'team',doc#>>'{fields,team_name,0}',
      'leader',doc#>>'{fields,full_name,0}','role',coalesce(member_role,'reported'),
      'participant',case when slot>0 then member_doc->>'name' else doc#>>'{fields,full_name,0}' end,
      'institution',doc#>>'{fields,institution,0}','department',doc#>>'{fields,department,0}',
      'email',case when slot>0 then member_doc->>'email' else coalesce(doc#>>'{fields,contact_email,0}',doc->>'respondent') end,
      'phone',case when slot>0 then member_doc->>'phone' else doc#>>'{fields,phone,0}' end,
      'size',udvab_private.seats(doc,'participants'),'submitted',to_char(submitted_at at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS'),
      'queued',to_char(queued_at at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI:SS'),
      'approval',approval_state,'allocation',allocation,'withdrawal',withdrawal_state,
      'payment',case when finance then facts->>'pay' end,'amount',case when finance then facts->>'amount' end,
      'membership',coalesce(membership,'reported'),'verification',case when membership='confirmed' and identity_source='google_signin' and confirmed_at is not null
        and account_id is not null and verified_email=udvab_private.google_email(account_id) then 'confirmed account' else 'unverified' end
    )) fields(k,v) where k=any(cols)) row_data from chosen
  ), stats as (select count(*) qty,count(distinct id) entries,coalesce(sum(octet_length(row_data::text)),0) weight from projected)
  select qty,entries,weight,case when qty<=2000 and weight<=4000000 then
    (select coalesce(jsonb_agg(row_data order by case when mode='waiting' then queued_at end,id,slot,member_key),'[]') from projected) end
    into n,registrations_count,bytes,output from stats;
  if n>2000 or bytes>4000000 then return jsonb_build_object('limited',true); end if;
  token:=encode(sha256(convert_to(jsonb_build_array(target,actor,options,output)::text,'UTF8')),'hex');
  if confirmation is null then return jsonb_build_object('count',n,'registrations',registrations_count,'token',token); end if;
  if confirmation is distinct from token then raise serialization_failure; end if;
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_export.generated','events',target,jsonb_build_object('mode',mode,'columns',cols,'rows',n));
  return jsonb_build_object('rows',output);
end $$;

revoke all on function udvab_private.handle_notice(jsonb),public.registration_tools(),
  udvab_private.notification_recipient(udvab_private.registrations),
  udvab_private.notification_snapshot(udvab_private.registrations),
  udvab_private.capture_registration_notice(),
  udvab_private.notice_state(udvab_private.registration_outbox,udvab_private.registrations),
  public.notification_workspace(uuid,integer,text,text),
  public.process_registration_notice(text,text),
  public.registration_export(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.registration_tools(),
  public.notification_workspace(uuid,integer,text,text),
  public.process_registration_notice(text,text),
  public.registration_export(uuid,jsonb,text) to authenticated;
commit;
