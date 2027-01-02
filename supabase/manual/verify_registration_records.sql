-- 013. Run as migration owner. No stored participant values or writes.
begin transaction read only;
with routines(sig,client) as (values
  ('udvab_private.record_keys(uuid,jsonb)',false),
  ('udvab_private.record_stamp()',false),
  ('udvab_private.record_visible(udvab_private.registrations)',false),
  ('udvab_private.record_candidates(udvab_private.registrations)',false),
  ('udvab_private.record_issues(udvab_private.registrations,public.events,jsonb)',false),
  ('udvab_private.record_locked(uuid)',false),
  ('public.record_events()',true),
  ('public.record_directory(uuid,jsonb)',true),
  ('public.record_detail(uuid,uuid)',true),
  ('public.change_record(uuid,uuid,uuid,text,text,jsonb)',true)
), pairs as (
  select to_regclass('udvab_private.record_pairs') rel
), checks(label,ok) as (
  select sig,p.oid is not null and p.prosecdef=client
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=client
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('service_role',p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0)
    and exists(select from unnest(p.proconfig) cfg where cfg in ('search_path=""','search_path='))
  from routines left join pg_proc p on p.oid=to_regprocedure(sig)
  union all
  select 'Private / '||t||' / '||who,c.relrowsecurity and not has_any_column_privilege(who::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    and not has_table_privilege(who::name,c.oid,'DELETE,TRUNCATE,TRIGGER')
  from (values ('record_pairs'),('registrations'),('registration_members'),('registration_history')) tab(t)
    cross join (values ('anon'),('authenticated')) roles(who)
    left join pg_class c on c.oid=to_regclass('udvab_private.'||t)
  union all
  select 'Column / '||t||'.'||col,exists(select from pg_attribute a where a.attrelid=to_regclass('udvab_private.'||t)
    and a.attname=col and not a.attisdropped and a.atttypid=typ::regtype and a.attnotnull=required)
  from (values ('registrations','managed','jsonb',false),('registrations','record_revision','uuid',true),
    ('registrations','proposal_key','uuid',false),('registrations','reviewed_key','uuid',false),
    ('registrations','match_keys','text[]',true),('registration_history','reason_code','text',false),
    ('registration_history','affected_fields','text[]',false),('registration_history','peer_id','uuid',false)) x(t,col,typ,required)
  union all
  select 'Ordered pairs / unique parent / three checks',
    (select count(*)=3 from pg_constraint where conrelid=rel and contype='c' and convalidated)
    and exists(select from pg_constraint where conrelid=rel and contype='p' and pg_get_constraintdef(oid)='PRIMARY KEY (a, b)')
    and exists(select from pg_index where indrelid=rel and indexrelid=to_regclass('udvab_private.record_one_parent')
      and indisunique and indisvalid and pg_get_indexdef(indexrelid) like '%(child) WHERE (child IS NOT NULL)%') from pairs
  union all
  select 'Same-event FK / '||side,exists(select from pg_constraint fk where fk.conrelid=rel and fk.contype='f'
    and fk.confrelid=to_regclass('udvab_private.registrations') and fk.confdeltype='r' and fk.convalidated
    and (select string_agg(a.attname,',' order by i) from unnest(fk.conkey) with ordinality x(n,i)
      join pg_attribute a on a.attrelid=fk.conrelid and a.attnum=x.n)=side||',event_id'
    and (select string_agg(a.attname,',' order by i) from unnest(fk.confkey) with ordinality x(n,i)
      join pg_attribute a on a.attrelid=fk.confrelid and a.attnum=x.n)='id,event_id')
  from pairs cross join (values ('a'),('b')) sides(side)
  union all
  select 'Index / '||idx,exists(select from pg_index where indexrelid=to_regclass('udvab_private.'||idx) and indisvalid and indisready)
    from (values ('record_contacts'),('record_updated'),('record_pairs_reverse')) x(idx)
  union all
  select 'Before insert/update stamp',exists(select from pg_trigger where tgrelid=to_regclass('udvab_private.registrations')
    and tgtype=23 and tgenabled='O' and tgfoid=to_regprocedure('udvab_private.record_stamp()'))
  union all
  select 'Mutation guard / '||marker,exists(select from pg_proc where oid=to_regprocedure('public.change_record(uuid,uuid,uuid,text,text,jsonb)')
    and strpos(prosrc,marker)>0) from (values ('authorize_management'),('view_records'),('manage_records'),('for update'),
    ('record_visible'),('record_locked'),('r.record_revision'),('r.proposal_key'),('other.record_revision'),('sync_revision'),
    ('child in (subject,other.id)'),('registration_history'),('public.audit_logs')) guards(marker)
  union all
  select 'Sync preview redaction',exists(select from pg_proc where oid=to_regprocedure('public.sync_workspace(uuid,integer)')
    and prosrc like '%if preview then%record_visible(r)%')
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures from checks order by label;

-- Execute only private read helpers with synthetic values. These do not simulate an authenticated session.
with samples as (
  select '00000000-0000-0000-0000-000000000001'::uuid event,
    '{"respondent":"DEMO@example.invalid","fields":{"full_name":["Demo"],"team_name":["Lab"],"phone":["+91 90000 00001"]},"members":[{"name":"Two","slot":1,"email":"demo@example.invalid"}]}'::jsonb doc,
    jsonb_populate_record(null::udvab_private.registrations,'{"entry_type":"team","event_id":"00000000-0000-0000-0000-000000000001"}') r,
    jsonb_populate_record(null::public.events,'{"minimum_team_size":2,"maximum_team_size":2,"participation_type":"Team"}') e
), checks as (
  select x.* from samples cross join lateral (values
    ('Same phone and email across member roles',udvab_private.record_keys(event,doc) @>
      udvab_private.record_keys(event,'{"members":[{"phone":"9000000001","email":"demo@example.invalid"}]}') and
      cardinality(udvab_private.record_keys(event,doc))=3),
    ('Different events',not (udvab_private.record_keys(event,doc) && udvab_private.record_keys('00000000-0000-0000-0000-000000000002',doc))),
    ('No name matching',cardinality(udvab_private.record_keys(event,'{"fields":{"full_name":["Demo"]}}'))=0),
    ('Leader included and overlap flagged',udvab_private.record_issues(r,e,doc)=array['repeated_member_contact']),
    ('Deferred team',udvab_private.record_issues(r,e,doc||'{"members":[],"deferred":true}'::jsonb) @> array['team_size','collection_deferred']),
    ('Missing leader',udvab_private.record_issues(r,e,doc#-'{fields,full_name}') @> array['missing_required']),
    ('Invalid member',udvab_private.record_issues(r,e,doc#-'{members,0,name}') @> array['member_incomplete'])
  ) x(label,ok)
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures from checks;
rollback;
