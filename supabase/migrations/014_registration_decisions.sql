begin;
-- No decision is run by installation or by a provider import.
alter table udvab_private.registrations
  add column queued_at timestamptz,
  add column identity_ack boolean not null default false,
  add column payment_stamp text;
alter table udvab_private.registration_history add column transition jsonb;
create index decision_queue on udvab_private.registrations(event_id,queued_at,id) where allocation='waitlisted';
create index decision_places on udvab_private.registrations(event_id) where allocation='allocated';

create function udvab_private.pay_key(doc jsonb) returns text language sql immutable set search_path='' as $$
  select encode(sha256(convert_to(nullif(upper(regexp_replace(doc#>>'{fields,payment_reference,0}','[[:space:]-]','','g')),''),'UTF8')),'hex')
$$;
create index decision_references on udvab_private.registrations(event_id,
  (udvab_private.pay_key(coalesce(managed,imported))))
  where anonymized_at is null;

create function udvab_private.decision_version(target uuid) returns text language sql stable set search_path='' as $$
  select encode(sha256(convert_to(udvab_private.sync_revision(target)||':'||
    coalesce(string_agg(r.record_revision::text,',' order by r.id),''),'UTF8')),'hex')
    from udvab_private.registrations r where r.event_id=target
$$;
create function udvab_private.seats(doc jsonb,unit_name text) returns integer language sql immutable set search_path='' as $$
  select case when unit_name='teams' then 1 else 1+coalesce(jsonb_array_length(doc->'members'),0) end
$$;
create function udvab_private.used_places(target uuid,unit_name text) returns bigint language sql stable set search_path='' as $$
  select coalesce(sum(udvab_private.seats(coalesce(managed,imported),unit_name)),0)
    from udvab_private.registrations where event_id=target and allocation='allocated'
$$;

-- Only the two explicit projections below leave the private schema.
create function udvab_private.decision_facts(r udvab_private.registrations,e public.events,s udvab_private.registration_settings)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  doc jsonb:=coalesce(r.managed,r.imported);
  issues text[]:='{}'; people integer:=udvab_private.seats(doc,'participants');
  proven boolean; ref text:=udvab_private.pay_key(doc); peers text;
  amount numeric; stamp text; pay text:=r.payment_state; verified boolean;
  material boolean; eligible boolean; candidate record;
begin
  if not udvab_private.record_visible(r) then
    return jsonb_build_object('eligible',false,'automatic',false,'blocks',array['protected']);
  end if;
  issues:=udvab_private.record_issues(r,e,doc);
  if s.event_id is null or not udvab_private.policy_matches(s,e) or s.payment='pending'
    or e.participation_type is null or (r.entry_type='team' and (e.minimum_team_size is null or e.maximum_team_size is null))
    then issues:=array_append(issues,'policy_incomplete'); end if;
  if e.schedule_override='cancelled' or e.registration_status_override='cancelled' then issues:=array_append(issues,'event_cancelled'); end if;
  if r.duplicate_state='duplicate' then issues:=array_append(issues,'confirmed_duplicate'); end if;
  if r.withdrawal_state in ('requested','withdrawn') then issues:=array_append(issues,'withdrawal_'||r.withdrawal_state); end if;
  if r.correction_state='requested' then issues:=array_append(issues,'correction_requested'); end if;
  if r.proposal_key is distinct from r.reviewed_key then issues:=array_append(issues,'provider_review'); end if;
  if r.review_reasons && array['timestamp_conflict','creation_conflict'] then issues:=array_append(issues,'source_conflict'); end if;
  for candidate in select * from udvab_private.record_candidates(r) loop
    if candidate.state='duplicate' then issues:=array_append(issues,'confirmed_duplicate');
    elsif candidate.changed or candidate.state='review' then issues:=array_append(issues,'duplicate_review'); end if;
  end loop;
  select count(*)=people and coalesce(bool_and(m.membership='confirmed' and m.account_id is not null
    and m.verified_email is not null and m.confirmed_at is not null),false)
    into proven from udvab_private.registration_members m where m.registration_id=r.id and m.membership<>'removed';
  if (select count(*) from udvab_private.registration_members m where m.registration_id=r.id and m.membership<>'removed')<>people
    or not exists(select from udvab_private.registration_members m where m.registration_id=r.id and m.provider_slot=0 and m.membership<>'removed')
    then issues:=array_append(issues,'member_structure'); end if;

  if e.registration_fee=0 then amount:=0;
  elsif e.registration_fee>0 and (e.fee_basis='participant' or (e.fee_basis='team' and r.entry_type='team')) then
    amount:=e.registration_fee*case when e.fee_basis='participant' then people else 1 end;
  end if;
  if amount is null then issues:=array_append(issues,'fee_incomplete'); end if;
  if ref is not null and amount>0 then
    select string_agg(x.id::text,',' order by x.id) into peers from udvab_private.registrations x
      where x.event_id=r.event_id and x.id<>r.id and x.anonymized_at is null and udvab_private.record_visible(x)
        and udvab_private.pay_key(coalesce(x.managed,x.imported))=ref;
  end if;
  stamp:=encode(sha256(convert_to(jsonb_build_array(s.payment,e.fee_basis,amount,ref,peers)::text,'UTF8')),'hex');
  verified:=pay='verified' and r.payment_stamp is not distinct from stamp;
  if amount=0 and s.payment='free' then pay:='not_required';
  elsif pay='not_required' or (pay='verified' and not verified) then pay:='pending'; end if;
  if peers is not null and not verified then issues:=array_append(issues,'reference_conflict'); end if;
  if pay='rejected' or (pay<>'verified' and (s.payment in ('upi','external') or s.approval='payment'))
    then issues:=array_append(issues,'payment_'||pay); end if;
  if r.payment_state='verified' and not verified and pay<>'not_required' then issues:=array_append(issues,'verification_stale'); end if;
  material:=r.review_reasons && array['outside_window','invalid_answers','unsupported_answer','invalid_value','choice_changed'];
  eligible:=cardinality(issues)=0;
  return jsonb_build_object('blocks',array(select distinct x from unnest(issues) x order by x),
    'eligible',eligible,'identity',proven,'ack',r.identity_ack,'importReview',material,
    'automatic',coalesce(eligible and proven and not material and s.approval in ('automatic','payment') and r.approval_state='pending',false),
    'ready',eligible and r.approval_state='approved' and (proven or r.identity_ack),
    'units',udvab_private.seats(doc,s.unit),'amount',amount::text,'pay',pay,'reuse',peers is not null,'stamp',stamp);
end $$;

create function udvab_private.decision_log(before_row udvab_private.registrations,kind text,why text,actor uuid,automatic boolean)
returns void language plpgsql set search_path='' as $$
declare
  curr udvab_private.registrations%rowtype; delta jsonb; fields text[];
begin
  select * into strict curr from udvab_private.registrations where id=before_row.id;
  select jsonb_object_agg(k,jsonb_build_array(a,b)),array_agg(k order by k) into delta,fields
    from (values ('approval',before_row.approval_state,curr.approval_state),
      ('payment',before_row.payment_state,curr.payment_state),('allocation',before_row.allocation,curr.allocation),
      ('withdrawal',before_row.withdrawal_state,curr.withdrawal_state),('identity_ack',before_row.identity_ack::text,curr.identity_ack::text)
    ) v(k,a,b) where a is distinct from b;
  insert into udvab_private.registration_history(registration_id,actor_kind,organizer_id,action,reason_code,affected_fields,transition)
    values(curr.id,case when automatic then 'system' else 'organizer' end,case when not automatic then actor end,
      kind,why,fields,coalesce(delta,'{}'));
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_decisions.'||kind,'registrations',curr.id,
      jsonb_build_object('event',curr.event_id,'system',automatic,'reason',why,'transition',delta));
end $$;

create function udvab_private.queue_first(e public.events,s udvab_private.registration_settings)
returns uuid language sql stable set search_path='' as $$
  select r.id from udvab_private.registrations r where r.event_id=e.id and r.allocation='waitlisted'
    and r.approval_state='approved' and (udvab_private.decision_facts(r,e,s)->>'ready')::boolean
    order by r.queued_at,r.id limit 1
$$;

-- The caller holds the event lock. An oversized eligible head stops the entire pass.
create function udvab_private.advance_queue(e public.events,s udvab_private.registration_settings,actor uuid,manual_id uuid)
returns integer language plpgsql set search_path='' as $$
declare
  moved int:=0; first_id uuid; prior udvab_private.registrations%rowtype;
  used bigint:=udvab_private.used_places(e.id,s.unit); units int;
begin
  if s.event_id is null or coalesce(s.promotion,'manual') is distinct from
    (case when manual_id is null then 'automatic' else 'manual' end) then return 0; end if;
  while moved<20 loop
    first_id:=udvab_private.queue_first(e,s);
    exit when first_id is null or (manual_id is not null and first_id<>manual_id);
    select * into strict prior from udvab_private.registrations where event_id=e.id and id=first_id for update;
    units:=udvab_private.seats(coalesce(prior.managed,prior.imported),s.unit);
    exit when used+units>s.capacity;
    update udvab_private.registrations set allocation='allocated',queued_at=null,updated_at=clock_timestamp() where id=first_id;
    perform udvab_private.decision_log(prior,case when manual_id is null then 'automatic_promotion' else 'manual_promotion' end,
      'queue_order',actor,manual_id is null);
    moved:=moved+1; used:=used+units;
    exit when manual_id is not null;
  end loop;
  return moved;
end $$;

create function udvab_private.place_entry(e public.events,s udvab_private.registration_settings,subject uuid,actor uuid)
returns void language plpgsql set search_path='' as $$
declare
  r udvab_private.registrations%rowtype; facts jsonb; dest text;
begin
  select * into strict r from udvab_private.registrations where id=subject and event_id=e.id for update;
  facts:=udvab_private.decision_facts(r,e,s);
  if (facts->>'ready')::boolean is not true or r.allocation in ('allocated','waitlisted') then return; end if;
  if udvab_private.queue_first(e,s) is null and (s.capacity is null or
      udvab_private.used_places(e.id,s.unit)+(facts->>'units')::int<=s.capacity) then dest:='allocated';
  elsif s.waitlist then dest:='waitlisted';
  else return; end if;
  update udvab_private.registrations set allocation=dest,duplicate_state='cleared',
    queued_at=case when dest='waitlisted' then clock_timestamp() end,updated_at=clock_timestamp() where id=subject;
  perform udvab_private.decision_log(r,dest,'capacity_policy',actor,true);
end $$;

create function udvab_private.evaluate_entry(e public.events,s udvab_private.registration_settings,subject uuid,actor uuid)
returns boolean language plpgsql set search_path='' as $$
declare
  prior udvab_private.registrations%rowtype; facts jsonb;
begin
  select * into strict prior from udvab_private.registrations where id=subject and event_id=e.id for update;
  facts:=udvab_private.decision_facts(prior,e,s);
  if (facts->>'automatic')::boolean then
    update udvab_private.registrations set approval_state='approved',payment_state=facts->>'pay',
      duplicate_state='cleared',updated_at=clock_timestamp() where id=subject;
    perform udvab_private.decision_log(prior,'automatic_approval','approval_policy',actor,true);
    perform udvab_private.place_entry(e,s,subject,actor);
    return true;
  end if;
  return false;
end $$;

create function public.decision_workspace(target uuid,options jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  e public.events%rowtype; s udvab_private.registration_settings%rowtype;
  finance boolean:=udvab_private.registration_allowed('verify_payment',target);
  needle text:=lower(btrim(coalesce(options->>'search','')));
  digits text:=case when needle ~ '^[+0-9 ().-]+$' then regexp_replace(needle,'[^0-9]','','g') end;
  page_no int; used bigint; head uuid;
begin
  if not udvab_private.registration_allowed('view_records',target) then raise insufficient_privilege; end if;
  if jsonb_typeof(options) is distinct from 'object' or octet_length(options::text)>2048 or length(needle)>100
     or coalesce(options->>'page','') !~ '^[1-9][0-9]{0,5}$'
     or options-array['page','search','approval','payment','allocation','withdrawal','blocked','review','sort']<>'{}'::jsonb
    then raise invalid_parameter_value; end if;
  page_no:=(options->>'page')::int;
  select * into strict e from public.events where id=target;
  select * into s from udvab_private.registration_settings where event_id=target;
  used:=udvab_private.used_places(target,s.unit);
  head:=udvab_private.queue_first(e,s);
  return (
    with base as materialized (
      select r.id,r.record_revision,r.entry_type,r.submitted_at,r.updated_at,r.queued_at,r.approval_state,
        r.payment_state,r.allocation,r.withdrawal_state,coalesce(r.managed,r.imported) doc,
        udvab_private.decision_facts(r,e,s) f,
        case when r.allocation='waitlisted' then row_number() over(partition by r.allocation order by r.queued_at,r.id) end pos
      from udvab_private.registrations r where r.event_id=target and udvab_private.record_visible(r)
    ), summary as materialized (
      select *,f->>'pay' as pay,not (f->>'eligible')::boolean as blocked,
        not (f->>'eligible')::boolean or approval_state='pending' or (approval_state='approved' and allocation in ('pending','released'))
        or (f->>'importReview')::boolean or (not (f->>'identity')::boolean and not (f->>'ack')::boolean) as attention
      from base
    ), filtered as (
      select * from summary where
        (coalesce(options->>'approval','')='' or approval_state=options->>'approval')
        and (coalesce(options->>'payment','')='' or pay=options->>'payment')
        and (coalesce(options->>'allocation','')='' or allocation=options->>'allocation')
        and (coalesce(options->>'withdrawal','')='' or withdrawal_state=options->>'withdrawal')
        and (coalesce(options->>'blocked','')='' or blocked::text=options->>'blocked')
        and (coalesce(options->>'review','')='' or attention::text=options->>'review')
        and (needle='' or strpos(id::text,needle)>0 or exists(
          select from (values (doc#>>'{fields,full_name,0}'),(doc#>>'{fields,team_name,0}'),
            (doc#>>'{fields,contact_email,0}'),(doc->>'respondent')) names(val) where strpos(lower(val),needle)>0)
          or exists(select from jsonb_array_elements(doc->'members') m
            where strpos(lower(m->>'name'),needle)>0 or strpos(lower(m->>'email'),needle)>0
            or (digits<>'' and strpos(regexp_replace(m->>'phone','[^0-9]','','g'),digits)>0))
          or (digits<>'' and strpos(regexp_replace(doc#>>'{fields,phone,0}','[^0-9]','','g'),digits)>0))
    ), page_rows as (
      select * from filtered order by case when options->>'sort'='queue' then pos end nulls last,
        case when options->>'sort'='oldest' then submitted_at end,
        case when options->>'sort'='updated' then updated_at end desc,submitted_at desc,id
      limit 10 offset (page_no-1)*10
    )
    select jsonb_build_object('title',e.title,'version',udvab_private.decision_version(target),
      'decide',udvab_private.registration_allowed('decide',target),'finance',finance,
      'policy',s.approval,'method',s.payment,'fee',e.registration_fee::text,'basis',e.fee_basis,
      'requests',coalesce(s.withdrawals and (s.withdraw_until is null or s.withdraw_until>statement_timestamp()),false),
      'unit',s.unit,'capacity',s.capacity,'used',used,'remaining',case when s.capacity is not null then greatest(0,s.capacity-used) end,
      'promotion',s.promotion,'head',head,'count',(select count(*) from filtered),
      'counts',jsonb_build_object('submissions',count(*),'pending',count(*) filter(where approval_state='pending'),
      'approved',count(*) filter(where approval_state='approved'),'rejected',count(*) filter(where approval_state='rejected'),
      'payment_pending',count(*) filter(where pay='pending'),'verified',count(*) filter(where pay='verified'),
      'payment_rejected',count(*) filter(where pay='rejected'),'allocated',count(*) filter(where allocation='allocated'),
      'waitlisted',count(*) filter(where allocation='waitlisted'),'withdrawn',count(*) filter(where withdrawal_state='withdrawn'),
      'attention',count(*) filter(where attention)),
      'rows',coalesce((select jsonb_agg((p.f-'stamp')||jsonb_build_object('id',p.id,'revision',p.record_revision,
        'label',left(coalesce(p.doc#>>'{fields,team_name,0}',p.doc#>>'{fields,full_name,0}'),140),
        'kind',p.entry_type,'submitted',p.submitted_at,'approval',p.approval_state,'allocation',p.allocation,
        'withdrawal',p.withdrawal_state,'position',p.pos,'queued',p.queued_at,'attention',p.attention,
        'reference',case when finance then p.doc#>>'{fields,payment_reference,0}' end,
        'paymentReview',case when finance then (select jsonb_build_object('at',h.created_at,'by',h.organizer_id,
          'action',h.action,'reason',h.reason_code) from udvab_private.registration_history h where h.registration_id=p.id
          and h.action in ('payment_verified','payment_rejected','payment_reversed') order by h.created_at desc,h.id limit 1) end))
        from page_rows p),'[]')) from summary
  );
end $$;

create function public.apply_decision(target uuid,subject uuid,expected uuid,version_token text,
  operation text,reason text,ack_identity boolean,evidence boolean,resolve_conflict boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=udvab_private.authorize_management(null,false);
  e public.events%rowtype; s udvab_private.registration_settings%rowtype;
  r udvab_private.registrations%rowtype;
  payment_op boolean:=operation in ('verify','deny_payment','reverse');
  facts jsonb; act text; moved integer:=0; auto_done boolean:=false; release_place boolean:=false;
  request_open boolean;
begin
  if operation is null or operation not in ('approve','reject','reopen','allocate','promote','evaluate','continue_queue',
    'verify','deny_payment','reverse','withdraw','accept_request','decline_request','reinstate')
    or reason is null or reason not in ('review_complete','policy_requirements','evidence_checked','evidence_mismatch',
      'correction_review','organizer_action','participant_request','queue_order','new_information')
    then raise invalid_parameter_value; end if;
  if not (udvab_private.registration_allowed('view_records',target) and
    udvab_private.registration_allowed(case when payment_op then 'verify_payment' else 'decide' end,target))
    then raise insufficient_privilege; end if;
  select * into strict e from public.events where id=target for update;
  select * into s from udvab_private.registration_settings where event_id=target for share;
  if version_token is distinct from udvab_private.decision_version(target) then raise serialization_failure; end if;
  if operation in ('accept_request','decline_request') and reason not in ('participant_request','policy_requirements','new_information')
    then raise invalid_parameter_value; end if;
  if operation='continue_queue' then
    if reason<>'queue_order' or subject is not null or expected is not null or s.promotion is distinct from 'automatic' then raise invalid_parameter_value; end if;
    moved:=udvab_private.advance_queue(e,s,actor,null);
    return jsonb_build_object('moved',moved,'automatic',false,'changed',moved>0);
  end if;
  select * into r from udvab_private.registrations where id=subject and event_id=target for update;
  if not found or not udvab_private.record_visible(r) then raise insufficient_privilege; end if;
  if expected is distinct from r.record_revision then raise serialization_failure; end if;
  facts:=udvab_private.decision_facts(r,e,s);
  request_open:=coalesce(s.withdrawals and (s.withdraw_until is null or s.withdraw_until>clock_timestamp()),false);
  if r.withdrawal_state='withdrawn' and operation not in ('reinstate','reverse') then raise invalid_parameter_value; end if;
  if payment_op then
    if reason not in ('evidence_checked','evidence_mismatch','new_information','correction_review') then raise invalid_parameter_value; end if;
    if operation='reverse' then
      if r.payment_state not in ('verified','rejected') then raise invalid_parameter_value; end if;
      act:='payment_reversed';
    else
      if (s.payment not in ('venue','upi','external') or s.event_id is null or not udvab_private.policy_matches(s,e)
        or coalesce((facts->>'amount')::numeric,0)<=0 or facts->>'pay'<>'pending'
        or evidence is not true or ((facts->>'reuse')::boolean and resolve_conflict is not true)) then raise invalid_parameter_value; end if;
      if operation='verify' and (facts->'blocks') ?| array['team_size','collection_deferred','member_incomplete','member_structure','provider_review']
        then raise invalid_parameter_value; end if;
      act:=case when operation='verify' then 'payment_verified' else 'payment_rejected' end;
    end if;
    release_place:=operation<>'verify' and r.approval_state='approved';
    update udvab_private.registrations set payment_state=case operation when 'verify' then 'verified'
      when 'deny_payment' then 'rejected' else 'pending' end,
      payment_stamp=case when operation='verify' then facts->>'stamp' end,
      approval_state=case when release_place then 'pending' else approval_state end,
      identity_ack=identity_ack and not release_place,
      allocation=case when release_place then 'released' else allocation end,
      queued_at=case when not release_place then queued_at end,updated_at=clock_timestamp() where id=subject;
  elsif operation='approve' then
    if reason not in ('review_complete','policy_requirements','new_information','correction_review') then raise invalid_parameter_value; end if;
    if r.approval_state<>'pending' or not (facts->>'eligible')::boolean
      or (not (facts->>'identity')::boolean and ack_identity is not true) then raise invalid_parameter_value; end if;
    act:='manual_approval';
    update udvab_private.registrations set approval_state='approved',identity_ack=not (facts->>'identity')::boolean,
      duplicate_state='cleared',payment_state=facts->>'pay',updated_at=clock_timestamp() where id=subject;
  elsif operation in ('reject','reopen','withdraw','accept_request','reinstate') then
    if (operation='reject' and r.approval_state='rejected')
      or (operation='reopen' and r.approval_state='pending')
      or (operation='accept_request' and (r.withdrawal_state<>'requested' or not request_open))
      or (operation='withdraw' and reason='participant_request')
      or (operation='reinstate' and r.withdrawal_state<>'withdrawn') then raise invalid_parameter_value; end if;
    act:=case operation when 'reject' then 'registration_rejected' when 'reopen' then 'decision_reopened'
      when 'withdraw' then 'administrative_withdrawal' when 'accept_request' then 'withdrawal_accepted' else 'reinstated_for_review' end;
    release_place:=r.allocation in ('allocated','waitlisted');
    update udvab_private.registrations set approval_state=case when operation='reject' then 'rejected' else 'pending' end,
      withdrawal_state=case when operation='reinstate' then 'none' when operation in ('withdraw','accept_request') then 'withdrawn' else withdrawal_state end,
      identity_ack=false,queued_at=null,allocation=case when release_place then 'released' else 'pending' end,
      updated_at=clock_timestamp() where id=subject;
  elsif operation='decline_request' then
    if r.withdrawal_state<>'requested' then raise invalid_parameter_value; end if;
    act:='withdrawal_declined';
    update udvab_private.registrations set withdrawal_state='declined',updated_at=clock_timestamp() where id=subject;
  elsif operation='allocate' then
    if not (facts->>'ready')::boolean or r.allocation not in ('pending','released') then raise invalid_parameter_value; end if;
    if reason<>'queue_order' then raise invalid_parameter_value; end if;
    perform udvab_private.place_entry(e,s,subject,actor);
    if exists(select from udvab_private.registrations where id=subject and record_revision=expected) then raise invalid_parameter_value; end if;
  elsif operation='promote' then
    moved:=udvab_private.advance_queue(e,s,actor,subject);
    if reason<>'queue_order' or moved<>1 then raise invalid_parameter_value; end if;
  elsif operation='evaluate' then
    if s.approval is null or s.approval='manual' then raise invalid_parameter_value; end if;
    auto_done:=udvab_private.evaluate_entry(e,s,subject,actor);
  end if;
  if act is not null then perform udvab_private.decision_log(r,act,reason,actor,false); end if;
  if operation='approve' then perform udvab_private.place_entry(e,s,subject,actor); end if;
  if operation in ('verify','decline_request') then auto_done:=udvab_private.evaluate_entry(e,s,subject,actor); end if;
  if release_place or operation in ('verify','decline_request','approve','allocate') then
    moved:=udvab_private.advance_queue(e,s,actor,null);
  end if;
  return jsonb_build_object('automatic',auto_done,'moved',moved,'changed',operation<>'evaluate' or auto_done);
end $$;

-- Called only after a trusted change_record write, never from the observation path.
create function udvab_private.reconsider_entry(prior udvab_private.registrations,e public.events,
  s udvab_private.registration_settings,actor uuid,op text)
returns void language plpgsql set search_path='' as $$
declare
  curr udvab_private.registrations%rowtype;
  a jsonb:=coalesce(prior.managed,prior.imported); b jsonb;
  financial boolean; material boolean; duplicate_block boolean;
begin
  select * into strict curr from udvab_private.registrations where id=prior.id and event_id=e.id for update;
  b:=coalesce(curr.managed,curr.imported);
  financial:=a#>'{fields,full_name}' is distinct from b#>'{fields,full_name}'
    or a#>'{fields,contact_email}' is distinct from b#>'{fields,contact_email}'
    or a#>'{fields,payment_reference}' is distinct from b#>'{fields,payment_reference}'
    or (coalesce(e.fee_basis='participant',false) and udvab_private.seats(a,'participants')<>udvab_private.seats(b,'participants'))
    or a->'respondent' is distinct from b->'respondent';
  duplicate_block:=op in ('duplicate','reopen') and exists(select from udvab_private.record_candidates(curr) c
    where c.state in ('duplicate','review') or c.changed);
  material:=financial or duplicate_block or a->'members' is distinct from b->'members'
    or exists(select from unnest(array['full_name','team_name','contact_email','phone','student_id']) k
      where a->'fields'->k is distinct from b->'fields'->k)
    or udvab_private.record_issues(prior,e,a) is distinct from udvab_private.record_issues(curr,e,b)
    or exists(select from udvab_private.registration_mapping_versions v,jsonb_array_elements(v.mapping->'fields') f,
        jsonb_array_elements(v.snapshot->'questions') q
      where q->>'id'=f->>'id' and v.connection_id=curr.connection_id and v.version_no in (curr.mapping_version,(a->>'mapping_version')::int,(b->>'mapping_version')::int)
        and (f->>'required'='true' or q->>'required'='true')
        and a->'fields'->(f->>'field') is distinct from b->'fields'->(f->>'field'));
  if material and (curr.approval_state<>'pending' or curr.allocation in ('allocated','waitlisted')
      or (financial and curr.payment_state in ('verified','rejected'))) then
    update udvab_private.registrations set approval_state='pending',identity_ack=false,
      duplicate_state=case when duplicate_block then 'review' else 'unchecked' end,
      allocation=case when allocation in ('allocated','waitlisted') then 'released' else allocation end,queued_at=null,
      payment_state=case when financial then 'pending' else payment_state end,
      payment_stamp=case when not financial then payment_stamp end,updated_at=clock_timestamp() where id=curr.id;
    perform udvab_private.decision_log(curr,'material_reconsideration','effective_change',actor,true);
  elsif not material and op in ('distinct','reject','correct','accept') then
    perform udvab_private.evaluate_entry(e,s,curr.id,actor);
  end if;
end $$;

-- Preserve 013 signatures and grants. Return the final revision after all consequences.
create or replace function public.change_record(target uuid,subject uuid,expected uuid,operation text,reason text,payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=udvab_private.authorize_management(null,false);
  e public.events%rowtype; s udvab_private.registration_settings%rowtype;
  r udvab_private.registrations%rowtype; other udvab_private.registrations%rowtype;
  doc jsonb; base jsonb; patch jsonb; m jsonb; k text; val text; pos int:=0;
  affected text[]:='{}'; act text; peer_id_value uuid; candidate record; result uuid;
begin
  if not (udvab_private.registration_allowed('view_records',target) and udvab_private.registration_allowed('manage_records',target))
    then raise insufficient_privilege; end if;
  if operation is null or operation not in ('correct','accept','reject','duplicate','distinct','reopen')
    or reason is null or reason not in ('participant_request','transcription_error','provider_review','shared_contact','duplicate_submission','new_evidence','insufficient_evidence')
    or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>131072
    then raise invalid_parameter_value; end if;
  select * into strict e from public.events where id=target for update;
  select * into s from udvab_private.registration_settings where event_id=target for share;
  select * into r from udvab_private.registrations where id=subject and event_id=target for update;
  if not found or not udvab_private.record_visible(r) then raise insufficient_privilege; end if;
  if expected is distinct from r.record_revision or payload->>'config' is distinct from udvab_private.sync_revision(target)
    then raise serialization_failure; end if;
  base:=coalesce(r.managed,r.imported);
  act:=case operation when 'correct' then 'organizer_correction' when 'accept' then 'proposal_accepted'
    when 'reject' then 'proposal_rejected' else 'pair_'||operation end;

  if operation in ('duplicate','distinct','reopen') then
    if payload-array['config','peer','revision']<>'{}'::jsonb or coalesce(payload->>'peer','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then raise invalid_parameter_value; end if;
    select * into other from udvab_private.registrations where event_id=target and id=(payload->>'peer')::uuid and id<>subject for update;
    if not found or not udvab_private.record_visible(other) then raise insufficient_privilege; end if;
    select * into candidate from udvab_private.record_candidates(r) c where c.peer=other.id;
    if not found or other.record_revision::text is distinct from payload->>'revision' then raise serialization_failure; end if;
    if operation='reopen' then
      if not exists(select from udvab_private.record_pairs where a=least(subject,other.id) and b=greatest(subject,other.id)
        and decision<>'review') then raise invalid_parameter_value; end if;
    elsif candidate.state in ('duplicate','primary','distinct') then raise invalid_parameter_value;
    elsif operation='duplicate' and (cardinality(candidate.signals)=0 or exists(
      select from udvab_private.record_pairs where child in (subject,other.id)
      or (child is not null and subject in (a,b)))) then raise invalid_parameter_value;
    end if;
    peer_id_value:=other.id;
    insert into udvab_private.record_pairs(event_id,a,b,decision,child,evidence)
      values(target,least(subject,other.id),greatest(subject,other.id),case when operation='reopen' then 'review' else operation end,
        case when operation='duplicate' then subject end,candidate.evidence)
      on conflict(a,b) do update set decision=excluded.decision,child=excluded.child,evidence=excluded.evidence;
    affected:=array['duplicate_relationship'];
    update udvab_private.registrations set updated_at=clock_timestamp() where id=other.id;
    insert into udvab_private.registration_history(registration_id,actor_kind,organizer_id,action,reason_code,affected_fields,peer_id)
      values(other.id,'organizer',actor,case when operation='duplicate' then 'pair_primary' else act end,reason,affected,subject);
  else
    perform 1 from udvab_private.registration_members where registration_id=subject for update;
    if not udvab_private.record_visible(r) then raise insufficient_privilege; end if;
    if operation in ('accept','reject') then
      if payload-array['config','key']<>'{}'::jsonb then raise invalid_parameter_value; end if;
      if r.proposed is null or r.proposal_key is null or r.reviewed_key is not null or r.proposal_key::text is distinct from payload->>'key'
        then raise serialization_failure; end if;
      affected:=array['provider_proposal'];
      if operation='accept' then doc:=r.proposed; end if;
    else
      if payload-array['config','fields','members']<>'{}'::jsonb or jsonb_typeof(payload->'fields') is distinct from 'object'
        then raise invalid_parameter_value; end if;
      doc:=base;
      for k,patch in select * from jsonb_each(payload->'fields') loop
        if k not in ('full_name','team_name','phone','contact_email','institution','university','department','course','academic_year','semester','student_id','city')
          or (k='team_name' and r.entry_type<>'team') or jsonb_typeof(patch)<>'string' then raise invalid_parameter_value; end if;
        val:=btrim(patch#>>'{}');
        if length(val)>254 or val ~ '[[:cntrl:]]' or (val<>'' and (
          (k='contact_email' and val !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$') or
          (k='phone' and (val !~ '^[+0-9 ().-]+$' or length(regexp_replace(val,'[^0-9]','','g')) not between 7 and 15))))
          then raise invalid_parameter_value; end if;
        doc:=case when val='' then doc#-array['fields',k] else jsonb_set(doc,array['fields',k],jsonb_build_array(val)) end;
      end loop;
      if payload?'members' then
        if r.entry_type<>'team' or jsonb_typeof(payload->'members')<>'array' then raise invalid_parameter_value; end if;
        doc:=jsonb_set(doc,'{members}','[]');
        for m in select jsonb_array_elements(payload->'members') loop
          pos:=pos+1;
          if pos>=coalesce(e.maximum_team_size,1) then raise invalid_parameter_value; end if;
          if jsonb_typeof(m)<>'object' or m-array['name','email','phone']<>'{}'::jsonb or
            exists(select from jsonb_each(m) z where jsonb_typeof(z.value)<>'string' or length(z.value#>>'{}')>254 or z.value#>>'{}' ~ '[[:cntrl:]]')
            or nullif(btrim(m->>'name'),'') is null then raise invalid_parameter_value; end if;
          doc:=jsonb_insert(doc,array['members','-1'],jsonb_strip_nulls(jsonb_build_object('slot',pos,'name',btrim(m->>'name'),
            'email',nullif(lower(btrim(m->>'email')),''),'phone',nullif(btrim(m->>'phone'),''))),true);
        end loop;
      end if;
      if doc=base then raise invalid_parameter_value; end if;
    end if;

    if doc is not null then
      if udvab_private.record_locked(subject) or s.event_id is null or not udvab_private.policy_matches(s,e)
        then raise insufficient_privilege; end if;
      if reason='participant_request' and (not s.modifications or s.modify_until<=clock_timestamp()) then raise invalid_parameter_value; end if;
      if jsonb_typeof(doc->'fields') is distinct from 'object' or jsonb_typeof(doc->'members') is distinct from 'array'
        or (operation='accept' and (
          (r.entry_type='team' and coalesce(e.participation_type,'') not in ('Team','Individual or team'))
          or (r.entry_type='individual' and coalesce(e.participation_type,'') not in ('Individual','Individual or team'))))
        or (operation='accept' and udvab_private.record_issues(r,e,doc) && array['missing_required','member_incomplete','team_size','invalid_phone'])
        then raise invalid_parameter_value; end if;
      if doc->'members' is distinct from base->'members' and coalesce(e.participation_type,'') not in ('Team','Individual or team')
        then raise invalid_parameter_value; end if;
      if doc->'members' is distinct from base->'members' or operation='accept' then
        if (r.entry_type='individual' and jsonb_array_length(doc->'members')<>0)
          or (r.entry_type='team' and jsonb_array_length(doc->'members')+1>coalesce(e.maximum_team_size,1))
          or exists(select from jsonb_array_elements(doc->'members') x where nullif(x->>'phone','') is not null
            and (x->>'phone' !~ '^[+0-9 ().-]+$' or length(regexp_replace(x->>'phone','[^0-9]','','g')) not between 7 and 15
              or length(x->>'phone')>254))
          or exists(select from jsonb_array_elements(doc->'members') x where nullif(x->>'email','') is not null
            and (x->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(x->>'email')>254))
          then raise invalid_parameter_value; end if;
        update udvab_private.registration_members set membership='removed',provider_slot=null,unverified_details=null,updated_at=clock_timestamp()
          where registration_id=subject and membership='pending' and member_role='member'
            and provider_slot>jsonb_array_length(doc->'members');
        for m in select jsonb_array_elements(doc->'members') loop
          insert into udvab_private.registration_members(registration_id,member_role,membership,provider_slot,unverified_details)
            values(subject,'member','pending',(m->>'slot')::int,m)
            on conflict(registration_id,provider_slot) where provider_slot is not null do update
            set unverified_details=excluded.unverified_details,updated_at=clock_timestamp()
            where registration_members.membership='pending' and registration_members.member_role='member';
          if not found then raise invalid_parameter_value; end if;
        end loop;
      end if;
      update udvab_private.registration_members set unverified_details=jsonb_build_object('name',doc#>'{fields,full_name,0}',
        'email',coalesce(doc#>'{fields,contact_email,0}',doc->'respondent'),'phone',doc#>'{fields,phone,0}'),updated_at=clock_timestamp()
        where registration_id=subject and membership='pending' and provider_slot=0 and member_role in ('leader','individual');
      if not found then raise invalid_parameter_value; end if;
      affected:=affected||array(select name from (
        select jsonb_object_keys(doc->'fields') name union select jsonb_object_keys(base->'fields')
      ) keys where doc->'fields'->name is distinct from base->'fields'->name);
      if doc->'members' is distinct from base->'members' then affected:=array_append(affected,'team_members'); end if;
      if doc->'respondent' is distinct from base->'respondent' then affected:=array_append(affected,'respondent'); end if;
    end if;
  end if;
  update udvab_private.registrations set managed=coalesce(doc,managed),
    reviewed_key=case when operation in ('accept','reject') then proposal_key else reviewed_key end,
    updated_at=clock_timestamp() where id=subject and event_id=target returning record_revision into result;
  insert into udvab_private.registration_history(registration_id,actor_kind,organizer_id,action,reason_code,affected_fields,peer_id)
    values(subject,'organizer',actor,act,reason,affected,peer_id_value);
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_records.'||act,'registrations',subject,jsonb_build_object('event',target,'fields',affected,'reason',reason));
  perform udvab_private.reconsider_entry(r,e,s,actor,operation);
  if peer_id_value is not null then perform udvab_private.reconsider_entry(other,e,s,actor,operation); end if;
  perform udvab_private.advance_queue(e,s,actor,null);
  select record_revision into strict result from udvab_private.registrations where id=subject;
  return result;
end $$;

create or replace function public.record_detail(target uuid,subject uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  r udvab_private.registrations%rowtype;
  e public.events%rowtype;
  s udvab_private.registration_settings%rowtype;
  doc jsonb; proposal jsonb; effective_pay text; live_issues text[]; proposed_issues text[];
begin
  if not udvab_private.registration_allowed('view_records',target) then raise insufficient_privilege; end if;
  select * into r from udvab_private.registrations where event_id=target and id=subject;
  if not found or not udvab_private.record_visible(r) then return null; end if;
  select * into strict e from public.events where id=target;
  select * into s from udvab_private.registration_settings where event_id=target;
  doc:=coalesce(r.managed,r.imported);
  if r.proposal_key is distinct from r.reviewed_key then proposal:=r.proposed; end if;
  effective_pay:=udvab_private.decision_facts(r,e,s)->>'pay';
  live_issues:=udvab_private.record_issues(r,e,doc);
  proposed_issues:=case when proposal is null then '{}'::text[] else udvab_private.record_issues(r,e,proposal) end;
  if not udvab_private.registration_allowed('verify_payment',target) then
    if doc#>'{fields,payment_reference}' is distinct from proposal#>'{fields,payment_reference}' and proposal is not null then
      proposal:=jsonb_set(proposal,'{fields,payment_reference}',jsonb_build_array('Changed · restricted'));
    else proposal:=proposal#-'{fields,payment_reference}'; end if;
    doc:=doc#-'{fields,payment_reference}';
    r.imported:=r.imported#-'{fields,payment_reference}';
  end if;
  return jsonb_build_object('decision',jsonb_build_object('approval',r.approval_state,'payment',
    effective_pay,'allocation',r.allocation,'withdrawal',r.withdrawal_state),'id',r.id,'title',e.title,'kind',r.entry_type,'revision',r.record_revision,
    'config',udvab_private.sync_revision(target),'manage',udvab_private.registration_allowed('manage_records',target),
    'locked',udvab_private.record_locked(subject) or not udvab_private.policy_matches(s,e) or s.event_id is null,
    'requests',coalesce(s.modifications and (s.modify_until is null or s.modify_until>statement_timestamp()),false),
    'multiple',s.multiple,'min',coalesce(e.minimum_team_size,1),'max',coalesce(e.maximum_team_size,1),
    'submitted',r.submitted_at,'received',r.received_at,'observed',r.response_updated_at,'updated',r.updated_at,
    'synced',(select max(h.created_at) from udvab_private.registration_history h where h.registration_id=subject and h.actor_kind='import'),
    'source',(select snapshot->>'title' from udvab_private.registration_forms where id=r.connection_id),
    'labels',coalesce((select jsonb_object_agg(f->>'field',q->>'title' order by v.version_no)
      from udvab_private.registration_mapping_versions v,jsonb_array_elements(v.mapping->'fields') f,
        jsonb_array_elements(v.snapshot->'questions') q where v.connection_id=r.connection_id and
        v.version_no in (r.mapping_version,(doc->>'mapping_version')::int,(proposal->>'mapping_version')::int)
        and q->>'id'=f->>'id' and f->>'field' like 'custom%'),'{}'),
    'original',r.imported-'identity','effective',doc-array['identity','mapping_version'],
    'proposal',proposal-array['identity','mapping_version'],'key',case when proposal is not null then r.proposal_key end,
    'issues',live_issues,'requested',r.correction_state='requested','reasons',r.review_reasons,
    'proposalIssues',proposed_issues,
    'pairs',coalesce((select jsonb_agg(to_jsonb(c)-'evidence' order by c.peer) from udvab_private.record_candidates(r) c),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object('when',h.created_at,'actor',h.actor_kind,
      'organizer',h.organizer_id,'action',h.action,'reason',h.reason_code,'fields',h.affected_fields,'transition',h.transition,'peer',h.peer_id)
      order by h.created_at desc,h.id) from udvab_private.registration_history h where h.registration_id=subject),'[]'));
end $$;

revoke all on function udvab_private.pay_key(jsonb),
  udvab_private.decision_version(uuid),
  udvab_private.seats(jsonb,text),
  udvab_private.used_places(uuid,text),
  udvab_private.decision_facts(udvab_private.registrations,public.events,udvab_private.registration_settings),
  udvab_private.decision_log(udvab_private.registrations,text,text,uuid,boolean),
  udvab_private.queue_first(public.events,udvab_private.registration_settings),
  udvab_private.advance_queue(public.events,udvab_private.registration_settings,uuid,uuid),
  udvab_private.place_entry(public.events,udvab_private.registration_settings,uuid,uuid),
  udvab_private.evaluate_entry(public.events,udvab_private.registration_settings,uuid,uuid),
  udvab_private.reconsider_entry(udvab_private.registrations,public.events,udvab_private.registration_settings,uuid,text),
  public.decision_workspace(uuid,jsonb),
  public.apply_decision(uuid,uuid,uuid,text,text,text,boolean,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.decision_workspace(uuid,jsonb),
  public.apply_decision(uuid,uuid,uuid,text,text,text,boolean,boolean,boolean) to authenticated;
commit;
