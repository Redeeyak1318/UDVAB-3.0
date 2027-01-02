-- DISPOSABLE LOCAL DATABASE ONLY. Requires a synthetic signed-in Google owner,
-- no events or registrations, migrations 001–015 and an explicit session opt-in.
-- No function mocks, broad grants or persistent fixture writes.
begin isolation level read committed;
do $guard$
declare uid uuid; sid uuid;
begin
  if current_setting('udvab.test_environment',true) is distinct from 'disposable'
    or exists(select from public.events) or exists(select from udvab_private.registrations)
    then raise exception 'Requires opted-in empty disposable database'; end if;
  select m.user_id,x.id into strict uid,sid from public.admin_members m join auth.sessions x on x.user_id=m.user_id
    where m.active and m.role='owner' and (x.not_after is null or x.not_after>now()) order by x.created_at desc limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated',
    'app_metadata',jsonb_build_object('provider','google'),'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
  if udvab_private.member_role() is distinct from 'owner' then raise exception 'Synthetic owner session required'; end if;
end $guard$;

create function pg_temp.act(ev uuid,subject uuid,op text,ack boolean default true,proof boolean default false,shared boolean default false)
returns jsonb language plpgsql as $$
declare v uuid;
begin
  select record_revision into strict v from udvab_private.registrations where id=subject;
  return public.apply_decision(ev,subject,v,udvab_private.decision_version(ev),op,
    case when op in ('promote','allocate') then 'queue_order' when op in ('accept_request','decline_request') then 'participant_request' when proof or op='reverse' then 'evidence_checked' else 'review_complete' end,ack,proof,shared);
end $$;
do $test$
declare
  ev uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); u uuid:=auth.uid();
  ids uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
  doc jsonb; r udvab_private.registrations%rowtype; prior uuid; ver text; result jsonb; cmd jsonb; job uuid; opts jsonb;
begin
  insert into public.events(id,slug,title,category,participation_type,minimum_team_size,maximum_team_size,registration_fee,fee_basis)
    values(ev,'decision-fixture','Synthetic lab','Test','Team',1,4,0,'team');
  insert into udvab_private.registration_settings(event_id,payment,approval,capacity,unit,waitlist,promotion,
    modifications,withdrawals,created_by,updated_by) values(ev,'free','automatic',2,'participants',true,'automatic',false,true,u,u);
  insert into udvab_private.registration_forms(id,event_id,form_id,created_by) values(f,ev,'synthetic',u);
  insert into udvab_private.registration_mapping_versions(connection_id,version_no,snapshot,fingerprint,mapping,context,confirmed_by)
    values(f,1,'{"questions":[]}',repeat('0',64),'{"fields":[]}','{}',u);
  for i in 1..4 loop
    doc:=jsonb_build_object('fields',jsonb_build_object('full_name',jsonb_build_array('Test '||i),
      'team_name',jsonb_build_array('Team '||i),'payment_reference',jsonb_build_array(case when i=4 then 'unique' else 'test-123' end)),
      'members',case when i=2 then '[{"slot":1,"name":"Second"}]'::jsonb else '[]'::jsonb end,'deferred',false);
    insert into udvab_private.registrations(id,event_id,connection_id,response_id,submitted_at,response_updated_at,entry_type,
      imported,mapping_version,provider_created,provider_updated,response_hash)
      values(ids[i],ev,f,'fixture-'||i,now(),now(),'team',doc,1,'2026-01-01','2026-01-01',repeat('0',64));
    insert into udvab_private.registration_members(registration_id,member_role,provider_slot,membership)
values(ids[i],'leader',0,'pending');

if i=2 then
  insert into udvab_private.registration_members(registration_id,member_role,provider_slot,membership)
  values(ids[i],'member',1,'pending');
end if;
  end loop;
  -- Verify no historical backfill for synthetic registrations inserted without an import action.
  if exists(select from udvab_private.registration_outbox where event_id=ev) then raise exception 'Unexpected history'; end if;
  insert into udvab_private.registration_history(registration_id,actor_kind,action)
    values(ids[1],'import','imported'),(ids[1],'import','imported'),(ids[2],'import','imported');
  perform pg_temp.act(ev,ids[1],'approve');
  perform pg_temp.act(ev,ids[2],'approve');
  if (select count(*) from udvab_private.registration_outbox where event_id=ev)<>2 or
    not exists(select from udvab_private.registration_outbox where registration_id=ids[1] and state='awaiting'
      and kinds=array['received','approved','allocated']) or not exists(select from udvab_private.registration_outbox
      where registration_id=ids[2] and kinds @> array['waitlisted']) then raise exception 'Coalescing or identity check'; end if;

  -- Confirmed additional member must never become a recipient.
  update udvab_private.registration_members set membership='confirmed',identity_source='google_signin',confirmed_at=now(),
    account_id=u,verified_email=udvab_private.google_email(u) where registration_id=ids[2] and provider_slot=1;
  if exists(select from udvab_private.registrations x cross join lateral udvab_private.notification_recipient(x) a
    where x.id=ids[2]) then raise exception 'Additional member selected'; end if;
  result:=public.notification_workspace(ev,1,'','');
  if (result#>>'{counts,awaiting}')::int is distinct from 2 then raise exception 'Missing blocked intents'; end if;

  begin
    perform public.notification_workspace(ev,0,'','');raise exception 'Invalid page accepted';
  exception when invalid_parameter_value then null; end;
  if (public.notification_workspace(ev,2,'','')->>'total')::int<>2
    or jsonb_array_length(public.notification_workspace(ev,2,'','')->'rows')<>0 then raise exception 'Paging'; end if;
  -- Subtransaction rollback must also roll back the outbox insert.
  begin
    insert into udvab_private.registration_history(registration_id,actor_kind,action) values(ids[3],'import','imported');
    raise exception using errcode='ZX001';
  exception when sqlstate 'ZX001' then null; end;
  if exists(select from udvab_private.registration_outbox where registration_id=ids[3]) then raise exception 'Rollback leaked'; end if;
  update udvab_private.registration_members set membership='confirmed',identity_source='google_signin',confirmed_at=now(),
    account_id=u,verified_email=udvab_private.google_email(u) where registration_id in (ids[3],ids[4]) and provider_slot=0;
  insert into udvab_private.registration_history(registration_id,actor_kind,action) values(ids[3],'import','imported');
  update udvab_private.registration_members set verified_email='changed@example.invalid' where registration_id=ids[3];
  if (public.notification_workspace(ev,1,'','suppressed')->>'total')::int is distinct from 1 then raise exception 'Recipient changed'; end if;
  insert into udvab_private.registration_history(registration_id,actor_kind,action) values(ids[4],'import','imported');

  begin
    perform udvab_private.handle_notice(jsonb_build_object('event',gen_random_uuid(),'actor',u,'operation','claim',
      'expires',floor(extract(epoch from clock_timestamp()))+60,'nonce',gen_random_uuid()));
    raise exception 'Cross-event claim accepted';
  exception when insufficient_privilege then null; end;
  -- Exercise the private transactional handler with synthetic claims. No Vault reads or external calls.
  cmd:=jsonb_build_object('event',ev,'actor',u,'operation','claim','nonce',gen_random_uuid(),'expires',floor(extract(epoch from clock_timestamp()))+60);
  -- A failed pre-dispatch grant can be explicitly retried twice. Undo only this scenario.
  begin
    result:=udvab_private.handle_notice(cmd);
    job:=(result->>'id')::uuid;
    for i in 1..3 loop
      if result->>'status' is distinct from 'reserved' then raise exception 'Retry claim failed'; end if;
      perform udvab_private.handle_notice(cmd||jsonb_build_object('id',job,'ticket',result->>'ticket',
        'operation','finish','result','temporary'));
      update udvab_private.registration_outbox set attempted_at=now()-interval '2 minutes' where id=job;
      result:=udvab_private.handle_notice(cmd||jsonb_build_object('operation','retry','id',job,'nonce',gen_random_uuid()));
    end loop;
    if result->>'status' is distinct from 'empty' then raise exception 'Retry ceiling exceeded'; end if;
    raise exception using errcode='ZX002';
  exception when sqlstate 'ZX002' then null; end;
  result:=udvab_private.handle_notice(cmd);
  if result->>'status' is distinct from 'reserved' then raise exception 'Claim'; end if;
  job:=(result->>'id')::uuid;
  if udvab_private.handle_notice(cmd||jsonb_build_object('nonce',gen_random_uuid()))->>'status' is distinct from 'empty'
    then raise exception 'Double claim'; end if;
  update udvab_private.registration_outbox set lease_until=now()-interval '2 minutes',attempted_at=now()-interval '3 minutes' where id=job;
  result:=udvab_private.handle_notice(cmd||jsonb_build_object('operation','retry','id',job,'nonce',gen_random_uuid()));
  if result->>'status' is distinct from 'reserved' then raise exception 'Lease recovery'; end if;
  result:=udvab_private.handle_notice(cmd||jsonb_build_object('operation','dispatch','id',job,'ticket',result->>'ticket'));
  if result->>'status' is distinct from 'dispatch' then raise exception 'Dispatch guard'; end if;
  update udvab_private.registration_outbox set lease_until=now()-interval '1 minute' where id=job;
  perform udvab_private.handle_notice(cmd||jsonb_build_object('nonce',gen_random_uuid()));
  if not exists(select from udvab_private.registration_outbox where id=job and state='unknown' and attempts=2)
    then raise exception 'Uncertain send retried'; end if;
  if exists(select from udvab_private.notification_attempts where notification_id=job and finished_at is null)
    then raise exception 'Unfinished recovery'; end if;
  begin
    perform public.process_registration_notice('{}','invalid');raise exception 'Unsigned command';
  exception when insufficient_privilege then null; end;

  opts:='{"mode":"roster","columns":["reference","participant","membership","verification"],"filters":{}}';
  result:=public.registration_export(ev,opts,null);
  if (result->>'count')::int is distinct from 5 or result?'rows' then raise exception 'Preview'; end if;
  ver:=result->>'token';
  result:=public.registration_export(ev,opts,ver);
  if jsonb_array_length(result->'rows')<>5 or result::text like '%test-123%' then raise exception 'Projection'; end if;
  if not exists(select from public.audit_logs where target_id=ev and action='registration_export.generated'
    and changes->>'rows'='5' and changes::text not like '%Second%') then raise exception 'Audit mismatch'; end if;
  update udvab_private.registrations set anonymized_at=now(),import_state='anonymized',imported=null,managed=null,
    proposed=null,contact_keys='{}',match_keys='{}' where id=ids[1];
  if (public.registration_export(ev,opts,null)->>'count')::int is distinct from 4 then raise exception 'Anonymization'; end if;
  begin
    perform public.registration_export(ev,opts,ver); raise exception 'Stale confirmation';
  exception when serialization_failure then null; end;
  begin
    perform public.registration_export(ev,opts||'{"columns":["payment_reference"]}',null);raise exception 'Raw reference exposed';
  exception when invalid_parameter_value then null; end;
  if (public.registration_export(ev,opts||'{"filters":{"type":"individual"}}'::jsonb,null)->>'count')::int<>0 then
    raise exception 'Empty export'; end if;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform udvab_private.handle_notice(cmd);raise exception 'Revoked worker';
  exception when insufficient_privilege then null; end;
  begin
    perform public.notification_workspace(ev,1,'','');raise exception 'Revoked read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.registration_export(ev,opts,null);raise exception 'Revoked export';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
