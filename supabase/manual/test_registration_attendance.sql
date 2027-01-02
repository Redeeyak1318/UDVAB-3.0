-- DISPOSABLE LOCAL DATABASE ONLY. Requires a synthetic signed-in Google owner,
-- no events or registrations, migrations 001–016 and an explicit session opt-in.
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
  who uuid; qr jsonb; old_code jsonb; visit uuid; other uuid:=gen_random_uuid(); row_v jsonb;
  doc jsonb; r udvab_private.registrations%rowtype; prior uuid; ver text; result jsonb; cmd jsonb; job uuid; opts jsonb;
begin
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
  -- Regression: 012 leader -> Owner exception -> 014 department correction.
  select id,occupant into strict who,original from udvab_private.registration_members
    where registration_id=ids[2] and provider_slot=0 and unverified_details='{"name":"Test 2","email":null}'::jsonb;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  cmd:=jsonb_build_object('op','exception','confirmed',true,'inspected',true,'reason','physical_id','request',gen_random_uuid());
  if public.entry_action(ev,row_v||cmd)->>'status' is distinct from 'checked' then raise exception 'Leader admission'; end if;
  select id into strict visit from udvab_private.entry_visits where person=who and reversed is null;
  before_count:=public.entry_workspace(ev,'{}')->>'checked';
  perform public.change_record(ev,ids[2],(row_v->>'revision')::uuid,'correct','transcription_error',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'fields','{"department":"Engineering"}'::jsonb));
  if public.entry_action(ev,row_v||cmd)->>'status' is distinct from 'already'
    then raise exception 'Retry after harmless edit'; end if;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  if not exists(select from udvab_private.registration_members where id=who and unverified_details->>'phone'='9876543210')
    or row_v->>'occupant' is distinct from original::text or row_v->>'visit' is distinct from visit::text
    or before_count is distinct from '1' or public.entry_workspace(ev,'{}')->>'checked' is distinct from before_count
    then raise exception 'Department edit detached active visit'; end if;
  -- A fresh request ID ensures this tests occupant uniqueness, not request replay.
  if public.entry_action(ev,row_v||cmd||jsonb_build_object('request',gen_random_uuid()))->>'status' is distinct from 'already'
    then raise exception 'Leader admitted twice'; end if;
  update udvab_private.registration_members set unverified_details=(unverified_details-'email')||'{"phone":"9876543211"}'::jsonb where id=who;
  if not exists(select from udvab_private.registration_members where id=who and occupant=original)
    then raise exception 'Contact correction changed occupant'; end if;
  if public.entry_action(ev,row_v||'{"op":"reverse","reason":"accidental","confirmed":true}'::jsonb)->>'status' is distinct from 'reversed'
    then raise exception 'Leader fixture reversal'; end if;
  select id into strict who from udvab_private.registration_members where registration_id=ids[2] and provider_slot=1;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  if row_v->>'exception' is distinct from 'true' or public.entry_action(ev,row_v||'{"op":"issue"}'::jsonb)->>'status' is distinct from 'ineligible'
    then raise exception 'Identity acknowledgement must not create a pass'; end if;
  cmd:=row_v||jsonb_build_object('op','exception','confirmed',true,'inspected',true,'reason','physical_id','request',gen_random_uuid());
  if public.entry_action(ev,cmd-'inspected')->>'status' is distinct from 'ineligible' then raise exception 'No inspection'; end if;
  if public.entry_action(ev,cmd)->>'status' is distinct from 'checked' then raise exception 'Exception failed'; end if;
  if public.entry_action(ev,cmd)->>'status' is distinct from 'already' then raise exception 'Retry'; end if;
  result:=public.entry_workspace(ev,'{}');
  if result->>'checked' is distinct from '1' or result->>'total' is distinct from '5' or exists(
    select from udvab_private.registration_members where id=who and (account_id is not null or membership<>'pending'))
    then raise exception 'Team isolation or ownership'; end if;
  begin

    insert into udvab_private.entry_visits(id,event_id,registration_id,person,occupant,method,actor)
      values(gen_random_uuid(),ev,ids[2],who,(row_v->>'occupant')::uuid,'manual',u);
    raise exception 'Duplicate accepted';
  exception when unique_violation then null; end;
  update udvab_private.registration_members set unverified_details='{"name":"Replacement","slot":1}' where id=who;
  if not exists(select from udvab_private.registration_members where id=who and occupant<>(row_v->>'occupant')::uuid) or
    public.entry_workspace(ev,'{}')->>'checked' is distinct from '0' or
    public.entry_action(ev,cmd)->>'status' is distinct from 'stale' or
    public.entry_workspace(ev,'{"mode":"history"}')#>>'{rows,0,former}' is distinct from 'true'
    then raise exception 'Slot replacement'; end if;

  -- Only an already verified disposable Google login. No fabricated auth rows.
  select id into strict who from udvab_private.registration_members where registration_id=ids[1];
  update udvab_private.registration_members set membership='confirmed',account_id=u,confirmed_at=now(),
    verified_email=udvab_private.google_email(u),identity_source='google_signin' where id=who;
  insert into public.events(id,slug,title,category) values(other,'test-other','Other fixture','Test');
  for i in 1..2 loop
    select x into strict row_v from udvab_private.entry_rows(ev,who) x;
    result:=public.entry_action(ev,row_v||'{"op":"issue"}'::jsonb);
    if result->>'status' is distinct from 'issued' then raise exception 'Pass not issued'; end if;
    old_code:=qr;
    qr:=jsonb_build_object('op','qr','digest',encode(sha256(convert_to(result->>'credential','UTF8')),'hex'),'request',gen_random_uuid());
  end loop;
  if public.entry_action(ev,old_code)->>'status' is distinct from 'revoked' or
    public.entry_action(other,qr)->>'status' is distinct from 'wrong' or
    public.entry_action(ev,'{"op":"qr","digest":"bad"}')->>'status' is distinct from 'invalid' then raise exception 'Credential isolation'; end if;
  if public.entry_action(ev,qr)->>'status' is distinct from 'checked' then raise exception 'QR'; end if;
  select x into strict row_v from udvab_private.entry_rows(ev,who) x;
  if public.entry_action(ev,row_v||jsonb_build_object('op','manual','request',gen_random_uuid(),'confirmed',true))->>'status' is distinct from 'already'
    then raise exception 'Concurrent manual retry'; end if;
  cmd:=row_v||'{"op":"reverse","reason":"accidental","confirmed":true}'::jsonb;
  if public.entry_action(ev,cmd)->>'status' is distinct from 'reversed' then raise exception 'Correction'; end if;
  if public.entry_action(ev,qr)->>'status' is distinct from 'stale' then raise exception 'Request replay'; end if;
  qr:=qr||jsonb_build_object('request',gen_random_uuid());
  if public.entry_action(ev,qr)->>'status' is distinct from 'checked' then raise exception 'Re-entry'; end if;
  if public.entry_action(ev,cmd)->>'status' is distinct from 'stale' then raise exception 'Stale correction'; end if;
  opts:='{"mode":"export","columns":["participant","attendance"]}';
  result:=public.entry_workspace(ev,opts);
  if jsonb_array_length(public.entry_workspace(ev,opts||result)->'rows') is distinct from 5 then raise exception 'Export'; end if;
  update udvab_private.registrations set correction_state='requested' where id=ids[1];
  if public.entry_action(ev,qr)->>'status' is distinct from 'revoked' or
    public.entry_workspace(ev,'{}')->>'checked' is distinct from '1' then raise exception 'Invalidation or history'; end if;
  update udvab_private.registration_members set anonymized_at=now(),unverified_details=null where registration_id=ids[3];
  if public.entry_workspace(ev,opts||result)->>'status' is distinct from 'stale'
    or public.entry_workspace(ev,opts)->>'count' is distinct from '4' then raise exception 'Redaction'; end if;
  update public.events set registration_fee=50 where id=ev;
  update udvab_private.registration_settings set payment='venue' where event_id=ev;
  if exists(select from udvab_private.entry_rows(ev) x where x->>'exception'='true' or x->>'eligibility'='Eligible')
    then raise exception 'Payment bypass'; end if;
  -- Same-name slot swap via the real 014 upserts. Neither may inherit the other slot.
  select * into strict r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'correct','transcription_error',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'fields','{}'::jsonb,
      'members','[{"name":"Alex","email":"first@example.invalid"},{"name":"Alex","email":"second@example.invalid"}]'::jsonb));
  select occupant into strict original from udvab_private.registration_members where registration_id=ids[2] and provider_slot=1;
  select occupant into strict prior from udvab_private.registration_members where registration_id=ids[2] and provider_slot=2;
  select * into strict r from udvab_private.registrations where id=ids[2];
  perform public.change_record(ev,r.id,r.record_revision,'correct','transcription_error',
    jsonb_build_object('config',udvab_private.sync_revision(ev),'fields','{}'::jsonb,
      'members','[{"name":"Alex","email":"second@example.invalid"},{"name":"Alex","email":"first@example.invalid"}]'::jsonb));
  if (select count(*) from udvab_private.registration_members where registration_id=ids[2]
      and provider_slot in (1,2) and occupant not in (original,prior))<>2 then raise exception 'Slot swap reused identity'; end if;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.entry_workspace(ev,'{}');raise exception 'Revoked read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.entry_action(ev,qr);raise exception 'Revoked scan';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
