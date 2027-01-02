-- SQL Editor inventory. No application data or credentials are returned.
begin transaction read only;

-- One row per expectation plus an overall structural result. A missing object
-- fails its check. Run after 001–012. No policies or RPCs are exercised here.
with
app(name) as (values ('events'),('schedule_activities'),('announcements'),('admin_members'),
  ('admin_invitations'),('site_settings'),('audit_logs'),('ownership_transfers')),
relations as (
  select name, c.oid as rel, c.relrowsecurity as rls from app
  left join pg_class c on c.relnamespace='public'::regnamespace and c.relname=name and c.relkind='r'
),
auth_columns(tbl,col,kind) as (values
  ('users','id','uuid'),('users','email','text'),('users','email_confirmed_at','timestamptz'),
  ('users','deleted_at','timestamptz'),('users','banned_until','timestamptz'),
  ('identities','user_id','uuid'),('identities','identity_data','jsonb'),('identities','provider','text'),
  ('sessions','id','uuid'),('sessions','user_id','uuid'),('sessions','created_at','timestamptz'),
  ('sessions','not_after','timestamptz')
),
required_triggers(tbl,trig,fn,mask) as (
  select name,'stamp',case when name='schedule_activities' then 'stamp_activity' else 'stamp' end,23 from app where name <> 'audit_logs'
  union all select name,'audit_change','record_change',29 from app where name <> 'audit_logs'
  union all select name,'schedule_notice','prepare_schedule_notice',17 from app where name in ('events','schedule_activities')
  union all select 'admin_members','registration_term','reset_registration_access',21
  union all select 'admin_members','preserve_owner','require_owner',29
  union all select 'admin_members','revoke_pending_offers','cancel_stale_offers',17
),
management(sig) as (values ('invite_admin(text)'),('accept_invitation(uuid)'),
  ('revoke_invitation(uuid)'),('set_admin_active(uuid,boolean)'),('initiate_transfer(uuid)'),
  ('accept_transfer(uuid)'),('cancel_transfer(uuid)')),
-- Expected effective EXECUTE for anon, authenticated, then SECURITY DEFINER.
routines(sig,visitor,signed_in,definer) as (
  values ('public.registration_form(uuid)',true,true,true),
    ('udvab_private.reset_registration_access()',false,false,true),
    ('udvab_private.registration_allowed(text,uuid)',false,false,false),
    ('udvab_private.policy_matches(udvab_private.registration_settings,public.events)',false,false,false),
    ('public.registration_access(uuid)',false,true,true),
    ('public.save_registration_access(uuid,uuid,text[],text[],uuid[])',false,true,true),
    ('udvab_private.form_context(public.events,udvab_private.registration_settings)',false,false,false),
    ('udvab_private.form_revision(uuid)',false,false,false),
    ('udvab_private.protect_form_history()',false,false,false),
    ('udvab_private.protect_form_url()',false,false,true),
    ('public.form_link_locked(uuid)',false,true,true),
    ('udvab_private.record_keys(uuid,jsonb)',false,false,false),
    ('udvab_private.record_stamp()',false,false,false),
    ('udvab_private.record_visible(udvab_private.registrations)',false,false,false),
    ('udvab_private.record_candidates(udvab_private.registrations)',false,false,false),
    ('udvab_private.record_issues(udvab_private.registrations,public.events,jsonb)',false,false,false),
    ('udvab_private.record_locked(uuid)',false,false,false),
    ('udvab_private.pay_key(jsonb)',false,false,false),
    ('udvab_private.decision_version(uuid)',false,false,false),
    ('udvab_private.seats(jsonb,text)',false,false,false),
    ('udvab_private.used_places(uuid,text)',false,false,false),
    ('udvab_private.decision_facts(udvab_private.registrations,public.events,udvab_private.registration_settings)',false,false,false),
    ('udvab_private.decision_log(udvab_private.registrations,text,text,uuid,boolean)',false,false,false),
    ('udvab_private.queue_first(public.events,udvab_private.registration_settings)',false,false,false),
    ('udvab_private.advance_queue(public.events,udvab_private.registration_settings,uuid,uuid)',false,false,false),
    ('udvab_private.place_entry(public.events,udvab_private.registration_settings,uuid,uuid)',false,false,false),
    ('udvab_private.evaluate_entry(public.events,udvab_private.registration_settings,uuid,uuid)',false,false,false),
    ('udvab_private.reconsider_entry(udvab_private.registrations,public.events,udvab_private.registration_settings,uuid,text)',false,false,false),
    ('udvab_private.handle_notice(jsonb)',false,false,false),
    ('public.registration_tools()',false,true,true),
    ('public.attendance_access()',false,true,true),
    ('public.entry_workspace(uuid,jsonb)',false,true,true),
    ('public.registration_retention(text,text)',false,true,true),
    ('udvab_private.retention_operation(jsonb)',false,false,false),
    ('udvab_private.retention_block(udvab_private.registrations,public.events,udvab_private.registration_settings)',false,false,false),
    ('udvab_private.retention_tag(uuid,text)',false,false,false),
    ('udvab_private.retention_repair(text)',false,false,false),
    ('udvab_private.skip_retired_failure()',false,false,true),
    ('public.entry_action(uuid,jsonb)',false,true,true),
    ('udvab_private.entry_rows(uuid,uuid)',false,false,false),
    ('udvab_private.retire_entry()',false,false,true),
    ('udvab_private.notification_recipient(udvab_private.registrations)',false,false,false),
    ('udvab_private.notification_snapshot(udvab_private.registrations)',false,false,false),
    ('udvab_private.capture_registration_notice()',false,false,true),
    ('udvab_private.notice_state(udvab_private.registration_outbox,udvab_private.registrations)',false,false,false),
    ('public.notification_workspace(uuid,integer,text,text)',false,true,true),
    ('public.process_registration_notice(text,text)',false,true,true),
    ('public.registration_export(uuid,jsonb,text)',false,true,true),
    ('public.decision_workspace(uuid,jsonb)',false,true,true),
    ('public.apply_decision(uuid,uuid,uuid,text,text,text,boolean,boolean,boolean)',false,true,true),
    ('public.record_events()',false,true,true),
    ('public.record_directory(uuid,jsonb)',false,true,true),
    ('public.record_detail(uuid,uuid)',false,true,true),
    ('public.change_record(uuid,uuid,uuid,text,text,jsonb)',false,true,true),
    ('public.sync_directory()',false,true,true),
    ('public.sync_workspace(uuid,integer)',false,true,true),
    ('public.apply_registration_sync(text,text)',false,true,true),
    ('udvab_private.sync_ready(udvab_private.registration_forms,public.events,udvab_private.registration_settings)',false,false,false),
    ('udvab_private.import_observation(udvab_private.registration_sync_runs,uuid,jsonb,boolean)',false,false,false),
    ('udvab_private.sync_revision(uuid)',false,false,false),
    ('udvab_private.invalidate_sync_access()',false,false,true),
    ('udvab_private.invalidate_sync()',false,false,true),
    ('public.form_directory()',false,true,true),
    ('public.form_workspace(uuid)',false,true,true),
    ('public.apply_form_change(text,text)',false,true,true),
    ('public.registration_policy_events()',false,true,true),
    ('public.registration_policy(uuid)',false,true,true),
    ('public.save_registration_policy(uuid,timestamptz,uuid,jsonb)',false,true,true),
    ('public.update_origins()',false,true,true),
    ('udvab_private.prepare_schedule_notice()',false,false,true),
    ('udvab_private.schedule_range(timestamptz,timestamptz)',false,false,false),
    ('public.editor_form(uuid)',false,true,true),
    ('public.team_directory()',false,true,true),
    ('public.my_admin_invitation()',false,true,true),
    ('public.reinvite_admin(uuid)',false,true,true),
    ('public.claim_invitation_email(uuid)',false,true,true),
    ('udvab_private.cancel_stale_offers()',false,false,true),
    ('udvab_private.is_publication_visible(text,timestamptz,timestamptz)',true,true,false),
    ('udvab_private.form_url(text)',false,true,false),
    ('udvab_private.stamp()',false,false,false),
    ('udvab_private.stamp_activity()',false,false,false),
    ('udvab_private.member_role()',false,true,true),
    ('udvab_private.media_access(text)',false,true,true),
    ('udvab_private.google_email(uuid)',false,false,true),
    ('udvab_private.google_session(boolean)',false,false,true),
    ('udvab_private.authorize_management(text,boolean)',false,false,true),
    ('udvab_private.require_owner()',false,false,true),
    ('udvab_private.record_change()',false,false,true)
  union all select 'public.'||sig,false,true,true from management
  union all select 'udvab_private.'||sig,false,false,false from management
),
required_policies(tbl,pol,who,mode,operation) as (values
  ('events','public_events','anon,authenticated','PERMISSIVE','SELECT'),
  ('announcements','public_announcements','anon,authenticated','PERMISSIVE','SELECT'),
  ('site_settings','public_settings','anon,authenticated','PERMISSIVE','SELECT'),
  ('schedule_activities','public_activities','anon,authenticated','PERMISSIVE','SELECT'),
  ('schedule_activities','staff_activities','authenticated','PERMISSIVE','ALL'),
  ('events','staff_events','authenticated','PERMISSIVE','ALL'),
  ('announcements','staff_notices','authenticated','PERMISSIVE','ALL'),
  ('site_settings','owner_settings','authenticated','PERMISSIVE','ALL'),
  ('admin_members','member_directory','authenticated','PERMISSIVE','SELECT'),
  ('admin_invitations','owner_invites','authenticated','PERMISSIVE','SELECT'),
  ('ownership_transfers','transfer_parties','authenticated','PERMISSIVE','SELECT'),
  ('audit_logs','owner_audit','authenticated','PERMISSIVE','SELECT'),
  ('objects','udvab_no_anonymous_media','anon','RESTRICTIVE','ALL'),
  ('objects','udvab_media_guard','authenticated','RESTRICTIVE','ALL'),
  ('objects','udvab_manage_media','authenticated','PERMISSIVE','ALL')
),
-- Table and column grants apply before RLS. Compare the effective column
-- set for each operation, including forbidden staff IDs and raw form URLs.
rights as (
  select r.name, r.rel, role_name, op, a.attname,
    case when op='SELECT' then
      case when r.name in ('schedule_activities','events','announcements','site_settings') then
        a.attname not in ('created_by','updated_by','registration_url','related_activity_id')
        and not (r.name='site_settings' and a.attname='created_at')
      else role_name='authenticated' end
    else role_name='authenticated' and r.name in ('schedule_activities','events','announcements','site_settings')
      and a.attname not in ('id','event_date','created_by','updated_by','created_at','updated_at') and (a.attname <> 'related_activity_id' or op='INSERT') end as wanted,
    has_column_privilege(role_name::name,r.rel,a.attnum,op) as permitted
  from relations r join pg_attribute a on a.attrelid=r.rel and a.attnum>0 and not a.attisdropped
  cross join (values ('anon'),('authenticated')) roles(role_name)
  cross join (values ('SELECT'),('INSERT'),('UPDATE')) ops(op)
),
checks(label,expected,actual) as (
  select 'Private foundation '||x.tbl,'true',coalesce((c.relrowsecurity and
    not exists (select from pg_policy p where p.polrelid=c.oid) and
    not exists (select from (values ('anon'),('authenticated')) r(who)
      where has_table_privilege(r.who::name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege(r.who::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))),false)::text
  from (values ('registration_settings'),('registration_permissions'),('registration_assignments'),('registration_forms'),('registration_mapping_versions'),('registration_fields'),('registrations'),('registration_members'),('registration_history'),('registration_sync_runs'),('sync_observations'),('sync_failures'),('record_pairs'),('registration_outbox'),('notification_attempts'),('entry_passes'),('entry_visits'),('retention_key'),('retention_policy'),('retention_suppression'),('retention_log')) x(tbl) left join pg_class c on
    c.relnamespace='udvab_private'::regnamespace and c.relname=x.tbl and c.relkind='r'
  union all
  select 'Table public.'||name,'present, RLS on',
    case when rel is null then 'missing' when rls then 'present, RLS on' else 'RLS off' end from relations
  union all
  select 'Generated events.event_date','stored IST date',
    (select case when a.attgenerated='s' and a.atttypid='date'::regtype
      and pg_get_expr(d.adbin,d.adrelid) like '%Asia/Kolkata%' then 'stored IST date' else 'review expression' end
     from pg_attribute a join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
     where a.attrelid=to_regclass('public.events') and a.attname='event_date' and not a.attisdropped)
  union all
  select 'Auth helper '||sig,'present',case when to_regprocedure(sig) is not null then 'present' end
    from (values ('auth.uid()'),('auth.jwt()')) helpers(sig)
  union all
  select 'Schema public USAGE/CREATE for '||who,'true/false',
    concat_ws('/',has_schema_privilege(who::name,'public','USAGE')::text,
      has_schema_privilege(who::name,'public','CREATE')::text)
    from (values ('anon'),('authenticated')) roles(who)
  union all
  select 'Auth '||a.tbl||'.'||a.col,a.kind,
    case when c.udt_name='varchar' then 'text' else c.udt_name::text end
  from auth_columns a left join information_schema.columns c
    on c.table_schema='auth' and c.table_name=a.tbl and c.column_name=a.col
  union all
  select 'Trigger '||x.tbl||'.'||x.trig,'true',
    (t.tgenabled in ('O','A') and t.tgtype=x.mask
      and t.tgfoid=to_regprocedure('udvab_private.'||x.fn||'()')
      and (x.trig <> 'preserve_owner' or (t.tgdeferrable and t.tginitdeferred)))::text
  from required_triggers x join relations r on r.name=x.tbl
  left join pg_trigger t on t.tgrelid=r.rel and t.tgname=x.trig and not t.tgisinternal
  union all
  select 'Policy '||x.tbl||'.'||x.pol,concat_ws('/',x.who,x.mode,x.operation),
    concat_ws('/',(select string_agg(role_name::text,',' order by role_name) from unnest(p.roles) role_name),p.permissive,p.cmd)
  from required_policies x left join pg_policies p on p.tablename=x.tbl and p.policyname=x.pol
    and p.schemaname=case when x.tbl='objects' then 'storage' else 'public' end
  union all
  select 'Storage objects RLS','true',(select relrowsecurity::text from pg_class where oid=to_regclass('storage.objects'))
  union all
  select 'Unexpected application policies','none',coalesce(string_agg(p.policyname::text,', '),'none')
  from pg_policies p join app a on p.tablename=a.name where p.schemaname='public'
    and not exists (select from required_policies x where x.tbl=a.name and x.pol=p.policyname)
  union all
  select 'Bucket '||x.id,'private/5242880/image/jpeg,image/png,image/webp',
    case when b.id is not null then concat_ws('/',case when b.public=false then 'private' else 'public' end,
      b.file_size_limit,(select string_agg(m,',' order by m) from unnest(b.allowed_mime_types) m)) end
  from (values ('event-posters'),('announcement-images'),('branding')) x(id)
  left join storage.buckets b on b.id=x.id
  union all
  select 'Column grant differences '||role_name||'.'||name||' '||op,'none',
    coalesce(string_agg(attname::text||case when permitted then ' extra' else ' missing' end,', ')
      filter (where permitted is distinct from wanted),'none')
  from rights group by role_name,name,op
  union all
  select 'Table privileges '||who||'.'||r.name||' DELETE/TRUNCATE/TRIGGER/REFERENCES',
    case when who='authenticated' and r.name in ('events','announcements','site_settings')
      then 'true/false/false/false' else 'false/false/false/false' end,
    concat_ws('/',has_table_privilege(who::name,rel,'DELETE')::text,
      has_table_privilege(who::name,rel,'TRUNCATE')::text,has_table_privilege(who::name,rel,'TRIGGER')::text,
      has_any_column_privilege(who::name,rel,'REFERENCES')::text)
  from relations r cross join (values ('anon'),('authenticated')) roles(who)
  union all
  select 'Function '||x.sig||' anon/authenticated/definer/fixed-path/no-PUBLIC',
    concat_ws('/',visitor::text,signed_in::text,definer::text,'true','true'),
    case when p.oid is not null then concat_ws('/',
      has_function_privilege('anon',p.oid,'EXECUTE')::text,
      has_function_privilege('authenticated',p.oid,'EXECUTE')::text,p.prosecdef::text,
      (exists (select from unnest(p.proconfig) cfg where cfg in ('search_path=""','search_path=')))::text,
      (not exists (select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g
        where g.grantee=0 and g.privilege_type='EXECUTE'))::text) end
  from routines x left join pg_proc p on p.oid=to_regprocedure(x.sig)
  union all
  select 'Unlisted client-executable definer functions (review any extensions)','none',
    coalesce(string_agg(p.oid::regprocedure::text,', '),'none')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','udvab_private') and p.prosecdef
    and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))
    and not exists (select from routines r where to_regprocedure(r.sig)=p.oid)
  union all
  select 'Owner index valid and unique','true', (i.indisunique and i.indisvalid and i.indpred is not null
    and i.indrelid=to_regclass('public.admin_members'))::text
  from (values (1)) dummy(n) left join pg_index i on i.indexrelid=to_regclass('public.one_owner')

)
select label,expected,coalesce(actual,'MISSING') as actual,
  case when actual=expected then 'PASS' else 'FAIL' end as result,
  count(*) filter (where actual is distinct from expected) over () as total_failures
from checks order by (actual is distinct from expected) desc,label;

-- Run after the structure checks pass. Before first bootstrap only, 0/0/0 is valid.
with ownership as (
  select count(*) as members, count(*) filter (where role='owner') as owners,
    count(*) filter (where role='owner' and active) as active_owners,
    (select count(*) from public.audit_logs where action='admin_members.bootstrap') as bootstraps
  from public.admin_members
), counts(label,expected,actual) as (
  select 'Owners/active owners/bootstrap records',
    case when members=0 and bootstraps=0 then '0/0/0 (pre-bootstrap)' else '1/1/1' end,
    concat_ws('/',owners,active_owners,bootstraps)||case when members=0 then ' (pre-bootstrap)' else '' end
  from ownership
)
select label,expected,actual,case when expected=actual then 'PASS' else 'FAIL' end as result from counts;

-- Supporting inventories for manual review of definitions and extra policies.

with expected(name) as (values ('events'),('schedule_activities'),('announcements'),('admin_members'),
  ('admin_invitations'),('site_settings'),('audit_logs'),('ownership_transfers'))
select e.name, c.oid is not null as present, c.relrowsecurity as rls_enabled,
  case when e.name <> 'audit_logs' then exists (
    select from pg_trigger t where t.tgrelid=c.oid and t.tgname='stamp' and t.tgenabled='O'
  ) end as stamp_enabled,
  case when e.name <> 'audit_logs' then exists (
    select from pg_trigger t where t.tgrelid=c.oid and t.tgname='audit_change' and t.tgenabled='O'
  ) end as audit_enabled
from expected e left join pg_class c on c.relnamespace='public'::regnamespace
  and c.relname=e.name and c.relkind='r' order by e.name;

select conrelid::regclass as relation, conname, convalidated, pg_get_constraintdef(oid) as definition
from pg_constraint where connamespace='public'::regnamespace and conrelid<>0
order by 1,2;
select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by 1,2;
select tgrelid::regclass as relation,tgname,tgenabled,pg_get_triggerdef(oid)
from pg_trigger where not tgisinternal and tgrelid in
  (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2;

select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname='public' or (schemaname='storage' and tablename in ('objects','buckets'))
order by 1,2,3;
select relrowsecurity as storage_rls from pg_class where oid='storage.objects'::regclass;
with expected(id) as (values ('event-posters'),('announcement-images'),('branding'))
select e.id, b.id is not null as present, b.public as public_bucket, b.file_size_limit,
  b.allowed_mime_types, (not b.public and b.file_size_limit=5242880
    and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[]
    and b.allowed_mime_types <@ array['image/jpeg','image/png','image/webp']::text[]) as configured
from expected e left join storage.buckets b using(id);

select grantee,table_schema,table_name,privilege_type from information_schema.table_privileges
where table_schema in ('public','storage') and grantee in ('anon','authenticated','PUBLIC')
order by 1,2,3,4;
select grantee,table_name,privilege_type,string_agg(column_name,', ' order by column_name) as columns
from information_schema.column_privileges where table_schema='public'
  and grantee in ('anon','authenticated','PUBLIC') group by 1,2,3 order by 1,2,3;

select p.oid::regprocedure as routine, pg_get_userbyid(p.proowner) as owner_role,
  p.prosecdef as security_definer, p.proconfig, p.proacl,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='udvab_private' or (n.nspname='public' and p.proname in
 ('registration_retention','attendance_access','entry_workspace','entry_action','registration_tools','registration_export','notification_workspace','process_registration_notice','decision_workspace','apply_decision','record_events','record_directory','record_detail','change_record','sync_directory','sync_workspace','apply_registration_sync','form_link_locked','form_directory','form_workspace','apply_form_change','registration_policy_events','registration_policy','save_registration_policy','registration_access',
  'save_registration_access','registration_form','editor_form','invite_admin','accept_invitation','revoke_invitation',
  'set_admin_active','initiate_transfer','accept_transfer','cancel_transfer',
  'team_directory','my_admin_invitation','reinvite_admin','claim_invitation_email'))
order by 1;

-- Zero before setup, exactly one after setup. All three checks must agree.
select count(*) filter (where role='owner') as owners,
  count(*) filter (where role='owner' and active) as active_owners,
  (select count(*) from public.audit_logs where action='admin_members.bootstrap') as bootstraps
from public.admin_members;
select count(*) as pending_transfers from public.ownership_transfers
where accepted_at is null and cancelled_at is null and expires_at > now();
commit;
