-- 016. Read-only catalogue checks, no participant rows.
begin transaction read only;
with routines(sig,client,definer) as (values
 ('public.attendance_access()',true,true),('public.entry_workspace(uuid,jsonb)',true,true),
 ('public.entry_action(uuid,jsonb)',true,true),('udvab_private.entry_rows(uuid,uuid)',false,false),
 ('udvab_private.retire_entry()',false,true)
), rels(t,rel) as (
  select t,to_regclass('udvab_private.'||t) from (values ('entry_passes'),('entry_visits')) v(t)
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

 select t||' key integrity',exists(select from pg_constraint where conrelid=rel and contype='p')
 and (select count(*)=4 and bool_and(convalidated and case when confrelid='public.admin_members'::regclass then confdeltype='a' else confdeltype='r' end)
 from pg_constraint where conrelid=rel and contype='f')
 and not exists(select from pg_constraint where conrelid=rel and not convalidated) from rels
 union all
 select idx,exists(select from pg_index where indexrelid=to_regclass('udvab_private.'||idx)
 and indisunique and indisvalid and pg_get_expr(indpred,indrelid)=predicate and pg_get_indexdef(indexrelid) like '%'||keys||'%')
 from (values ('one_entry_pass','(revoked IS NULL)','(person)'),('one_entry_visit','(reversed IS NULL)','(event_id, person, occupant)')) x(idx,predicate,keys)
 union all
 select trig,exists(select from pg_trigger where tgname=trig and tgrelid=to_regclass(tbl) and tgenabled='O'
 and tgfoid=to_regprocedure('udvab_private.retire_entry()')
 and (trig<>'retire_member' or tgtype=19) /* BEFORE UPDATE FOR EACH ROW */)
 from (values ('retire_policy','udvab_private.registration_settings'),('retire_member','udvab_private.registration_members'),
 ('retire_registration','udvab_private.registrations'),('retire_event','public.events')) v(trig,tbl)
 union all
 select 'opaque pass digest only',exists(select from pg_constraint where conrelid=to_regclass('udvab_private.entry_passes')
 and contype='u' and pg_get_constraintdef(oid)='UNIQUE (digest)') and to_regprocedure('extensions.gen_random_bytes(integer)') is not null
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures
from checks order by (ok is not true) desc,label;
rollback;
