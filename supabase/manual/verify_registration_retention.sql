-- 017. Read-only structural checks. No secret, participant or RPC reads.
begin transaction read only;
with routines(sig,client,definer) as (values
 ('public.registration_retention(text,text)',true,true),
 ('udvab_private.retention_operation(jsonb)',false,false),
 ('udvab_private.retention_block(udvab_private.registrations,public.events,udvab_private.registration_settings)',false,false),
 ('udvab_private.retention_tag(uuid,text)',false,false),
 ('udvab_private.retention_repair(text)',false,false),
 ('udvab_private.skip_retired_failure()',false,true)
), rels(t,rel) as (
  select t,to_regclass('udvab_private.'||t) from (values ('retention_key'),('retention_policy'),('retention_suppression'),('retention_log')) v(t)
), checks(label,ok) as (
  select sig,p.oid is not null and p.prosecdef=definer
    and p.proowner=(select proowner from pg_proc where oid=to_regprocedure('public.apply_registration_sync(text,text)'))
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=client
    and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('service_role',p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0)
    and exists(select from unnest(p.proconfig) c where c in ('search_path=""','search_path='))
  from routines left join pg_proc p on p.oid=to_regprocedure(sig)
  union all
  select t||' private / '||who,c.relrowsecurity and not has_any_column_privilege(who::name,rel,'SELECT,UPDATE,INSERT,REFERENCES')
    and not has_table_privilege(who::name,rel,'DELETE,TRUNCATE,TRIGGER')
    and not exists(select from pg_policy where polrelid=rel)
    from rels cross join (values ('anon'),('authenticated'),('service_role')) roles(who)
    left join pg_class c on c.oid=rel
  union all


 select 'Suppression key initialized',count(*)=1 from udvab_private.retention_key
 union all select 'Malformed response protection',exists(select from pg_trigger where tgname='skip_retired' and tgenabled='O'
 and tgrelid='udvab_private.sync_failures'::regclass and tgfoid=to_regprocedure('udvab_private.skip_retired_failure()') and tgtype=7)
 union all select 'Import guard',exists(select from pg_proc where oid=to_regprocedure('udvab_private.import_observation(udvab_private.registration_sync_runs,uuid,jsonb,boolean)')
 and strpos(prosrc,'retention_suppression') between 1 and strpos(prosrc,'select * into prior'))
 union all select 'Reserved places',exists(select from pg_proc where oid=to_regprocedure('udvab_private.used_places(uuid,text)') and strpos(prosrc,'retention_log')>0)
 union all select 'Manual default',exists(select from information_schema.columns where table_schema='udvab_private' and table_name='retention_policy'
 and column_name='days' and is_nullable='YES' and column_default is null)
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures
from checks order by (ok is not true) desc,label;
rollback;
