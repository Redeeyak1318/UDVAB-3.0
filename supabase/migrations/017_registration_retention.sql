begin;
-- 017. No existing registration is modified at installation.
create table udvab_private.retention_policy(
 event_id uuid primary key references public.events(id) on delete restrict,
 days integer check(days between 1 and 3650),
 revision uuid not null default gen_random_uuid(),
 challenge uuid, snapshot bytea, deadline timestamptz,
 check ((challenge is null)=(snapshot is null) and (challenge is null)=(deadline is null))
);
create table udvab_private.retention_log(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete restrict,
 actor uuid not null references public.admin_members(user_id) on delete restrict,
 occurred timestamptz not null default clock_timestamp(),
 scope text not null check(scope in ('policy','single','batch')),
 reason text not null check(reason in ('configuration','request','retention','minimization')),
 days integer, entries integer not null default 0 check(entries between 0 and 25),
 people integer not null default 0, approved integer not null default 0,
 verified integer not null default 0, admitted integer not null default 0,
 places integer not null default 0, teams integer not null default 0,
 passes integer not null default 0, suppressed integer not null default 0
);
create index retention_recent on udvab_private.retention_log(event_id,occurred desc,id);
-- The key is independent of server signing credentials. Pin its identity so
-- losing or replacing the Vault value fails closed instead of restoring data.
create table udvab_private.retention_key(
 singleton boolean primary key check(singleton), secret_id uuid not null, verifier bytea not null
);
create table udvab_private.retention_suppression(
 tag bytea primary key check(octet_length(tag)=32)
);
do $$
declare material text:=encode(extensions.gen_random_bytes(32),'hex'); t text;
begin
 foreach t in array array['retention_policy','retention_log','retention_key','retention_suppression'] loop
   execute format('alter table udvab_private.%I enable row level security',t);
   execute format('revoke all on udvab_private.%I from public,anon,authenticated,service_role',t);
 end loop;
 insert into udvab_private.retention_key values(true,vault.create_secret(material,'udvab_retention_v1'),sha256(decode(material,'hex')));
end $$;

create function udvab_private.retention_tag(source uuid, repair text) returns bytea
language plpgsql stable set search_path='' as $$
declare secret text; form text;
begin
 select v.decrypted_secret into secret from udvab_private.retention_key k join vault.decrypted_secrets v on v.id=k.secret_id
 where k.verifier=sha256(decode(v.decrypted_secret,'hex'));
 select form_id into form from udvab_private.registration_forms where id=source;
 if secret is null or form is null or repair is null then raise exception 'Suppression unavailable'; end if;
 return extensions.hmac(convert_to(jsonb_build_array('retention-v1',form,repair)::text,'UTF8'),decode(secret,'hex'),'sha256');
end $$;
-- Exactly the provider key in src/lib/google/responses.ts (compact JSON).
create function udvab_private.retention_repair(provider text) returns text
language sql immutable strict set search_path='' as $$
 select encode(sha256(convert_to('["provider",'||to_json(provider)::text||']','UTF8')),'hex')
$$;
create function udvab_private.skip_retired_failure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from udvab_private.retention_suppression where tag=udvab_private.retention_tag(new.connection_id,new.failure_key))
 then return null; end if;
 return new;
end $$;
create trigger skip_retired before insert on udvab_private.sync_failures for each row execute function udvab_private.skip_retired_failure();

-- Preserve every occupied place, even if an event is later reopened.
create or replace function udvab_private.used_places(target uuid,unit_name text) returns bigint language sql stable set search_path='' as $$
 select coalesce(sum(udvab_private.seats(coalesce(managed,imported),unit_name)),0)
   + (select coalesce(sum(case when unit_name='teams' then teams else places end),0)
      from udvab_private.retention_log where event_id=target)
 from udvab_private.registrations where event_id=target and allocation='allocated'
$$;

-- Original 012 importer, with suppression ahead of matching and writes.
create or replace function udvab_private.import_observation(job udvab_private.registration_sync_runs, target uuid,
  item jsonb, allow_multiple boolean) returns text language plpgsql set search_path='' as $$
declare
  prior udvab_private.registrations%rowtype;
  payload jsonb:=item->'data';
  reasons text[]:=array(select jsonb_array_elements_text(item->'reasons'));
  keys text[]:=array(select encode(sha256(convert_to(target::text||':'||addr,'UTF8')),'hex')
    from jsonb_array_elements_text(item->'contacts') addr);
  member jsonb;
  category text;
  action_name text;
  overlap_ids uuid[];
  suppressed_tag bytea;
begin
  suppressed_tag:=udvab_private.retention_tag(job.connection_id,udvab_private.retention_repair(item->>'id'));
  if exists(select from udvab_private.retention_suppression where tag=suppressed_tag) then
    insert into udvab_private.sync_observations(run_id,observation) values(job.id,
      encode(sha256(suppressed_tag||uuid_send(job.id)||convert_to(item->>'observation','UTF8')),'hex')) on conflict do nothing;
    if not found then return 'repeat'; end if;
    return 'unchanged';
  end if;
  insert into udvab_private.sync_observations(run_id,observation) values(job.id,item->>'observation')
    on conflict do nothing;
  if not found then return 'repeat'; end if;
  select * into prior from udvab_private.registrations where connection_id=job.connection_id
    and response_id=item->>'id' for update;
  if prior.id is not null then
    if prior.anonymized_at is not null or prior.import_state='anonymized' or prior.imported is null
      or exists(select from udvab_private.registration_members where registration_id=prior.id and anonymized_at is not null)
      or (item->>'updated') collate "C" < prior.provider_updated collate "C" then return 'unchanged'; end if;
    if prior.provider_created<>item->>'created' then action_name:='creation_conflict';
    elsif coalesce((prior.proposed->>'mapping_version')::integer,prior.mapping_version)<>job.mapping_version then
      action_name:='mapping_changed';
    elsif prior.response_hash=item->>'hash' then
      if prior.provider_updated<>item->>'updated' then
        update udvab_private.registrations set provider_updated=item->>'updated',
          response_updated_at=(item->>'updated')::timestamptz,updated_at=clock_timestamp() where id=prior.id;
      end if;
      return 'unchanged';
    elsif prior.provider_updated=item->>'updated' then action_name:='timestamp_conflict';
    else action_name:='edited_response'; end if;
    category:=case when action_name='edited_response' then 'edited' else 'review' end;
    if action_name in ('edited_response','mapping_changed') then
      if prior.imported->'respondent' is distinct from payload->'respondent' then reasons:=array_append(reasons,'identity_changed'); end if;
      if prior.entry_type='team' and action_name='edited_response' and
          (prior.imported->'members' is distinct from payload->'members' or
           prior.imported#>'{fields,team_name}' is distinct from payload#>'{fields,team_name}')
        then reasons:=array_append(reasons,'team_edit'); end if;
      if action_name='edited_response' and prior.imported#>'{fields,payment_reference}' is distinct from payload#>'{fields,payment_reference}'
        then reasons:=array_append(reasons,'payment_edit'); end if;
      update udvab_private.registrations set proposed=payload||jsonb_build_object('mapping_version',job.mapping_version),provider_updated=item->>'updated',
        response_updated_at=(item->>'updated')::timestamptz,response_hash=item->>'hash',
        contact_keys=array(select distinct x from unnest(keys||array(
          select encode(sha256(convert_to(target::text||':'||lower(unverified_details->>'email'),'UTF8')),'hex')
          from udvab_private.registration_members where registration_id=prior.id)) x where x is not null),
        updated_at=clock_timestamp() where id=prior.id;
    else
      if action_name=any(prior.review_reasons) then return 'unchanged'; end if;
      keys:='{}';
    end if;
    reasons:=array_append(reasons||prior.review_reasons,action_name);
  else
    category:='new';
    action_name:='imported';
    if (payload->>'deferred')::boolean then reasons:=array_append(reasons,'team_pending'); end if;
    insert into udvab_private.registrations(event_id,connection_id,response_id,submitted_at,response_updated_at,
      entry_type,mapping_version,provider_created,provider_updated,response_hash,imported,contact_keys)
    values(target,job.connection_id,item->>'id',(item->>'created')::timestamptz,(item->>'updated')::timestamptz,
      item->>'entry',job.mapping_version,item->>'created',item->>'updated',item->>'hash',payload,keys)
    returning * into prior;
    insert into udvab_private.registration_members(registration_id,member_role,membership,provider_slot,unverified_details)
      values(prior.id,case when prior.entry_type='team' then 'leader' else 'individual' end,'pending',0,
        jsonb_build_object('email',payload->'respondent','name',payload#>'{fields,full_name,0}'));
    for member in select jsonb_array_elements(payload->'members') loop
      insert into udvab_private.registration_members(registration_id,member_role,membership,provider_slot,unverified_details)
        values(prior.id,'member','pending',(member->>'slot')::integer,member);
    end loop;
  end if;
  if cardinality(keys)>0 then
    select array_agg(r.id) into overlap_ids from udvab_private.registrations r
      where r.event_id=target and r.id<>prior.id and r.anonymized_at is null and r.contact_keys && keys
        and (not allow_multiple or r.entry_type='team' or prior.entry_type='team');
    if overlap_ids is not null then
      reasons:=array_append(reasons,'possible_duplicate');
      update udvab_private.registrations set import_state='review',
        review_reasons=array_append(review_reasons,'possible_duplicate'),updated_at=clock_timestamp()
        where id=any(overlap_ids) and not ('possible_duplicate'=any(review_reasons));
    end if;
  end if;
  update udvab_private.registrations set import_state='review',review_reasons=array(select distinct unnest(reasons)),
    updated_at=clock_timestamp() where id=prior.id;
  insert into udvab_private.registration_history(registration_id,actor_kind,action)
    values(prior.id,'import',action_name);
  return category;
end $$;

create function udvab_private.retention_block(r udvab_private.registrations,e public.events,s udvab_private.registration_settings)
returns text language plpgsql stable set search_path='' as $$
declare facts jsonb;
begin
 if not udvab_private.record_visible(r) then return 'Protected record'; end if;
 if r.allocation='waitlisted' then return 'Waiting list'; end if;
 if r.withdrawal_state='requested' or r.correction_state='requested' or r.proposal_key is distinct from r.reviewed_key
   or r.review_reasons && array['timestamp_conflict','creation_conflict']
   or exists(select from udvab_private.registration_members where registration_id=r.id and membership='removal_requested')
   then return 'Unresolved request or correction'; end if;
 if r.approval_state='approved' and r.allocation='pending' and r.withdrawal_state<>'withdrawn'
   then return 'Allocation pending'; end if;
 if r.approval_state='pending' and r.withdrawal_state<>'withdrawn' and r.duplicate_state<>'duplicate'
   then return 'Approval pending'; end if;
 if exists(select from udvab_private.record_pairs where (a=r.id or b=r.id) and decision='duplicate' and child<>r.id)
   then return 'Review duplicate child first'; end if;
 if r.duplicate_state='review' or exists(select from udvab_private.record_candidates(r) c where c.changed or c.state='review')
   then return 'Duplicate review'; end if;
 if exists(select from udvab_private.registration_outbox where registration_id=r.id and state='processing')
   then return 'Delivery claimed — reconcile first'; end if;
 if s.event_id is null or not udvab_private.policy_matches(s,e) or e.registration_fee is null then return 'Check payment policy'; end if;
 if exists(select from udvab_private.notification_attempts a join udvab_private.registration_outbox o on o.id=a.notification_id
   where o.registration_id=r.id and a.reserved_at>statement_timestamp()-interval '24 hours')
   then return 'Delivery rate window — retry after 24 hours'; end if;
 facts:=udvab_private.decision_facts(r,e,s);
 if facts->'blocks' ?| array['verification_stale','reference_conflict','fee_incomplete','member_structure','policy_incomplete']
   or (e.registration_fee>0 and (facts->>'pay' not in ('verified','rejected') or
     (facts->>'pay'='rejected' and r.approval_state='approved') or (facts->>'reuse')::boolean))
   then return 'Payment or roster reconciliation'; end if;
 return null;
end $$;

create function udvab_private.retention_operation(msg jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
 op text:=msg->>'op'; target uuid:=(msg->>'event')::uuid;
 actor_v uuid:=udvab_private.authorize_management('owner',op='confirm');
 scope_v text:=msg->>'scope'; why text:=msg->>'reason'; subject uuid:=(msg->>'subject')::uuid;
 e public.events%rowtype; s udvab_private.registration_settings%rowtype; p udvab_private.retention_policy%rowtype;
 reason_v text; due timestamptz; ids uuid[]; n integer; payload jsonb; version_v bytea; reviewed jsonb;
 now_v timestamptz; history_v jsonb; totals jsonb; next_days integer; page_v integer;
 people_v integer; passes_v integer; queued_v integer; admitted_v integer; approved_v integer;
 verified_v integer; places_v integer; teams_v integer; saved integer; token uuid;
begin
 if actor_v::text is distinct from msg->>'actor' or op is null or op not in ('view','policy','preview','confirm')
   or coalesce(auth.jwt()->>'session_id','')='' then raise insufficient_privilege; end if;
 select * into strict e from public.events where id=target for update;
 select * into s from udvab_private.registration_settings where event_id=target for share;
 select * into p from udvab_private.retention_policy where event_id=target for update;
 now_v:=clock_timestamp();
 if op='policy' then
   if p.revision::text is distinct from msg->>'revision' then raise serialization_failure; end if;
   if not (msg?'days') then raise invalid_parameter_value; end if;
   next_days:=(msg->>'days')::integer;
   insert into udvab_private.retention_policy(event_id,days) values(target,next_days)
   on conflict(event_id) do update set days=excluded.days,revision=gen_random_uuid(),challenge=null,snapshot=null,deadline=null;
   insert into udvab_private.retention_log(event_id,actor,scope,reason,days) values(target,actor_v,'policy','configuration',next_days);
   insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor_v,'registration_retention.policy','events',target,jsonb_build_object('days',next_days));
   return '{"status":"saved"}';
 end if;
 due:=e.ends_at+interval '24 hours'*coalesce(p.days,0);
 reason_v:=case
   when e.schedule_override='postponed' then 'Postponed — awaiting a confirmed end'
   when e.schedule_override='cancelled' or e.registration_status_override='cancelled' then 'Cancelled — completion not established'
   when e.ends_at is null or e.starts_at is null or not isfinite(e.ends_at) then 'Missing confirmed event dates'
   when e.starts_at>now_v then 'Event has not started'
   when e.ends_at>now_v then 'Event in progress'
   when due>now_v then 'Retention period has not elapsed'
   when exists(select from udvab_private.registration_sync_runs j join udvab_private.registration_forms f on j.connection_id=f.id
     where f.event_id=target and j.outcome='running') then 'Finish synchronization first'
   when exists(select from udvab_private.registrations r where r.event_id=target and r.allocation='waitlisted')
     then 'Resolve the event waiting list first'
   end;
 if op='view' then
   page_v:=least(1000000,greatest(1,coalesce((msg->>'page')::int,1)));
   select coalesce(jsonb_agg(h),'[]') into history_v from
    (select occurred,scope,reason,days,entries,people,admitted from udvab_private.retention_log where event_id=target
     order by occurred desc,id limit 12) h;
   select jsonb_build_object('entries',coalesce(sum(entries),0),'people',coalesce(sum(people),0),
     'approved',coalesce(sum(approved),0),'verified',coalesce(sum(verified),0),'admitted',coalesce(sum(admitted),0),
     'allocated',coalesce(sum(places),0)) into totals from udvab_private.retention_log where event_id=target;
   with roster as materialized (
     select r.id,coalesce(reason_v,udvab_private.retention_block(r,e,s)) blocker,
       udvab_private.seats(coalesce(r.managed,r.imported),'participants') people
     from udvab_private.registrations r where r.event_id=target
   )
   select jsonb_build_object('title',e.title,'days',p.days,'revision',p.revision,'page',page_v,'total',count(*),
     'end',case when e.schedule_override is null and e.registration_status_override is distinct from 'cancelled' and isfinite(e.ends_at) then e.ends_at end,
     'due',case when e.schedule_override is null and e.registration_status_override is distinct from 'cancelled' and isfinite(due) then due end,
     'blocked',count(blocker),'eligible',count(*)-count(blocker),'gate',reason_v,'history',history_v,'totals',totals,
     'rows',coalesce((select jsonb_agg(q order by q.id) from (select * from roster order by id limit 25 offset (page_v-1)*25) q),'[]'))
     into payload from roster;
   return payload;
 end if;
 if scope_v is null or scope_v not in ('single','batch') or (scope_v='single')<>(subject is not null)
   or (scope_v='batch' and why='request') or why is null or why not in ('request','retention','minimization') then raise invalid_parameter_value; end if;
 if reason_v is not null then raise serialization_failure; end if;
 if op='preview' and p.event_id is null then
   insert into udvab_private.retention_policy(event_id) values(target) returning * into p;
 end if;
 if op='confirm' and (p.challenge is null or p.challenge::text is distinct from msg->>'token' or p.deadline<=now_v
   or msg->>'typed' is distinct from 'ANONYMIZE' or msg->'ack' is distinct from 'true'::jsonb)
   then raise serialization_failure; end if;
 with roster as materialized (
   select r.id,udvab_private.retention_block(r,e,s) blocker from udvab_private.registrations r
    where r.event_id=target and (subject is null or r.id=subject)
 )
 select array(select id from roster where blocker is null order by id limit 25),
   jsonb_build_object('blocked',count(blocker),'remaining',count(*)-count(blocker))
 into ids,payload from roster;
 n:=cardinality(ids);
 if n=0 then raise serialization_failure; end if;
 perform 1 from udvab_private.registrations where id=any(ids) order by id for update;
 perform 1 from udvab_private.registration_members where registration_id=any(ids) order by id for update;
 perform 1 from udvab_private.registration_outbox where registration_id=any(ids) order by id for update;
 if exists(select from udvab_private.registrations r where r.id=any(ids) and udvab_private.retention_block(r,e,s) is not null)
 then raise serialization_failure; end if;
 select sum(udvab_private.seats(coalesce(managed,imported),'participants')),count(*) filter(where approval_state='approved'),
  count(*) filter(where payment_state='verified'),count(*) filter(where allocation='allocated'),
  coalesce(sum(udvab_private.seats(coalesce(managed,imported),'participants')) filter(where allocation='allocated'),0)
  into people_v,approved_v,verified_v,teams_v,places_v from udvab_private.registrations where id=any(ids) and event_id=target;
 select count(*) into passes_v from udvab_private.entry_passes where registration_id=any(ids);
 select count(*) into queued_v from udvab_private.registration_outbox where registration_id=any(ids) and state in ('queued','awaiting','failed');
 select count(*) into admitted_v from udvab_private.entry_visits v join udvab_private.registration_members m on m.id=v.person
   where v.registration_id=any(ids) and v.reversed is null and v.occupant=m.occupant and m.membership<>'removed';
 reviewed:=payload||jsonb_build_object('scope',scope_v,'subject',subject,'reason',why,'entries',n,'people',people_v,
   'passes',passes_v,'queued',queued_v,'admitted',admitted_v,'title',e.title,'approved',approved_v,'verified',verified_v,'allocated',places_v);
 -- Only a digest of the reviewed state persists. No participant list or answers in preview storage.
 version_v:=sha256(convert_to(jsonb_build_array(reviewed,target,actor_v,auth.jwt()->>'session_id',
   (select updated_at from public.admin_members where user_id=actor_v),e.updated_at,s.revision,p.revision,
   udvab_private.sync_revision(target),udvab_private.decision_version(target),
   (select jsonb_agg(jsonb_build_array(id,record_revision) order by id) from udvab_private.registrations where id=any(ids)),
   (select jsonb_agg(jsonb_build_array(id,occupant,updated_at,membership,account_id,verified_email,unverified_details) order by id)
      from udvab_private.registration_members where registration_id=any(ids)),
   (select jsonb_agg(jsonb_build_array(id,revoked) order by id) from udvab_private.entry_passes where registration_id=any(ids)),
   (select jsonb_agg(jsonb_build_array(id,reversed) order by id) from udvab_private.entry_visits where registration_id=any(ids)),
   (select jsonb_agg(jsonb_build_array(id,state,attempts) order by id) from udvab_private.registration_outbox where registration_id=any(ids))
   )::text,'UTF8'));
 if op='preview' then
   token:=gen_random_uuid();
   update udvab_private.retention_policy set challenge=token,snapshot=version_v,deadline=now_v+interval '5 minutes' where event_id=target;
   return reviewed||jsonb_build_object('token',token,'expires',now_v+interval '5 minutes');
 end if;
 if version_v is distinct from p.snapshot or p.deadline<=clock_timestamp() then raise serialization_failure; end if;
 perform udvab_private.authorize_management('owner',true);
 update udvab_private.retention_policy set challenge=null,snapshot=null,deadline=null where event_id=target;

 insert into udvab_private.retention_suppression(tag)
 select udvab_private.retention_tag(connection_id,udvab_private.retention_repair(response_id))
 from udvab_private.registrations where id=any(ids) and event_id=target;
 get diagnostics saved=row_count;
 if saved<>n then raise serialization_failure; end if;
 delete from udvab_private.sync_failures f using udvab_private.registrations r
  where r.id=any(ids) and f.connection_id=r.connection_id and f.failure_key=udvab_private.retention_repair(r.response_id);
 -- Rekey attributable observations in place so resuming a failed traversal
 -- still recognizes exact retries without retaining a plain response hash.
 update udvab_private.sync_observations o set observation=encode(sha256(
   udvab_private.retention_tag(r.connection_id,udvab_private.retention_repair(r.response_id))||
   uuid_send(j.id)||convert_to(o.observation,'UTF8')),'hex')
 from udvab_private.registration_sync_runs j,udvab_private.registrations r
  where r.id=any(ids) and j.connection_id=r.connection_id and j.id=o.run_id and j.outcome<>'running'
    and o.observation=encode(sha256(convert_to('['||to_json(r.response_id)::text||','||to_json(r.provider_updated)::text||','||
       to_json(r.response_hash)::text||']','UTF8')),'hex');
 delete from udvab_private.notification_attempts a using udvab_private.registration_outbox o
  where a.notification_id=o.id and o.registration_id=any(ids);
 delete from udvab_private.registration_outbox where registration_id=any(ids);
 delete from udvab_private.entry_passes where registration_id=any(ids);
 delete from udvab_private.entry_visits where registration_id=any(ids);
 delete from udvab_private.record_pairs where a=any(ids) or b=any(ids);
 update udvab_private.registration_history set peer_id=null where peer_id=any(ids) and not (registration_id=any(ids));
 delete from udvab_private.registration_history where registration_id=any(ids);
 delete from udvab_private.registration_members where registration_id=any(ids);
 delete from udvab_private.registrations where event_id=target and id=any(ids);
 get diagnostics saved=row_count;
 if saved<>n then raise serialization_failure; end if;
 insert into udvab_private.retention_log(event_id,actor,scope,reason,days,entries,people,approved,verified,admitted,places,teams,passes,suppressed)
 values(target,actor_v,scope_v,why,p.days,n,people_v,approved_v,verified_v,admitted_v,places_v,teams_v,passes_v,queued_v);
 insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
 values(actor_v,'registration_retention.anonymized','events',target,jsonb_build_object('entries',n,'scope',scope_v,'reason',why));
 return jsonb_build_object('status','completed','count',n);
end $$;

create function public.registration_retention(envelope text,signature text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text; msg jsonb; stamp bigint;
begin
 if auth.uid() is null or envelope is null or octet_length(envelope)>2048 or signature is null
    or signature !~ '^[0-9a-f]{64}$' or
    has_column_privilege('anon','vault.decrypted_secrets','decrypted_secret','SELECT') or
    has_column_privilege('authenticated','vault.decrypted_secrets','decrypted_secret','SELECT')
    then raise insufficient_privilege; end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='udvab_form_signing_key';
 if secret is null or secret !~ '^[0-9a-f]{64}$' or sha256(decode(signature,'hex')) is distinct from
    sha256(extensions.hmac(convert_to('udvab-retention-v1:'||envelope,'UTF8'),convert_to(secret,'UTF8'),'sha256'))
    then raise insufficient_privilege; end if;
 msg:=envelope::jsonb;
 stamp:=floor(extract(epoch from clock_timestamp()));
 if (msg->>'expires')::bigint between stamp and stamp+60 then
   return udvab_private.retention_operation(msg);
 end if;
 raise insufficient_privilege;
end $$;
revoke all on function udvab_private.retention_tag(uuid,text),udvab_private.retention_repair(text),
 udvab_private.skip_retired_failure(),udvab_private.retention_block(udvab_private.registrations,public.events,udvab_private.registration_settings),
 udvab_private.retention_operation(jsonb),public.registration_retention(text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.registration_retention(text,text) to authenticated;
commit;
