-- 015. Catalogue only. No RPC, Vault, Auth or participant reads.
begin transaction read only;
with routines(sig,client,definer) as (values
  ('public.registration_tools()',true,true),
  ('udvab_private.notification_recipient(udvab_private.registrations)',false,false),
  ('udvab_private.notification_snapshot(udvab_private.registrations)',false,false),
  ('udvab_private.capture_registration_notice()',false,true),
  ('udvab_private.notice_state(udvab_private.registration_outbox,udvab_private.registrations)',false,false),
  ('public.notification_workspace(uuid,integer,text,text)',true,true),
  ('public.process_registration_notice(text,text)',true,true),
  ('public.registration_export(uuid,jsonb,text)',true,true),
  ('udvab_private.handle_notice(jsonb)',false,false)
), rels(t,rel) as (
  select t,to_regclass('udvab_private.'||t) from (values ('registration_outbox'),('notification_attempts')) v(t)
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
  select t||' primary and foreign keys',
    exists(select from pg_constraint where conrelid=rel and contype='p')
    and (select count(*)=2 and bool_and(convalidated and confdeltype='r') from pg_constraint where conrelid=rel and contype='f')
    and not exists(select from pg_constraint where conrelid=rel and not convalidated)
    from rels
  union all
  select 'Composite registration scope',exists(select from pg_constraint where conrelid=to_regclass('udvab_private.registration_outbox')
    and confrelid=to_regclass('udvab_private.registrations') and pg_get_constraintdef(oid) like 'FOREIGN KEY (registration_id, event_id)%registrations(id, event_id)%')
  union all
  select 'Unique / '||keydef,exists(select from pg_constraint where conrelid=to_regclass('udvab_private.'||tab)
    and contype='u' and pg_get_constraintdef(oid)=keydef)
    from (values ('registration_outbox','UNIQUE (registration_id, transaction_id)'),('notification_attempts','UNIQUE (claim_id)')) x(tab,keydef)
  union all
  select 'Index / '||idx,exists(select from pg_index where indexrelid=to_regclass('udvab_private.'||idx) and indisready and indisvalid)
    from (values ('outbox_event'),('outbox_ready'),('notification_rate')) x(idx)
  union all
  select 'History after insert',exists(select from pg_trigger where tgrelid=to_regclass('udvab_private.registration_history')
    and tgname='registration_notice' and tgtype=5 and tgenabled='O' and tgfoid=to_regprocedure('udvab_private.capture_registration_notice()'))
  union all
  select 'Global and event permission check',exists(select from pg_constraint where conrelid=to_regclass('udvab_private.registration_permissions')
    and conname='registration_scope_allowlist' and convalidated and pg_get_constraintdef(oid) like '%global_caps%manage_notifications%assigned_caps%manage_notifications%')
  union all
  select n||' / '||marker,exists(select from pg_proc where proname=n and pronamespace=to_regnamespace(ns) and strpos(prosrc,marker)>0)
    from (values ('udvab_private','registration_allowed','manage_notifications'),('udvab_private','registration_allowed','registration_assignments'),
    ('udvab_private','notification_recipient','google_email'),('udvab_private','notification_recipient','provider_slot=0'),
    ('udvab_private','notification_recipient','google_signin'),('udvab_private','notice_state','recipient_key is distinct'),
    ('udvab_private','handle_notice','manage_notifications'),('udvab_private','handle_notice','view_records'),
    ('udvab_private','handle_notice','skip locked'),('udvab_private','handle_notice','q.attempts<3'),
    ('udvab_private','handle_notice','when sending then ''unknown'''),('public','process_registration_notice','udvab-notice-v1:'),
    ('public','notification_workspace','manage_notifications'),('public','registration_export','export_records'),
    ('public','registration_export','verify_payment'),('public','registration_export','view_records'),
    ('public','registration_export','record_visible'),('public','registration_export','registration_export.generated'),
    ('public','registration_export','confirmation is distinct from token')) x(ns,n,marker)
)
select label,case when ok then 'PASS' else 'FAIL' end result,count(*) filter(where ok is not true) over() failures
from checks order by label;
rollback;
