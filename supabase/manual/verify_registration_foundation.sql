-- Catalogue only. Run after 010 as migration owner. No application rows or RPC calls.
begin transaction read only;
with installed as (select to_regclass('udvab_private.registration_mapping_versions') is not null as mapped, to_regclass('udvab_private.sync_observations') is not null as synced),
expected(tbl,cols,fks,checks) as (values
  ('registration_settings','event_id,revision,payment,approval,capacity,unit,waitlist,promotion,multiple,modifications,modify_until,withdrawals,withdraw_until,replacement_review,created_by,updated_by,created_at,updated_at',3,12),
  ('registration_permissions','member_id,revision,global_caps,assigned_caps,updated_by,updated_at',2,3),
  ('registration_assignments','member_id,event_id,assigned_by,assigned_at',3,0),
  ('registration_forms','id,event_id,form_id,active,verified_collection,created_by,created_at,updated_at',case when (select mapped from installed) then 5 else 2 end,case when (select mapped from installed) then 7 else 2 end),
  ('registration_fields','id,connection_id,question_id,field_key,required,updated_by,updated_at',2,2),
  ('registrations','id,event_id,connection_id,response_id,submitted_at,response_updated_at,received_at,updated_at,entry_type,approval_state,payment_state,allocation,withdrawal_state,correction_state,duplicate_state,anonymized_at',case when (select synced from installed) then 3 else 2 end,case when (select synced from installed) then 12 else 11 end),
  ('registration_members','id,registration_id,member_role,membership,verified_email,identity_source,account_id,confirmed_at,anonymized_at,created_at,updated_at',2,case when (select synced from installed) then 10 else 9 end),
  ('registration_history','id,registration_id,actor_kind,organizer_id,action,created_at',2,3),
  ('registration_sync_runs','id,connection_id,run_kind,requested_by,started_at,finished_at,outcome,error_code',case when (select synced from installed) then 4 else 2 end,case when (select synced from installed) then 7 else 6 end)
), rels as (
  select e.*,c.oid,c.relrowsecurity from expected e left join pg_class c
    on c.relname=e.tbl and c.relnamespace='udvab_private'::regnamespace and c.relkind='r'
), expected_fk(tbl,src,dest,refcols,del) as (values
  -- Migration 010 uses NO ACTION (a) for attribution, RESTRICT (r) for
  -- structural relationships and SET NULL (n) only for the Auth account.
  ('registration_settings','event_id','public.events','id','r'),
  ('registration_settings','created_by','public.admin_members','user_id','a'),
  ('registration_settings','updated_by','public.admin_members','user_id','a'),
  ('registration_permissions','member_id','public.admin_members','user_id','r'),
  ('registration_permissions','updated_by','public.admin_members','user_id','a'),
  ('registration_assignments','member_id','udvab_private.registration_permissions','member_id','r'),
  ('registration_assignments','event_id','public.events','id','r'),
  ('registration_assignments','assigned_by','public.admin_members','user_id','a'),
  ('registration_forms','event_id','public.events','id','r'),
  ('registration_forms','created_by','public.admin_members','user_id','a'),
  ('registration_fields','connection_id','udvab_private.registration_forms','id','r'),
  ('registration_fields','updated_by','public.admin_members','user_id','a'),
  ('registrations','event_id','public.events','id','r'),
  ('registrations','connection_id,event_id','udvab_private.registration_forms','id,event_id','r'),
  ('registration_members','registration_id','udvab_private.registrations','id','r'),
  ('registration_members','account_id','auth.users','id','n'),
  ('registration_history','registration_id','udvab_private.registrations','id','r'),
  ('registration_history','organizer_id','public.admin_members','user_id','a'),
  ('registration_sync_runs','connection_id','udvab_private.registration_forms','id','r'),
  ('registration_sync_runs','requested_by','public.admin_members','user_id','a')
  union all
  select 'registration_forms',col,'public.admin_members','user_id','a'
    from (values ('approved_by'),('changed_by'),('archived_by')) x(col) where (select mapped from installed)
  union all
  select tbl,'connection_id,mapping_version','udvab_private.registration_mapping_versions','connection_id,version_no','r'
  from (values ('registrations'),('registration_sync_runs')) additions(tbl) where (select synced from installed)
  union all
  select 'registration_sync_runs','lease_actor','public.admin_members','user_id','a' where (select synced from installed)
), actual_fk as (
  select r.tbl,c.confrelid,c.confdeltype::text as del,c.convalidated,
    array(select a.attname::text from unnest(c.conkey) with ordinality k(num,pos)
          join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.num and not a.attisdropped
          order by k.pos) as src,
    array(select a.attname::text from unnest(c.confkey) with ordinality k(num,pos)
          join pg_attribute a on a.attrelid=c.confrelid and a.attnum=k.num and not a.attisdropped
          order by k.pos) as refcols
  from rels r join pg_constraint c on c.conrelid=r.oid and c.contype='f'
), clients(who) as (values ('anon'::name),('authenticated'::name)),
routines(sig,visitor,signed_in,definer) as (values
    ('udvab_private.reset_registration_access()',false,false,true),
    ('udvab_private.registration_allowed(text,uuid)',false,false,false),
    ('udvab_private.policy_matches(udvab_private.registration_settings,public.events)',false,false,false),
    ('public.registration_access(uuid)',false,true,true),
    ('public.save_registration_access(uuid,uuid,text[],text[],uuid[])',false,true,true),
    ('public.registration_policy_events()',false,true,true),
    ('public.registration_policy(uuid)',false,true,true),
    ('public.save_registration_policy(uuid,timestamptz,uuid,jsonb)',false,true,true)
), results(label,ok) as (
  select tbl||' / columns and primary key',oid is not null and
    not exists(select from unnest(string_to_array(cols,',')) k where not exists (
      select from pg_attribute a where a.attrelid=r.oid and a.attname=k and not a.attisdropped))
    and exists(select from pg_constraint c where c.conrelid=r.oid and c.contype='p')
    from rels r
  union all
  select tbl||' / validated foreign keys and checks',oid is not null and
    (select count(*) from actual_fk a where a.tbl=r.tbl)=r.fks
    and (select count(*) from expected_fk e where e.tbl=r.tbl)=r.fks
    and not exists (
      select from expected_fk e where e.tbl=r.tbl and not exists (
        select from actual_fk a where a.tbl=e.tbl and a.convalidated
          and a.src=string_to_array(e.src,',') and a.confrelid=to_regclass(e.dest)
          and a.refcols=string_to_array(e.refcols,',') and a.del=e.del))
    and (select count(*) from pg_constraint c where c.conrelid=r.oid and c.contype='c')=r.checks
    and not exists (select from pg_constraint c where c.conrelid=r.oid and c.contype='c' and not c.convalidated)
    from rels r
  union all
  select tbl||' / RLS default deny',relrowsecurity and not exists
    (select from pg_policy p where p.polrelid=r.oid) from rels r
  union all
  select tbl||' / no table or column access for '||who::text,oid is not null
    and not has_table_privilege(who,oid,'SELECT,INSERT,UPDATE,DELETE,REFERENCES,TRIGGER,TRUNCATE')
    and not has_any_column_privilege(who,oid,'SELECT,INSERT,UPDATE,REFERENCES') from rels cross join clients
  union all
  select sig||' / execution, definer and path',p.oid is not null and p.prosecdef=definer
    and has_function_privilege('anon',p.oid,'EXECUTE')=visitor
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=signed_in
    and p.proconfig && array['search_path=""','search_path=']
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g
      where g.grantee=0 and g.privilege_type='EXECUTE')
    from routines left join pg_proc p on p.oid=to_regprocedure(sig)
  union all
  select 'Index '||idx,exists(select from pg_index i where i.indexrelid=to_regclass('udvab_private.'||idx)
    and indisvalid and indisready and (not partial_unique or (indisunique and indpred is not null)))
    from (values ('registration_assignment_event',false),
      ('registration_active_form',true),
      ('registration_form_event',false),
      ('registration_event_queue',false),
      ('registration_submitter',true),
      ('registration_member_email',false),
      ('registration_member_account',false),
      ('registration_history_order',false),
      ('registration_sync_order',false)) x(idx,partial_unique)
  union all
  select 'Unique '||tbl||' '||keys,exists(select from pg_constraint c
    where c.conrelid=to_regclass('udvab_private.'||tbl) and c.contype in ('u','p')
    and pg_get_constraintdef(c.oid) like '%'||keys||'%')
    from (values ('registration_forms','(form_id)'),('registrations','(connection_id, response_id)'),
      ('registration_assignments','(member_id, event_id)'),('registration_fields','(connection_id, question_id)'),
      ('registration_fields','(connection_id, field_key)')) x(tbl,keys)
  union all
  select 'No client schema creation',not exists(select from clients where has_schema_privilege(who,'udvab_private','CREATE'))
  union all
  select 'Membership reset on insert and update',exists(select from pg_trigger where
    tgrelid='public.admin_members'::regclass and tgname='registration_term' and tgtype=21 and tgenabled='O'
    and tgfoid=to_regprocedure('udvab_private.reset_registration_access()'))
  union all
  select 'Owner gate, membership lock and revision checks',exists(select from pg_proc where
    oid=to_regprocedure('public.save_registration_access(uuid,uuid,text[],text[],uuid[])')
    and prosrc like '%authorize_management(''owner'',false)%' and prosrc like '%revision=expected%'
    and prosrc like '%public.audit_logs%')
  union all
  select 'Policy scope, event and policy version guards',exists(select from pg_proc where
    oid=to_regprocedure('public.save_registration_policy(uuid,timestamptz,uuid,jsonb)')
    and prosrc like '%registration_allowed(''manage_policy'',target)%'
    and prosrc like '%prior is distinct from expected%' and prosrc like '%e.updated_at is distinct from event_version%'
    and prosrc like '%public.audit_logs%')
  union all
  select 'Existing audit protection',exists(select from pg_policies where schemaname='public' and tablename='audit_logs'
    and policyname='owner_audit' and cmd='SELECT') and not exists(select from clients where
    has_table_privilege(who,'public.audit_logs','INSERT,UPDATE,DELETE,TRUNCATE') or
    has_any_column_privilege(who,'public.audit_logs','INSERT,UPDATE'))
  union all
  select 'Existing public eligibility and private form',has_function_privilege('anon','public.registration_form(uuid)','EXECUTE')
    and not has_function_privilege('anon','public.editor_form(uuid)','EXECUTE') and not exists (
      select from clients where has_column_privilege(who,'public.events','registration_url','SELECT'))
  union all
  select 'Existing event triggers intact',3=(select count(*) from pg_trigger where tgrelid='public.events'::regclass
    and tgname in ('schedule_notice','stamp','audit_change') and tgenabled='O')
)
select label,case when ok then 'PASS' else 'FAIL' end as result,
  count(*) filter (where ok is not true) over () as failures from results order by (ok is not true) desc,label;
rollback;
