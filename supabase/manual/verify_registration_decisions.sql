-- Catalogue and pure helper probes only. No stored application records or mutations.
begin transaction read only;
with expected(sig,client) as (values
  ('udvab_private.pay_key(jsonb)',false),
  ('udvab_private.decision_version(uuid)',false),
  ('udvab_private.seats(jsonb,text)',false),
  ('udvab_private.used_places(uuid,text)',false),
  ('udvab_private.decision_facts(udvab_private.registrations,public.events,udvab_private.registration_settings)',false),
  ('udvab_private.decision_log(udvab_private.registrations,text,text,uuid,boolean)',false),
  ('udvab_private.queue_first(public.events,udvab_private.registration_settings)',false),
  ('udvab_private.advance_queue(public.events,udvab_private.registration_settings,uuid,uuid)',false),
  ('udvab_private.place_entry(public.events,udvab_private.registration_settings,uuid,uuid)',false),
  ('udvab_private.evaluate_entry(public.events,udvab_private.registration_settings,uuid,uuid)',false),
  ('udvab_private.reconsider_entry(udvab_private.registrations,public.events,udvab_private.registration_settings,uuid,text)',false),
  ('public.decision_workspace(uuid,jsonb)',true),
  ('public.apply_decision(uuid,uuid,uuid,text,text,text,boolean,boolean,boolean)',true)
), checks(label,ok) as (
  select sig,p.oid is not null and p.prosecdef=client
    and p.proowner=(select proowner from pg_proc where oid=to_regprocedure('public.change_record(uuid,uuid,uuid,text,text,jsonb)'))
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=client
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('service_role',p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl where acl.grantee=0)
    and exists(select from unnest(p.proconfig) cfg where cfg in ('search_path=""','search_path='))
  from expected x left join pg_proc p on p.oid=to_regprocedure(x.sig)
  union all
  select 'RPC overload / '||n,count(p.oid)=1 from (values ('decision_workspace'),('apply_decision')) x(n)
    left join pg_proc p on p.proname=n and p.pronamespace='public'::regnamespace group by n
  union all
  select 'Private column / '||col,exists(select from pg_attribute a join pg_class c on c.oid=a.attrelid
    where c.oid=to_regclass('udvab_private.'||t) and c.relrowsecurity and a.attname=col and a.atttypid=typ::regtype
      and not a.attisdropped and a.attnotnull=req
      and not has_column_privilege('authenticated',c.oid,a.attnum,'SELECT,UPDATE,INSERT')
      and not has_column_privilege('anon',c.oid,a.attnum,'SELECT,UPDATE,INSERT'))
  from (values ('registrations','queued_at','timestamptz',false),('registrations','payment_stamp','text',false),
    ('registrations','identity_ack','boolean',true),('registration_history','transition','jsonb',false)) x(t,col,typ,req)
  union all
  select 'Index / '||idx,exists(select from pg_index i where i.indrelid=to_regclass('udvab_private.registrations')
    and i.indexrelid=to_regclass('udvab_private.'||idx) and i.indisready and i.indisvalid and i.indpred is not null)
  from (values ('decision_queue'),('decision_places'),('decision_references')) x(idx)
  union all
  select 'Guard / '||n||' / '||marker,exists(select from pg_proc p where p.proname=n
    and p.pronamespace=to_regnamespace(ns) and strpos(p.prosrc,marker)>0)
  from (values ('public','apply_decision','authorize_management'),('public','apply_decision','view_records'),
    ('public','apply_decision','verify_payment'),('public','apply_decision','decide'),
    ('public','apply_decision','version_token is distinct'),('public','apply_decision','expected is distinct'),
    ('public','apply_decision','where id=target for update'),('public','apply_decision','ack_identity is not true'),
    ('public','apply_decision','resolve_conflict is not true'),('public','record_detail','verify_payment'),
    ('public','change_record','reconsider_entry'),('public','change_record','select record_revision into strict result'),
    ('udvab_private','advance_queue','while moved<20'),('udvab_private','advance_queue','used+units>s.capacity'),
    ('udvab_private','queue_first','order by r.queued_at,r.id'),('udvab_private','decision_facts','record_candidates'),
    ('udvab_private','decision_facts','record_visible'),('udvab_private','decision_facts','record_issues'),
    ('udvab_private','decision_log','registration_history'),('udvab_private','decision_log','audit_logs')) x(ns,n,marker)
  union all
  select 'Team and participant units',udvab_private.seats('{"members":[{},{}]}','teams')=1
    and udvab_private.seats('{"members":[{},{}]}','participants')=3 and udvab_private.seats('{"members":[]}','participants')=1
  union all
  select 'Reference normalization',udvab_private.pay_key('{"fields":{"payment_reference":["aB- 12"]}}')
    =udvab_private.pay_key('{"fields":{"payment_reference":["AB12"]}}') and udvab_private.pay_key('{}') is null
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures
from checks order by label;
rollback;
