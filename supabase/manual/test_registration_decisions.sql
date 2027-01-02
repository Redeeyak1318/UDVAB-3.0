-- DISPOSABLE LOCAL DATABASE ONLY. Requires a synthetic signed-in Google owner,
-- no events or registrations, migrations 001–014 and an explicit session opt-in.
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
  doc jsonb; r udvab_private.registrations%rowtype; prior uuid; ver text; result jsonb;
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
  result:=public.decision_workspace(ev,'{"page":1}');
  if (result#>>'{counts,pending}')::int is distinct from 4 then raise exception 'Import or projection failed'; end if;
  result:=pg_temp.act(ev,ids[1],'evaluate');
  if result->>'changed' is distinct from 'false' then raise exception 'Auto identity bypass'; end if;
  begin
    perform pg_temp.act(ev,ids[1],'approve',false);
    raise exception 'Missing acknowledgement accepted';
  exception when invalid_parameter_value then null; end;
  select record_revision into prior from udvab_private.registrations where id=ids[1];
  perform pg_temp.act(ev,ids[1],'approve');
  begin
    perform public.apply_decision(ev,ids[1],prior,udvab_private.decision_version(ev),'reject','review_complete',true,false,false);
    raise exception 'Stale revision accepted';
  exception when serialization_failure then null; end;
  perform pg_temp.act(ev,ids[2],'approve');
  perform pg_sleep(0.002);
  perform pg_temp.act(ev,ids[3],'approve');
  if udvab_private.used_places(ev,'participants')<>1 or
    (select count(*) from udvab_private.registrations where event_id=ev and allocation='waitlisted')<>2
    then raise exception 'Oversized head bypass'; end if;
  perform pg_temp.act(ev,ids[1],'withdraw');
  if udvab_private.used_places(ev,'participants')<>2 or udvab_private.used_places(ev,'teams')<>1
    or not exists(select from udvab_private.registrations where id=ids[2] and allocation='allocated')
    then raise exception 'Atomic promotion failed'; end if;
  begin
    perform pg_temp.act(ev,ids[1],'withdraw');raise exception 'Repeated withdrawal';
  exception when invalid_parameter_value then null; end;
  ver:=udvab_private.decision_version(ev);
  update udvab_private.registration_settings set revision=gen_random_uuid(),capacity=1,promotion='manual' where event_id=ev;
  if udvab_private.used_places(ev,'participants')<>2 then raise exception 'Reduction evicted a team'; end if;
  select * into r from udvab_private.registrations where id=ids[2];
  begin
    perform public.apply_decision(ev,r.id,r.record_revision,ver,'reject','review_complete',true,false,false);
    raise exception 'Stale policy accepted';
  exception when serialization_failure then null; end;
  update udvab_private.registrations set proposed=imported||'{"mapping_version":1}',response_hash=repeat('1',64) where id=r.id;
  if udvab_private.used_places(ev,'participants')<>2 then raise exception 'Observation released places'; end if;
  select * into r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'reject','provider_review',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'key',r.proposal_key));
  if udvab_private.used_places(ev,'participants')<>2 then raise exception 'Rejected edit released places'; end if;
  select * into r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'correct','transcription_error',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'fields','{}'::jsonb,'members','[]'::jsonb));
  if udvab_private.used_places(ev,'participants')<>0 then raise exception 'Material change did not release'; end if;
  perform pg_temp.act(ev,ids[3],'promote');
  perform pg_temp.act(ev,ids[3],'reject');
  perform pg_temp.act(ev,ids[3],'reopen');
  perform pg_temp.act(ev,ids[1],'reinstate');
  update udvab_private.registrations set withdrawal_state='requested' where id=ids[1];
  update udvab_private.registration_settings set revision=gen_random_uuid(),withdraw_until=now()-interval '1 day' where event_id=ev;
  begin
    perform pg_temp.act(ev,ids[1],'accept_request');raise exception 'Expired request accepted';
  exception when invalid_parameter_value then null; end;
  perform pg_temp.act(ev,ids[1],'decline_request');
  update udvab_private.registration_settings set revision=gen_random_uuid(),withdraw_until=null where event_id=ev;
  update udvab_private.registrations set withdrawal_state='requested' where id=ids[1];
  perform pg_temp.act(ev,ids[1],'accept_request');
  perform pg_temp.act(ev,ids[1],'reinstate');
  update public.events set registration_fee=125.50,fee_basis='participant' where id=ev;
  update udvab_private.registration_settings set revision=gen_random_uuid(),payment='upi',approval='payment',
    waitlist=false,promotion=null,capacity=null where event_id=ev;
  select * into r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'correct','transcription_error',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'fields','{}'::jsonb,'members','[{"name":"Second"}]'::jsonb));
  select x into result from jsonb_array_elements(public.decision_workspace(ev,'{"page":1}')->'rows') x where x->>'id'=ids[2]::text;
  if (result->>'amount')::numeric is distinct from 251.00 then raise exception 'Participant fee'; end if;
  update public.events set fee_basis='team' where id=ev;
  select x into result from jsonb_array_elements(public.decision_workspace(ev,'{"page":1}')->'rows') x where x->>'id'=ids[2]::text;
  if (result->>'amount')::numeric is distinct from 125.50 then raise exception 'Team fee'; end if;
  begin
    perform pg_temp.act(ev,ids[2],'verify',true,true,false);raise exception 'Conflict not acknowledged';
  exception when invalid_parameter_value then null; end;
  perform pg_temp.act(ev,ids[2],'verify',true,true,true);
  perform pg_temp.act(ev,ids[2],'approve');
  update udvab_private.registrations set proposed=jsonb_set(managed,'{fields,payment_reference}','["NEWREF"]')||'{"mapping_version":1}',
    response_hash=repeat('2',64) where id=ids[2];
  select * into r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'accept','provider_review',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'key',r.proposal_key));
  if not exists(select from udvab_private.registrations where id=ids[2] and payment_state='pending'
    and allocation='released' and approval_state='pending' and imported#>>'{fields,payment_reference,0}'='test-123')
    then raise exception 'Accepted change did not reconsider payment'; end if;
  perform pg_temp.act(ev,ids[2],'verify',true,true);
  perform pg_temp.act(ev,ids[2],'approve');
  perform pg_temp.act(ev,ids[2],'reverse');
  if udvab_private.used_places(ev,'teams')<>0 then raise exception 'Payment reversal leaked places'; end if;
  -- Synthetic future verified membership. No product action writes identity.
  update udvab_private.registration_members set verified_email='test@example.invalid',identity_source='google_signin',
    membership='confirmed',account_id=u,confirmed_at=now() where registration_id=ids[4];
  result:=pg_temp.act(ev,ids[4],'verify',true,true);
  if result->>'automatic' is distinct from 'true' or udvab_private.used_places(ev,'teams')<>1
    then raise exception 'Verified payment policy'; end if;
  if exists(select from udvab_private.registration_history where transition::text like '%test-123%')
    then raise exception 'Sensitive history'; end if;
  update udvab_private.registrations set anonymized_at=now(),import_state='anonymized',imported=null,managed=null,proposed=null,
    contact_keys='{}',match_keys='{}' where id=ids[1];
  if public.record_detail(ev,ids[1]) is not null then raise exception 'Anonymized detail'; end if;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform pg_temp.act(ev,ids[4],'withdraw');raise exception 'Missing session accepted';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
