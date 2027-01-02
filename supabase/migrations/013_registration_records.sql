begin;

-- Leave 012's imported response, proposal and high-water identity intact.
alter table udvab_private.registrations
  add column managed jsonb,
  add column record_revision uuid not null default gen_random_uuid(),
  add column proposal_key uuid,
  add column reviewed_key uuid,
  add column match_keys text[] not null default '{}',
  add unique(id,event_id);
alter table udvab_private.registration_history
  add column reason_code text, add column affected_fields text[], add column peer_id uuid;

create table udvab_private.record_pairs (
  event_id uuid not null, a uuid not null, b uuid not null,
  decision text not null check(decision in ('distinct','duplicate','review')),
  child uuid, evidence text not null,
  primary key(a,b), check(a<b),
  check(case when decision='duplicate' then child is not null and child in (a,b) else child is null end),
  foreign key(a,event_id) references udvab_private.registrations(id,event_id) on delete restrict,
  foreign key(b,event_id) references udvab_private.registrations(id,event_id) on delete restrict
);
create unique index record_one_parent on udvab_private.record_pairs(child) where child is not null;
create index record_pairs_reverse on udvab_private.record_pairs(b,a);
alter table udvab_private.record_pairs enable row level security;
revoke all on udvab_private.record_pairs from public,anon,authenticated,service_role;

create function udvab_private.record_keys(target uuid, doc jsonb) returns text[]
language sql immutable set search_path='' as $$
  with contacts(email,phone) as (
    select doc->>'respondent',doc#>>'{fields,phone,0}'
    union all select doc#>>'{fields,contact_email,0}',null
    union all select m->>'email',m->>'phone' from jsonb_array_elements(doc->'members') m
  ), normalized as (
    select lower(btrim(email)) addr,regexp_replace(phone,'[^0-9]','','g') digits from contacts
  ), tokens as (
    select 'email' kind,addr val from normalized where addr ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    union all select 'phone',case when length(digits)=12 and left(digits,2)='91' then right(digits,10) else digits end
      from normalized where length(digits) between 7 and 15
  )
  select array(select kind||':'||encode(sha256(convert_to(target::text||':'||val,'UTF8')),'hex') from tokens order by 1)
$$;

create function udvab_private.record_stamp() returns trigger language plpgsql set search_path='' as $$
begin
  new.record_revision:=gen_random_uuid();
  if new.anonymized_at is not null or new.import_state='anonymized' then
    new.managed:=null; new.match_keys:='{}'; new.proposal_key:=null; new.reviewed_key:=null;
    return new;
  end if;
  if new.proposed is null then new.proposal_key:=null; new.reviewed_key:=null;
  elsif tg_op='INSERT' then new.proposal_key:=gen_random_uuid(); new.reviewed_key:=null;
  elsif new.proposal_key is null or new.proposed is distinct from old.proposed or new.response_hash is distinct from old.response_hash then
    new.proposal_key:=gen_random_uuid(); new.reviewed_key:=null;
  end if;
  new.match_keys:=array(select distinct k from unnest(
    udvab_private.record_keys(new.event_id,coalesce(new.managed,new.imported)) ||
    udvab_private.record_keys(new.event_id,case when new.proposal_key is distinct from new.reviewed_key then new.proposed end)
  ) k order by k);
  return new;
end $$;
create trigger record_stamp before insert or update on udvab_private.registrations
  for each row execute function udvab_private.record_stamp();
update udvab_private.registrations set managed=null where anonymized_at is null and import_state<>'anonymized' and imported is not null
  and not exists(select from udvab_private.registration_members m where m.registration_id=registrations.id and m.anonymized_at is not null);
create index record_contacts on udvab_private.registrations using gin(match_keys);
create index record_updated on udvab_private.registrations(event_id,updated_at desc,id);


create function udvab_private.record_visible(r udvab_private.registrations) returns boolean
language sql stable set search_path='' as $$
  select r.anonymized_at is null and r.import_state<>'anonymized' and r.imported is not null
    and not exists(select from udvab_private.registration_members m where m.registration_id=r.id and m.anonymized_at is not null)
$$;

-- Same 012 contract and grants. Also redact a response when any member is anonymized.
create or replace function public.sync_workspace(target uuid,page_no integer) returns jsonb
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
        case when udvab_private.record_visible(r) then left(coalesce(r.imported#>>'{fields,team_name,0}',r.imported#>>'{fields,full_name,0}'),160) end as label,
        case when udvab_private.record_visible(r) and r.imported->>'respondent' is not null
          then left(r.imported->>'respondent',1)||'•••@•••' end as email,
        case when udvab_private.record_visible(r) then 1+jsonb_array_length(r.imported->'members') end as size,
        case when not udvab_private.record_visible(r) then 'anonymized' else r.import_state end as state,
        case when udvab_private.record_visible(r) then r.review_reasons end as reasons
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

create function udvab_private.record_candidates(r udvab_private.registrations)
returns table(peer uuid, revision uuid, signals text[], state text, evidence text, changed boolean)
language sql stable set search_path='' as $$
  with ids as (
    select x.id from udvab_private.registrations x where x.event_id=r.event_id and x.id<>r.id and x.match_keys && r.match_keys
    union select b from udvab_private.record_pairs where a=r.id
    union select a from udvab_private.record_pairs where b=r.id
  ), matches as (
    select x.id,x.record_revision,
      array(select distinct split_part(k,':',1) from unnest(x.match_keys) k where k=any(r.match_keys) order by 1) hits,
      encode(sha256(convert_to(case when r.id<x.id then r.match_keys::text||x.match_keys::text
        else x.match_keys::text||r.match_keys::text end,'UTF8')),'hex') stamp
    from ids join udvab_private.registrations x on x.id=ids.id
    where x.event_id=r.event_id and udvab_private.record_visible(x)
  )
  select m.id,m.record_revision,m.hits,
    case when p.child=r.id then 'duplicate' when p.child=m.id then 'primary'
      when p.decision='distinct' and p.evidence=m.stamp then 'distinct' else 'review' end,
    m.stamp,coalesce(p.evidence<>m.stamp,false)
  from matches m left join udvab_private.record_pairs p on p.a=least(r.id,m.id) and p.b=greatest(r.id,m.id)
$$;

create function udvab_private.record_issues(r udvab_private.registrations,e public.events,doc jsonb)
returns text[] language plpgsql stable set search_path='' as $$
declare
  issues text[]:='{}'; n integer:=jsonb_array_length(doc->'members')+1;
  team boolean:=r.entry_type='team';
begin
  if nullif(btrim(doc#>>'{fields,full_name,0}'),'') is null or
    (team and nullif(btrim(doc#>>'{fields,team_name,0}'),'') is null) or exists(
      select from udvab_private.registration_mapping_versions v,
        jsonb_array_elements(v.mapping->'fields') f,jsonb_array_elements(v.snapshot->'questions') q
      where v.connection_id=r.connection_id and v.version_no=coalesce((doc->>'mapping_version')::integer,r.mapping_version)
        and f->>'id'=q->>'id' and (f->>'required'='true' or q->>'required'='true')
        and f->>'field' not in ('','ignore','ignored')
        and case when f->>'field' ~ '^member_[0-9]+_(name|phone|email)$' then
          not exists(select from jsonb_array_elements(doc->'members') member
            where member->>'slot'=split_part(f->>'field','_',2)
              and nullif(btrim(member->>split_part(f->>'field','_',3)),'') is not null)
          else nullif(btrim(doc#>>array['fields',f->>'field','0']),'') is null end)
    then issues:=array_append(issues,'missing_required'); end if;
  if (team and (n<coalesce(e.minimum_team_size,1) or n>coalesce(e.maximum_team_size,1) or e.participation_type='Individual'))
    or (not team and (n<>1 or e.participation_type='Team')) then issues:=array_append(issues,'team_size'); end if;
  if team and doc->>'deferred'='true' and n=1 then issues:=array_append(issues,'collection_deferred'); end if;
  if exists(select from jsonb_array_elements(doc->'members') with ordinality t(m,i)
    where nullif(btrim(m->>'name'),'') is null or (m->>'slot')::integer<>i
      or (nullif(m->>'email','') is not null and m->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'))
    then issues:=array_append(issues,'member_incomplete'); end if;
  if exists(select from (
      select doc#>>'{fields,phone,0}' phone union all select m->>'phone' from jsonb_array_elements(doc->'members') m
    ) phones where nullif(phone,'') is not null and (phone !~ '^[+0-9 ().-]+$'
      or length(regexp_replace(phone,'[^0-9]','','g')) not between 7 and 15 or length(phone)>254))
    then issues:=array_append(issues,'invalid_phone'); end if;
  if n>1 and exists(
    select k from (
      select 0 as slot,unnest(udvab_private.record_keys(r.event_id,doc-'members')) k
      union all
      select (m->>'slot')::integer,unnest(udvab_private.record_keys(r.event_id,jsonb_build_object('members',jsonb_build_array(m))))
      from jsonb_array_elements(doc->'members') m
    ) contacts group by k having count(distinct slot)>1)
    then issues:=array_append(issues,'repeated_member_contact'); end if;
  return issues;
end $$;

create function public.record_events() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(id order by title,id),'[]') from public.events
    where udvab_private.registration_allowed('view_records',id)
$$;

create function public.record_directory(target uuid, options jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  e public.events%rowtype;
  needle text:=lower(btrim(coalesce(options->>'search','')));
  digits text:=case when needle ~ '^[+0-9 ().-]+$' then regexp_replace(needle,'[^0-9]','','g') else '' end;
  page_no int;
begin
  if not udvab_private.registration_allowed('view_records',target) then raise insufficient_privilege; end if;
  if options is null or jsonb_typeof(options)<>'object' or octet_length(options::text)>2048 or length(needle)>100
    or coalesce(options->>'page','') !~ '^[1-9][0-9]{0,5}$' then raise invalid_parameter_value; end if;
  if options-array['search','page','type','review','members','pending','duplicates','sort']<>'{}'::jsonb
    or coalesce(options->>'type','') not in ('','individual','team')
    or coalesce(options->>'review','') not in ('','attention','identity')
    or coalesce(options->>'members','') not in ('','missing','complete')
    or coalesce(options->>'pending','') not in ('','yes','no')
    or coalesce(options->>'duplicates','') not in ('','review','primary','distinct','duplicate')
    or coalesce(options->>'sort','') not in ('','oldest','updated','firstUpdate')
    then raise invalid_parameter_value; end if;
  page_no:=(options->>'page')::integer;
  select * into strict e from public.events where id=target;
  return (
    with source as materialized (
      select r.id,r.submitted_at,r.updated_at,r.entry_type,coalesce(r.managed,r.imported) doc,
        r.proposal_key is distinct from r.reviewed_key as pending,
        r.correction_state='requested' as requested,
        udvab_private.record_issues(r,e,coalesce(r.managed,r.imported)) issues,
        array(select case when c.changed then 'review' else c.state end from udvab_private.record_candidates(r) c) matches,
        r.review_reasons && array['creation_conflict','timestamp_conflict','outside_window','unsupported_answer','invalid_answers','invalid_value','choice_changed'] as flagged
      from udvab_private.registrations r where r.event_id=target and udvab_private.record_visible(r)
    ), summary as materialized (
      select *,cardinality(issues)>0 or pending or requested or flagged or 'review'=any(matches) as attention,
        issues && array['member_incomplete','team_size','collection_deferred'] as incomplete
      from source
    ), filtered as (
      select * from summary where
        (coalesce(options->>'type','')='' or entry_type=options->>'type')
        and case options->>'review' when 'attention' then attention when 'identity' then not attention else true end
        and case options->>'members' when 'missing' then incomplete when 'complete' then not incomplete else true end
        and case options->>'pending' when 'yes' then pending or requested when 'no' then not (pending or requested) else true end
        and (coalesce(options->>'duplicates','')='' or options->>'duplicates'=any(matches))
        and (needle='' or strpos(id::text,needle)>0 or exists(
          select from (values (doc#>>'{fields,full_name,0}'),(doc#>>'{fields,team_name,0}'),
            (doc#>>'{fields,contact_email,0}'),(doc->>'respondent')) names(val) where strpos(lower(val),needle)>0)
          or exists(select from jsonb_array_elements(doc->'members') m
            where strpos(lower(m->>'name'),needle)>0 or strpos(lower(m->>'email'),needle)>0
            or (digits<>'' and strpos(regexp_replace(m->>'phone','[^0-9]','','g'),digits)>0))
          or (digits<>'' and strpos(regexp_replace(doc#>>'{fields,phone,0}','[^0-9]','','g'),digits)>0))
    ), results as (
      select id,entry_type as kind,submitted_at as submitted,updated_at as updated,
        left(coalesce(doc#>>'{fields,team_name,0}',doc#>>'{fields,full_name,0}'),150) as label,
        1+jsonb_array_length(doc->'members') as size,attention,incomplete,pending or requested as pending,
        array(select distinct x from unnest(matches) x) as matches
      from filtered order by
        case when options->>'sort'='oldest' then submitted_at end asc,
        case when options->>'sort'='updated' then updated_at end desc,
        case when options->>'sort'='firstUpdate' then updated_at end asc,
        submitted_at desc,id limit 12 offset (page_no-1)*12
    )
    select jsonb_build_object('title',e.title,'total',count(*),'attention',count(*) filter(where attention),
      'pending',count(*) filter(where pending or requested),'duplicates',count(*) filter(where 'review'=any(matches)),
      'count',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(results) from results),'[]'))
    from summary
  );
end $$;

create function udvab_private.record_locked(subject uuid) returns boolean language sql stable set search_path='' as $$
  select exists(select from udvab_private.registration_members where registration_id=subject
    and (membership not in ('pending','removed') or verified_email is not null or account_id is not null
      or confirmed_at is not null or anonymized_at is not null or (membership='pending' and provider_slot is null)))
$$;

create function public.record_detail(target uuid,subject uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  r udvab_private.registrations%rowtype;
  e public.events%rowtype;
  s udvab_private.registration_settings%rowtype;
  doc jsonb; proposal jsonb;
begin
  if not udvab_private.registration_allowed('view_records',target) then raise insufficient_privilege; end if;
  select * into r from udvab_private.registrations where event_id=target and id=subject;
  if not found or not udvab_private.record_visible(r) then return null; end if;
  select * into strict e from public.events where id=target;
  select * into s from udvab_private.registration_settings where event_id=target;
  doc:=coalesce(r.managed,r.imported);
  if r.proposal_key is distinct from r.reviewed_key then proposal:=r.proposed; end if;
  return jsonb_build_object('id',r.id,'title',e.title,'kind',r.entry_type,'revision',r.record_revision,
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
    'issues',udvab_private.record_issues(r,e,doc),'requested',r.correction_state='requested','reasons',r.review_reasons,
    'proposalIssues',case when proposal is null then '{}'::text[] else udvab_private.record_issues(r,e,proposal) end,
    'pairs',coalesce((select jsonb_agg(to_jsonb(c)-'evidence' order by c.peer) from udvab_private.record_candidates(r) c),'[]'),
    'history',coalesce((select jsonb_agg(jsonb_build_object('when',h.created_at,'actor',h.actor_kind,
      'organizer',h.organizer_id,'action',h.action,'reason',h.reason_code,'fields',h.affected_fields,'peer',h.peer_id)
      order by h.created_at desc,h.id) from udvab_private.registration_history h where h.registration_id=subject),'[]'));
end $$;

-- Organizer corrections are separate from participant modification requests.
create function public.change_record(target uuid,subject uuid,expected uuid,operation text,reason text,payload jsonb)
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
  return result;
end $$;

revoke all on function udvab_private.record_keys(uuid,jsonb),
  udvab_private.record_stamp(),
  udvab_private.record_visible(udvab_private.registrations),
  udvab_private.record_candidates(udvab_private.registrations),
  udvab_private.record_issues(udvab_private.registrations,public.events,jsonb),
  udvab_private.record_locked(uuid),
  public.record_events(),
  public.record_directory(uuid,jsonb),
  public.record_detail(uuid,uuid),
  public.change_record(uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.record_events(),
  public.record_directory(uuid,jsonb),
  public.record_detail(uuid,uuid),
  public.change_record(uuid,uuid,uuid,text,text,jsonb) to authenticated;
commit;
