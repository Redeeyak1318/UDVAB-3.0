begin;
-- One source of truth for the checkpoint: started_at of the last fully successful run.
alter table udvab_private.registrations
  add column mapping_version integer,
  add column provider_created text,
  add column provider_updated text,
  add column response_hash text,
  add column imported jsonb,
  add column proposed jsonb,
  add column contact_keys text[] not null default '{}',
  add column import_state text not null default 'review',
  add column review_reasons text[] not null default '{}',
  add foreign key(connection_id,mapping_version) references udvab_private.registration_mapping_versions(connection_id,version_no) on delete restrict,
  add constraint sync_registration_shape check (
    import_state in ('review','valid','anonymized') and
    (imported is null or (jsonb_typeof(imported)='object' and mapping_version is not null
      and provider_created is not null and provider_updated is not null and provider_updated>=provider_created
      and response_hash is not null and response_hash ~ '^[0-9a-f]{64}$')) and
    (proposed is null or jsonb_typeof(proposed)='object') and
    (anonymized_at is null or (imported is null and proposed is null and contact_keys='{}')));
create index sync_contacts on udvab_private.registrations using gin(contact_keys);
create index sync_preview on udvab_private.registrations(event_id,submitted_at desc,id desc);
alter table udvab_private.registration_members
  add column provider_slot integer,
  add column unverified_details jsonb,
  add constraint sync_member_shape check ((provider_slot is null or provider_slot>=0) and
    (unverified_details is null or (jsonb_typeof(unverified_details)='object' and anonymized_at is null)));
create unique index sync_member_slot on udvab_private.registration_members(registration_id,provider_slot)
  where provider_slot is not null;

alter table udvab_private.registration_sync_runs
  add column mapping_version integer,
  add column config_revision text,
  add column traversal uuid not null default gen_random_uuid(),
  add column nonce uuid not null default gen_random_uuid(),
  add column lease_until timestamptz,
  add column lease_actor uuid references public.admin_members(user_id),
  add column attempted_at timestamptz not null default clock_timestamp(),
  add column since_time timestamptz,
  add column cursor_token text,
  add column pages integer not null default 0,
  add column retries integer not null default 0,
  add column examined integer not null default 0,
  add column added integer not null default 0,
  add column edited integer not null default 0,
  add column skipped integer not null default 0,
  add column flagged integer not null default 0,
  add column failures integer not null default 0,
  add foreign key(connection_id,mapping_version) references udvab_private.registration_mapping_versions(connection_id,version_no) on delete restrict,
  add constraint sync_progress check (least(pages,retries,added,edited,skipped,flagged,failures)>=0
    and examined=added+edited+skipped and flagged<=examined
    and (lease_until is null)=(lease_actor is null)
    and (outcome='running' or lease_until is null)
    and (outcome<>'success' or (cursor_token is null and failures=0))
    and (cursor_token is null or length(cursor_token) between 1 and 8192));
create unique index sync_one_running on udvab_private.registration_sync_runs(connection_id) where outcome='running';
-- A cursor restart may revisit an entire run. Deduplicate observations without retaining answers here.
create table udvab_private.sync_observations(
  run_id uuid not null references udvab_private.registration_sync_runs(id) on delete restrict,
  observation text not null check(observation ~ '^[0-9a-f]{64}$'),
  primary key(run_id,observation)
);
alter table udvab_private.sync_observations enable row level security;
revoke all on udvab_private.sync_observations,udvab_private.registrations,
  udvab_private.registration_members,udvab_private.registration_sync_runs from public,anon,authenticated,service_role;

-- Connection-wide quarantine survives retries, replacement and new run IDs.
-- Only opaque digests and recovery metadata are retained, never provider bodies.
create table udvab_private.sync_failures (
  connection_id uuid not null references udvab_private.registration_forms(id) on delete restrict,
  failure_key text not null check (failure_key ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('TIMESTAMP','NO_ID','STORAGE')),
  traversal uuid not null,
  last_seen timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  primary key(connection_id,failure_key)
);
alter table udvab_private.sync_failures enable row level security;
revoke all on udvab_private.sync_failures from public,anon,authenticated,service_role;
create index sync_unresolved on udvab_private.sync_failures(connection_id) where resolved_at is null;

-- No editor timestamps, general source revision, drafts or presentation data.
create function udvab_private.sync_revision(target uuid) returns text
language sql stable set search_path='' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    e.id,e.registration_url,e.registration_required,e.registration_status_override,
    extract(epoch from e.registration_opens_at),extract(epoch from e.registration_deadline),
    extract(epoch from e.starts_at),extract(epoch from e.ends_at),e.schedule_override,
    e.publication_status,extract(epoch from e.published_at),extract(epoch from e.expires_at),
    e.participation_type,e.minimum_team_size,e.maximum_team_size,e.registration_fee,e.fee_basis,
    s.revision,s.multiple,f.id,f.form_id,f.version_no,f.fingerprint,f.confirmed_context,
    f.verified_collection,f.snapshot->>'email',f.snapshot->>'uri',f.review,f.failure,f.approved_at is not null
  )::text,'UTF8')),'hex')
  from public.events e left join udvab_private.registration_settings s on s.event_id=e.id
    left join udvab_private.registration_forms f on f.event_id=e.id and f.active
  where e.id=target
$$;

create function udvab_private.sync_ready(f udvab_private.registration_forms,e public.events,
  s udvab_private.registration_settings) returns boolean language sql stable set search_path='' as $$
  select coalesce(f.active and f.approved_at is not null and f.archived_at is null
    and not f.review and f.failure is null and f.verified_collection and f.version_no>0
    and f.snapshot->>'email'='VERIFIED' and f.snapshot->>'uri'=e.registration_url
    and f.confirmed_context=udvab_private.form_context(e,s)
    and f.confirmed_context->>'compatible'='true' and f.event_id=e.id and s.event_id=e.id
    and exists(select from udvab_private.registration_mapping_versions v where v.connection_id=f.id
      and v.version_no=f.version_no and v.fingerprint=f.fingerprint and v.context=f.confirmed_context),false)
$$;

create function public.sync_directory() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(e.id,(select count(*) from udvab_private.registrations r where r.event_id=e.id)),'{}'::jsonb)
  from public.events e where udvab_private.registration_allowed('sync',e.id)
    or udvab_private.registration_allowed('view_records',e.id)
$$;

create function public.sync_workspace(target uuid,page_no integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  operate boolean:=udvab_private.registration_allowed('sync',target);
  preview boolean:=udvab_private.registration_allowed('view_records',target);
  f udvab_private.registration_forms%rowtype;
  j udvab_private.registration_sync_runs%rowtype;
  rev text;
  records jsonb;
  history jsonb;
begin
  if not (operate or preview) then raise insufficient_privilege; end if;
  select * into f from udvab_private.registration_forms where event_id=target and active;
  select * into j from udvab_private.registration_sync_runs where connection_id=f.id order by started_at desc,id desc limit 1;
  rev:=udvab_private.sync_revision(target);
  if preview then
    select coalesce(jsonb_agg(x),'[]'::jsonb) into records from (
      select r.id,r.submitted_at as submitted,
        case when r.anonymized_at is null then left(coalesce(r.imported#>>'{fields,team_name,0}',r.imported#>>'{fields,full_name,0}'),160) end as label,
        case when r.anonymized_at is null and r.imported->>'respondent' is not null
          then left(r.imported->>'respondent',1)||'•••@•••' end as email,
        case when r.anonymized_at is null then 1+jsonb_array_length(r.imported->'members') end as size,
        case when r.anonymized_at is not null then 'anonymized' else r.import_state end as state,
        case when r.anonymized_at is null then r.review_reasons end as reasons
      from udvab_private.registrations r where r.event_id=target order by r.submitted_at desc,r.id desc
      limit 10 offset (greatest(1,least(page_no,1000000))-1)*10
    ) x;
  end if;
  if operate then
    select coalesce(jsonb_agg(x),'[]'::jsonb) into history from (
      select a.id,a.started_at as started,a.attempted_at as attempted,a.finished_at as finished,
        a.run_kind as kind,a.outcome,a.error_code as error,a.pages,a.retries,a.examined,a.added,a.edited,
        a.skipped,a.flagged,a.failures,a.connection_id=f.id as current_source
      from udvab_private.registration_sync_runs a join udvab_private.registration_forms b on b.id=a.connection_id
      where b.event_id=target order by a.started_at desc,a.id desc limit 20
    ) x;
  end if;
  return (select jsonb_build_object('title',e.title,'owner',udvab_private.member_role()='owner',
    'operate',operate,'preview',preview,'mapping',udvab_private.registration_allowed('manage_forms',target),
    'form',case when operate then f.snapshot->>'title' end,'ready',udvab_private.sync_ready(f,e,s),
    'total',(select count(*) from udvab_private.registrations where event_id=target),
    'review',(select count(*) from udvab_private.registrations where event_id=target and import_state='review' and anonymized_at is null),
    'records',records,'history',history,
    'last',case when operate then (select max(finished_at) from udvab_private.registration_sync_runs
      where connection_id=f.id and outcome='success') end,
    'control',case when operate and f.id is not null then jsonb_build_object(
      'connection',f.id,'version',f.version_no,'revision',rev,'ticket',j.nonce,'run',j.id,
      'kind',j.run_kind,'attempted',j.attempted_at,'outcome',j.outcome,
      'leased',coalesce(j.lease_until>clock_timestamp(),false),
      'unresolved',(select count(*) from udvab_private.sync_failures where connection_id=f.id and resolved_at is null),
      'resume',coalesce(j.config_revision=rev and j.outcome<>'success',false)) end)
    from public.events e left join udvab_private.registration_settings s on s.event_id=e.id where e.id=target);
end $$;

-- No organizer decision fields are writable here. Newer content is a review candidate.
create function udvab_private.import_observation(job udvab_private.registration_sync_runs, target uuid,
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
begin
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

-- End obsolete leases even when the original operator is gone. No network work in triggers.
create function udvab_private.invalidate_sync() returns trigger language plpgsql security definer set search_path='' as $$
declare affected uuid; stopped uuid; current_revision text;
begin
  if tg_table_name='events' then affected:=new.id; else affected:=new.event_id; end if;
  current_revision:=udvab_private.sync_revision(affected);
  for stopped in
    update udvab_private.registration_sync_runs j set outcome=case when pages>0 then 'partial' else 'failed' end,
      finished_at=clock_timestamp(),error_code='CONFIG_CHANGED',lease_until=null,lease_actor=null,
      nonce=gen_random_uuid(),cursor_token=null
    where j.outcome='running' and j.config_revision is distinct from current_revision and exists(select from udvab_private.registration_forms f
      where f.event_id=affected and f.id=j.connection_id) returning j.id
  loop
    insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
      values(auth.uid(),'registration_sync.conflict','registration_sync_runs',stopped,jsonb_build_object('event',affected));
  end loop;
  return new;
end $$;
create trigger sync_revision after insert or update on udvab_private.registration_forms
  for each row execute function udvab_private.invalidate_sync();
create trigger sync_revision after insert or update on udvab_private.registration_settings
  for each row execute function udvab_private.invalidate_sync();
create trigger sync_revision after update on public.events
  for each row execute function udvab_private.invalidate_sync();

-- Access saves rebuild assignment rows. Inspect the final transaction state
-- so removing and reinserting an unchanged assignment does not revoke a lease.
create function udvab_private.invalidate_sync_access() returns trigger
language plpgsql security definer set search_path='' as $$
declare affected uuid; stopped uuid;
begin
  if tg_table_name='admin_members' then affected:=old.user_id; else affected:=old.member_id; end if;
  for stopped in
    update udvab_private.registration_sync_runs j set outcome=case when pages>0 then 'partial' else 'failed' end,
      finished_at=clock_timestamp(),error_code='ACCESS_CHANGED',lease_until=null,lease_actor=null,nonce=gen_random_uuid()
    from udvab_private.registration_forms f
    where j.connection_id=f.id and j.outcome='running' and j.lease_actor=affected and not exists(
      select from public.admin_members a left join udvab_private.registration_permissions p on p.member_id=a.user_id
      where a.user_id=affected and a.active and (a.role='owner' or (a.role='admin' and j.run_kind='manual'
        and ('sync'=any(p.global_caps) or ('sync'=any(p.assigned_caps) and exists(
          select from udvab_private.registration_assignments x where x.member_id=affected and x.event_id=f.event_id))))))
    returning j.id
  loop
    if auth.uid() is not null then
      insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
        values(auth.uid(),'registration_sync.conflict','registration_sync_runs',stopped,jsonb_build_object('error','ACCESS_CHANGED'));
    end if;
  end loop;
  return null;
end $$;
create constraint trigger sync_access after update or delete on public.admin_members
  deferrable initially deferred for each row execute function udvab_private.invalidate_sync_access();
create constraint trigger sync_access after update or delete on udvab_private.registration_permissions
  deferrable initially deferred for each row execute function udvab_private.invalidate_sync_access();
create constraint trigger sync_access after update or delete on udvab_private.registration_assignments
  deferrable initially deferred for each row execute function udvab_private.invalidate_sync_access();

create function public.apply_registration_sync(envelope text,signature text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid; secret text; msg jsonb; target uuid; op text; own boolean;
  e public.events%rowtype;
  f udvab_private.registration_forms%rowtype;
  s udvab_private.registration_settings%rowtype;
  j udvab_private.registration_sync_runs%rowtype;
  v udvab_private.registration_mapping_versions%rowtype;
  rev text; stamp timestamptz; baseline timestamptz;
  audit_action text; result jsonb; item jsonb; category text; failure text;
  faults jsonb;
begin
  if auth.uid() is null or envelope is null or octet_length(envelope)>5000000 or signature is null
    or signature !~ '^[0-9a-f]{64}$' or
    has_column_privilege('anon','vault.decrypted_secrets','decrypted_secret','SELECT') or
    has_column_privilege('authenticated','vault.decrypted_secrets','decrypted_secret','SELECT')
    then raise insufficient_privilege; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='udvab_form_signing_key';
  if secret is null or secret !~ '^[0-9a-f]{64}$' or sha256(decode(signature,'hex')) is distinct from
    sha256(extensions.hmac(convert_to('udvab-sync-v1:'||envelope,'UTF8'),convert_to(secret,'UTF8'),'sha256'))
    then raise insufficient_privilege; end if;
  msg:=envelope::jsonb;
  actor:=udvab_private.authorize_management(null,false);
  target:=(msg->>'event')::uuid;
  op:=msg->>'operation';
  own:=udvab_private.member_role()='owner';
  if msg->>'actor' is distinct from actor::text or not udvab_private.registration_allowed('sync',target)
    or op is null or op not in ('manual','backfill','resume','verify','commit','fail') then raise insufficient_privilege; end if;
  select * into strict e from public.events where id=target for update;
  select * into f from udvab_private.registration_forms where event_id=target and active for update;
  select * into s from udvab_private.registration_settings where event_id=target;
  rev:=udvab_private.sync_revision(target);
  select * into j from udvab_private.registration_sync_runs where connection_id=f.id
    order by started_at desc,id desc limit 1 for update;
  stamp:=clock_timestamp();
  if not coalesce((msg->>'expires')::bigint between extract(epoch from stamp) and extract(epoch from stamp)+90,false)
    or rev is distinct from msg->>'revision' or f.id is distinct from (msg->>'connection')::uuid
    or f.version_no is distinct from (msg->>'version')::integer or j.nonce is distinct from (msg->>'ticket')::uuid
    or not udvab_private.sync_ready(f,e,s) then raise exception 'Review configuration' using errcode='40001'; end if;
  if op in ('manual','backfill','resume') then
    if j.lease_until>stamp then raise exception 'Batch leased' using errcode='40001'; end if;
    if op='resume' then
      if j.id is null or j.id is distinct from (msg->>'run')::uuid or j.outcome='success'
        or j.config_revision is distinct from rev or j.mapping_version<>f.version_no
        or (j.run_kind='backfill' and not own) then raise insufficient_privilege; end if;
      if j.outcome<>'running' or j.lease_until is not null then
        j.retries:=j.retries+1;
        audit_action:='retry';
      end if;
      if j.error_code='CURSOR' then j.cursor_token:=null; end if;
      if j.cursor_token is null then j.traversal:=gen_random_uuid(); j.pages:=0; end if;
    else
      if j.outcome='running' and (op<>'backfill' or not own) then raise insufficient_privilege; end if;
      if op='backfill' and not own then raise insufficient_privilege; end if;
      select max(started_at) into baseline from udvab_private.registration_sync_runs
        where connection_id=f.id and outcome='success';
      if op='manual' and (baseline is null or (j.config_revision=rev and j.outcome<>'success'))
        then raise insufficient_privilege; end if;
      if j.outcome='running' then
        update udvab_private.registration_sync_runs set outcome='partial',finished_at=stamp,error_code='RESTARTED',
          lease_until=null,lease_actor=null,cursor_token=null,nonce=gen_random_uuid() where id=j.id;
        insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
          values(actor,'registration_sync.interrupted','registration_sync_runs',j.id,jsonb_build_object('event',target));
      end if;
      insert into udvab_private.registration_sync_runs(id,connection_id,run_kind,requested_by,started_at,
        config_revision,mapping_version,since_time)
        values((msg->>'run')::uuid,f.id,op,actor,stamp,rev,f.version_no,
          case when op='manual' then baseline-interval '10 minutes' end)
        returning * into j;
      audit_action:=op;
    end if;
    update udvab_private.registration_sync_runs set lease_actor=actor,lease_until=stamp+interval '120 seconds',
      nonce=gen_random_uuid(),outcome='running',finished_at=null,retries=j.retries,attempted_at=stamp,
      error_code=null,pages=j.pages,traversal=j.traversal,cursor_token=j.cursor_token,
      failures=(select count(*) from udvab_private.sync_failures where connection_id=f.id and resolved_at is null)
      where id=j.id returning * into j;
    select * into strict v from udvab_private.registration_mapping_versions where connection_id=f.id and version_no=f.version_no;
    result:=jsonb_build_object('run',j.id,'ticket',j.nonce,'page',j.pages,'form',f.form_id,'snapshot',v.snapshot,
      'mapping',v.mapping,'context',v.context,'version',v.version_no,'hash',v.fingerprint,'url',e.registration_url,
      'opens',e.registration_opens_at,'deadline',e.registration_deadline,'ends',e.ends_at,
      'since',to_char(j.since_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'cursor',j.cursor_token);
  else
    if j.id is null or j.id is distinct from (msg->>'run')::uuid or j.lease_actor is distinct from actor
      or j.outcome<>'running' or j.lease_until<=stamp or j.config_revision is distinct from rev
      or j.pages is distinct from (msg->>'page')::integer or j.mapping_version<>f.version_no
      or (j.run_kind='backfill' and not own) then raise insufficient_privilege; end if;
    if op='verify' then return jsonb_build_object('valid',true); end if;
    if op='fail' then
      failure:=msg->>'error';
      if failure is null or failure not in ('AUTHORIZATION','PERMISSION','LOST','UNAVAILABLE','INVALID',
        'QUOTA','CURSOR','MALFORMED','STRUCTURE','STORAGE') then raise insufficient_privilege; end if;
    else
      if jsonb_typeof(msg->'rows') is distinct from 'array' or jsonb_array_length(msg->'rows')>50
        or not (msg ? 'next') or jsonb_typeof(msg->'failed') is distinct from 'array'
        or jsonb_array_length(msg->'failed')>50 then raise insufficient_privilege; end if;
      faults:=msg->'failed';
      for item in select jsonb_array_elements(msg->'rows') loop
        begin
          category:=udvab_private.import_observation(j,target,item,s.multiple);
        exception when data_exception or integrity_constraint_violation then
          faults:=faults||jsonb_build_array(jsonb_build_object('key',item->>'repairKey','reason','STORAGE'));
          continue;
        end;
        -- Even a replay can prove repair. A conflicting sighting in this
        -- traversal wins regardless of row or page order.
        update udvab_private.sync_failures set resolved_at=stamp
          where connection_id=f.id and resolved_at is null and traversal<>j.traversal
            and failure_key in (item->>'repairKey',item->>'anonymousKey');
        if category='repeat' then continue; end if;
        j.examined:=j.examined+1;
        if category='new' then j.added:=j.added+1;
        elsif category='edited' then j.edited:=j.edited+1;
        else j.skipped:=j.skipped+1; end if;
        if category<>'unchanged' then j.flagged:=j.flagged+1; end if;
      end loop;
      for item in select jsonb_array_elements(faults) loop
        insert into udvab_private.sync_failures(connection_id,failure_key,reason,traversal,last_seen)
          values(f.id,item->>'key',item->>'reason',j.traversal,stamp)
          on conflict(connection_id,failure_key) do update set traversal=excluded.traversal,
            reason=excluded.reason,last_seen=excluded.last_seen,resolved_at=null;
      end loop;
      select count(*) into j.failures from udvab_private.sync_failures
        where connection_id=f.id and resolved_at is null;
      j.cursor_token:=msg->>'next';
      j.pages:=j.pages+1;
      if j.cursor_token is null and j.failures>0 then failure:='UNRESOLVED'; end if;
    end if;
    if failure is not null then
      j.outcome:=case when j.pages>0 or j.examined>0 then 'partial' else 'failed' end;
      audit_action:=case when failure='STRUCTURE' then 'conflict' else 'failed' end;
    elsif j.cursor_token is null and j.failures=0 then
      j.outcome:='success';
      audit_action:='completed';
    end if;
    update udvab_private.registration_sync_runs set pages=j.pages,examined=j.examined,added=j.added,edited=j.edited,
      skipped=j.skipped,flagged=j.flagged,failures=j.failures,outcome=j.outcome,error_code=failure,
      cursor_token=j.cursor_token,nonce=gen_random_uuid(),lease_until=null,lease_actor=null,
      finished_at=case when j.outcome<>'running' then clock_timestamp() end where id=j.id returning * into j;
    result:=jsonb_build_object('outcome',j.outcome,'error',failure,'unresolved',j.failures);
  end if;
  if audit_action is not null then
    insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
      values(actor,'registration_sync.'||audit_action,'registration_sync_runs',j.id,
        jsonb_build_object('event',target,'kind',j.run_kind,'pages',j.pages,'examined',j.examined,'error',j.error_code));
  end if;
  return result;
end $$;

revoke all on function udvab_private.sync_revision(uuid),udvab_private.sync_ready(udvab_private.registration_forms,public.events,udvab_private.registration_settings),
  udvab_private.import_observation(udvab_private.registration_sync_runs,uuid,jsonb,boolean),
  udvab_private.invalidate_sync(),udvab_private.invalidate_sync_access(),public.sync_directory(),public.sync_workspace(uuid,integer),
  public.apply_registration_sync(text,text) from public,anon,authenticated,service_role;
grant execute on function public.sync_directory(),public.sync_workspace(uuid,integer),
  public.apply_registration_sync(text,text) to authenticated;
commit;
