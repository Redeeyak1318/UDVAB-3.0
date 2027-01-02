-- DISPOSABLE LOCAL DATABASE ONLY. Requires a synthetic signed-in Google owner and active test admin,
-- no events or registrations, migrations 001–017 and an explicit session opt-in.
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
  sync_job udvab_private.registration_sync_runs%rowtype; imported_id uuid; original uuid; before_count text;
  base_msg jsonb; one_msg jsonb; confirm_msg jsonb; review_v jsonb; export_v jsonb; admin_v uuid; sid_v uuid;
  who uuid; qr jsonb; old_code jsonb; visit uuid; other uuid:=gen_random_uuid(); row_v jsonb;
  doc jsonb; r udvab_private.registrations%rowtype; prior uuid; ver text; result jsonb; cmd jsonb; job uuid; opts jsonb;
begin
  if not udvab_private.google_session(true) then raise exception 'Fresh disposable Owner session required'; end if;
  insert into public.events(id,slug,title,category,participation_type,minimum_team_size,maximum_team_size,registration_fee,fee_basis)
    values(ev,'decision-fixture','Synthetic lab','Test','Individual or team',1,4,0,'participant');
  insert into udvab_private.registration_settings(event_id,payment,approval,capacity,unit,waitlist,promotion,
    modifications,withdrawals,created_by,updated_by) values(ev,'free','automatic',4,'participants',true,'automatic',false,true,u,u);
  insert into udvab_private.registration_forms(id,event_id,form_id,created_by) values(f,ev,'synthetic',u);
  insert into udvab_private.registration_mapping_versions(connection_id,version_no,snapshot,fingerprint,mapping,context,confirmed_by)
    values(f,1,'{"questions":[]}',repeat('0',64),'{"fields":[]}','{}',u);
  for i in 1..4 loop
    doc:=jsonb_build_object('fields',jsonb_build_object('full_name',jsonb_build_array('Test '||i),
      'team_name',jsonb_build_array('Team '||i),'payment_reference',jsonb_build_array(case when i=4 then 'unique' else 'test-123' end)),
      'members',case when i=2 then '[{"slot":1,"name":"Second"}]'::jsonb else '[]'::jsonb end,'deferred',false);
    if i=1 then doc:=doc#-'{fields,team_name}'; end if;
    if i=2 then
      -- Use the actual 012 importer, including the leader's two-key JSON.
      doc:=jsonb_set(doc,'{fields,phone}','["9876543210"]');
      insert into udvab_private.registration_sync_runs(connection_id,run_kind,requested_by,mapping_version,config_revision)
        values(f,'manual',u,1,udvab_private.sync_revision(ev)) returning * into sync_job;
      if udvab_private.import_observation(sync_job,ev,jsonb_build_object(
        'observation',repeat('1',64),'hash',repeat('2',64),'id','fixture-2','entry','team',
        'created','2026-01-01T00:00:00Z','updated','2026-01-01T00:00:00Z',
        'contacts','[]'::jsonb,'reasons','[]'::jsonb,'data',doc),false) is distinct from 'new'
        then raise exception 'Team import failed'; end if;
      update udvab_private.registration_sync_runs set outcome='success',finished_at=clock_timestamp(),
        pages=1,examined=1,added=1 where id=sync_job.id;
      select id into strict imported_id from udvab_private.registrations where connection_id=f and response_id='fixture-2';
      ids[2]:=imported_id;
      continue;
    end if;
    insert into udvab_private.registrations(id,event_id,connection_id,response_id,submitted_at,response_updated_at,entry_type,
      imported,mapping_version,provider_created,provider_updated,response_hash)
      values(ids[i],ev,f,'fixture-'||i,now(),now(),case when i=1 then 'individual' else 'team' end,doc,1,'2026-01-01','2026-01-01',repeat('0',64));
    insert into udvab_private.registration_members(registration_id,member_role,provider_slot,membership)
    values(ids[i],case when i=1 then 'individual' else 'leader' end,0,'pending');

  end loop;
  if exists(select from udvab_private.entry_rows(ev) x where x->>'eligibility' is distinct from 'Approval required')
    then raise exception 'Approval guard'; end if;
  perform pg_temp.act(ev,ids[1],'approve');
  perform pg_temp.act(ev,ids[2],'approve');
  -- Real 012 import, decision and exceptional visit.
  select id,occupant into strict who,original from udvab_private.registration_members
    where registration_id=ids[2] and provider_slot=0 and unverified_details='{"name":"Test 2","email":null}'::jsonb;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  cmd:=jsonb_build_object('op','exception','confirmed',true,'inspected',true,'reason','physical_id','request',gen_random_uuid());
  if public.entry_action(ev,row_v||cmd)->>'status' is distinct from 'checked' then raise exception 'Leader admission'; end if;
  base_msg:=jsonb_build_object('actor',u,'event',ev,'op','view');
  one_msg:=base_msg||jsonb_build_object('op','preview','scope','single','subject',ids[2],'reason','request');
  result:=udvab_private.retention_operation(base_msg);
  if result->>'days' is not null or result->>'eligible' is distinct from '0' or result->>'gate' is null then raise exception 'Missing dates/manual default'; end if;
  begin
    perform public.registration_retention(base_msg::text,repeat('0',64)); raise exception 'Unsigned operation';
  exception when insufficient_privilege then null; end;
  update udvab_private.registration_members set membership='confirmed',account_id=u,confirmed_at=now(),
    verified_email=udvab_private.google_email(u),identity_source='google_signin' where registration_id=ids[2] and provider_slot=1 returning id into who;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  result:=public.entry_action(ev,row_v||'{"op":"issue"}'::jsonb);
  if result->>'status' is distinct from 'issued' then raise exception 'Pass setup'; end if;
  qr:=jsonb_build_object('op','qr','request',gen_random_uuid(),'digest',encode(sha256(convert_to(result->>'credential','UTF8')),'hex'));
  update public.events set starts_at=now()-interval '41 days',ends_at=now()+interval '1 day' where id=ev;
  if udvab_private.retention_operation(base_msg)->>'eligible' is distinct from '0' then raise exception 'Ongoing'; end if;
  update public.events set ends_at=now()-interval '40 days',schedule_override='postponed' where id=ev;
  if udvab_private.retention_operation(base_msg)->>'eligible' is distinct from '0' then raise exception 'Postponement'; end if;
  update public.events set schedule_override='cancelled' where id=ev;
  if udvab_private.retention_operation(base_msg)->>'eligible' is distinct from '0' then raise exception 'Cancellation'; end if;
  update public.events set schedule_override=null where id=ev;
  perform udvab_private.retention_operation(base_msg||'{"op":"policy","days":90}'::jsonb);
  result:=udvab_private.retention_operation(base_msg);
  if result->>'eligible' is distinct from '0' then raise exception 'Period bypass'; end if;
  perform udvab_private.retention_operation(base_msg||jsonb_build_object('op','policy','days',30,'revision',result->>'revision'));
  update udvab_private.registrations set withdrawal_state='requested' where id=ids[2];
  begin
    perform udvab_private.retention_operation(one_msg);raise exception 'Pending withdrawal erased';
  exception when serialization_failure then null; end;
  update udvab_private.registrations set withdrawal_state='declined' where id=ids[2];
  update udvab_private.registration_outbox set state='processing',worker=u,ticket=gen_random_uuid(),lease_until=now()+interval '1 minute'
    where registration_id=ids[2];
  if not found then raise exception 'Import did not enqueue'; end if;
  begin
    perform udvab_private.retention_operation(one_msg);raise exception 'Claimed delivery erased';
  exception when serialization_failure then null; end;
  update udvab_private.registration_outbox set state='awaiting',worker=null,ticket=null,lease_until=null where registration_id=ids[2];
  review_v:=udvab_private.retention_operation(one_msg);
  if review_v->>'people' is distinct from '2' or review_v->>'passes' is distinct from '1' or review_v->>'admitted' is distinct from '1'
    then raise exception 'Team preview'; end if;
  confirm_msg:=one_msg||jsonb_build_object('op','confirm','token',review_v->>'token','typed','ANONYMIZE','ack',true);
  begin
    perform udvab_private.retention_operation(confirm_msg||jsonb_build_object('subject',ids[1]));raise exception 'Changed subject';
  exception when serialization_failure then null; end;
  begin
    perform udvab_private.retention_operation(confirm_msg||'{"ack":false}'::jsonb);raise exception 'Missing acknowledgement';
  exception when serialization_failure then null; end;
  begin
    perform udvab_private.retention_operation(confirm_msg||'{"typed":"wrong"}'::jsonb);raise exception 'Missing typed confirmation';
  exception when serialization_failure then null; end;
  update udvab_private.retention_policy set deadline=now()-interval '1 second' where event_id=ev;
  begin
    perform udvab_private.retention_operation(confirm_msg);raise exception 'Expired preview';
  exception when serialization_failure then null; end;
  review_v:=udvab_private.retention_operation(one_msg);
  confirm_msg:=confirm_msg||jsonb_build_object('token',review_v->>'token');
  update udvab_private.registrations set updated_at=clock_timestamp() where id=ids[2];
  begin
    perform udvab_private.retention_operation(confirm_msg);raise exception 'Intervening edit';
  exception when serialization_failure then null; end;
  review_v:=udvab_private.retention_operation(one_msg);
  confirm_msg:=confirm_msg||jsonb_build_object('token',review_v->>'token');
  perform udvab_private.retention_operation(base_msg||jsonb_build_object('op','policy','days',30,
    'revision',udvab_private.retention_operation(base_msg)->>'revision'));
  begin
    perform udvab_private.retention_operation(confirm_msg);raise exception 'Policy revision ignored';
  exception when serialization_failure then null; end;
  insert into udvab_private.record_pairs(event_id,a,b,decision,evidence)
    select ev,least(ids[1],ids[2]),greatest(ids[1],ids[2]),'distinct',
     encode(sha256(convert_to(a.match_keys::text||b.match_keys::text,'UTF8')),'hex')
     from udvab_private.registrations a,udvab_private.registrations b where a.id=least(ids[1],ids[2]) and b.id=greatest(ids[1],ids[2]);
  opts:='{"mode":"roster","columns":["reference","participant"],"filters":{}}';
  export_v:=public.registration_export(ev,opts,null);
  result:=public.entry_workspace(ev,'{"mode":"export","columns":["participant"]}');
  review_v:=udvab_private.retention_operation(one_msg);
  confirm_msg:=confirm_msg||jsonb_build_object('token',review_v->>'token');
  if udvab_private.retention_operation(confirm_msg)->>'count' is distinct from '1' then raise exception 'Erase'; end if;
  begin
    perform udvab_private.retention_operation(confirm_msg);raise exception 'Replay';
  exception when serialization_failure then null; end;
  if public.record_detail(ev,ids[2]) is not null or public.record_detail(ev,ids[1]) is null or
    exists(select from udvab_private.registrations where id=ids[2]) or
    exists(select from udvab_private.registration_members where registration_id=ids[2]) or
    exists(select from udvab_private.registration_history where registration_id=ids[2] or peer_id=ids[2]) or
    exists(select from udvab_private.record_pairs where a=ids[2] or b=ids[2]) or
    exists(select from udvab_private.registration_outbox where registration_id=ids[2]) or
    exists(select from udvab_private.entry_visits where registration_id=ids[2]) or
    exists(select from udvab_private.entry_passes where registration_id=ids[2]) or
    not exists(select from udvab_private.registrations where id=ids[1] and allocation='allocated') or
    udvab_private.used_places(ev,'participants')<>3 or
    udvab_private.retention_operation(base_msg)#>>'{totals,admitted}' is distinct from '1'
    then raise exception 'Scope or aggregate corruption'; end if;
  if public.entry_action(ev,qr)->>'status' is distinct from 'invalid' or
    public.entry_workspace(ev,result||'{"mode":"export","columns":["participant"]}'::jsonb)->>'status' is distinct from 'stale'
    then raise exception 'Pass or export survived'; end if;
  begin
    perform public.registration_export(ev,opts,export_v->>'token');raise exception 'Stale CSV';
  exception when serialization_failure then null; end;
  insert into udvab_private.registration_sync_runs(connection_id,run_kind,requested_by,mapping_version)
    values(f,'backfill',u,1) returning * into sync_job;
  cmd:=jsonb_build_object('id','fixture-2','entry','team','observation',repeat('5',64),'hash',repeat('6',64),
    'created','2026-01-01T00:00:00Z','updated','2026-01-02T00:00:00Z','data',doc,'contacts','[]'::jsonb,'reasons','[]'::jsonb);
  if udvab_private.import_observation(sync_job,ev,cmd,false) is distinct from 'unchanged' then raise exception 'Edited import'; end if;
  if udvab_private.import_observation(sync_job,ev,cmd,false) is distinct from 'repeat' or exists(
    select from udvab_private.registrations where connection_id=f and response_id='fixture-2') then raise exception 'Recreated'; end if;
  insert into udvab_private.sync_failures(connection_id,failure_key,reason,traversal)
   values(f,udvab_private.retention_repair('fixture-2'),'TIMESTAMP',sync_job.traversal);
  if found then raise exception 'Malformed retry'; end if;
  update udvab_private.registration_sync_runs set outcome='success',finished_at=clock_timestamp() where id=sync_job.id;
  for i in 1..26 loop
    insert into udvab_private.registrations(event_id,connection_id,response_id,submitted_at,response_updated_at,entry_type,
      imported,mapping_version,provider_created,provider_updated,response_hash,approval_state)
    values(ev,f,'batch-'||i,now(),now(),'individual','{"fields":{"full_name":["Example"]},"members":[]}',1,
     '2026-01-01','2026-01-01',repeat('3',64),'rejected') returning id into prior;
    insert into udvab_private.registration_members(registration_id,member_role,provider_slot,membership)
      values(prior,'individual',0,'pending');
  end loop;
  one_msg:=base_msg||'{"op":"preview","scope":"batch","reason":"retention"}'::jsonb;
  for i in 1..2 loop
    review_v:=udvab_private.retention_operation(one_msg);
    if (review_v->>'entries')::int is distinct from (case when i=1 then 25 else 2 end) or review_v->>'blocked' is distinct from '2'
      then raise exception 'Batch boundary'; end if;
    perform udvab_private.retention_operation(one_msg||jsonb_build_object('op','confirm','token',review_v->>'token','typed','ANONYMIZE','ack',true));
  end loop;
  if udvab_private.retention_operation(base_msg)->>'total' is distinct from '2' then raise exception 'Blocked records lost'; end if;
  if udvab_private.used_places(ev,'participants')<>3 or udvab_private.used_places(ev,'teams')<>2
    then raise exception 'Batch capacity changed'; end if;
  select m.user_id,x.id into strict admin_v,sid_v from public.admin_members m join auth.sessions x on x.user_id=m.user_id
    where m.active and m.role='admin' and (x.not_after is null or x.not_after>now()) order by x.created_at desc limit 1;
  perform set_config('request.jwt.claims',(auth.jwt()||jsonb_build_object('sub',admin_v,'session_id',sid_v))::text,true);
  if udvab_private.member_role() is distinct from 'admin' then raise exception 'Disposable admin needed'; end if;
  begin
    perform udvab_private.retention_operation(base_msg||jsonb_build_object('actor',admin_v));raise exception 'Admin allowed';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
