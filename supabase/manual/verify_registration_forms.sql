-- Run as migration owner after 011. Catalogues only, no secret values or application data.
-- After 012 also run verify_registration_sync.sql for the two new version references and signed sync boundary.
begin transaction read only;
with tables(t) as (values ('registration_forms'),('registration_fields'),('registration_mapping_versions'),
  ('registration_permissions'),('registration_assignments'),('registration_settings'),('registration_history'),
  ('registrations'),('registration_members'),('registration_sync_runs')),
rels as (select t,to_regclass('udvab_private.'||t) as rel from tables),
columns_expected(t,typ,names) as (values
 ('registration_forms','uuid','id event_id created_by approved_by changed_by archived_by revision'),
 ('registration_forms','text','form_id fingerprint failure'),
 ('registration_forms','boolean','active verified_collection review'),
 ('registration_forms','timestamp with time zone','approved_at archived_at checked_at attempted_at created_at updated_at'),
 ('registration_forms','integer','version_no'),
 ('registration_forms','jsonb','snapshot draft validation confirmed_context'),
 ('registration_fields','uuid','id connection_id updated_by'),
 ('registration_fields','text','question_id field_key'),
 ('registration_fields','boolean','required'),
 ('registration_fields','timestamp with time zone','updated_at'),
 ('registration_mapping_versions','uuid','connection_id confirmed_by'),
 ('registration_mapping_versions','integer','version_no'),
 ('registration_mapping_versions','jsonb','mapping snapshot context'),
 ('registration_mapping_versions','text','fingerprint'),
 ('registration_mapping_versions','timestamp with time zone','confirmed_at')),
keys as (
 select r.t,c.contype,c.convalidated,c.confrelid,c.confdeltype,
   array_to_string(array(select a.attname from unnest(c.conkey) with ordinality k(n,i)
     join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.n order by k.i),',') as src,
   array_to_string(array(select a.attname from unnest(c.confkey) with ordinality k(n,i)
     join pg_attribute a on a.attrelid=c.confrelid and a.attnum=k.n order by k.i),',') as dest,
   lower(pg_get_constraintdef(c.oid)) as definition
 from rels r join pg_constraint c on c.conrelid=r.rel
),
fk(t,src,ref,dest,del) as (values
 ('registration_forms','event_id','public.events','id','r'),
 ('registration_forms','created_by','public.admin_members','user_id','a'),
 ('registration_forms','changed_by','public.admin_members','user_id','a'),
 ('registration_forms','approved_by','public.admin_members','user_id','a'),
 ('registration_forms','archived_by','public.admin_members','user_id','a'),
 ('registration_fields','connection_id','udvab_private.registration_forms','id','r'),
 ('registration_fields','updated_by','public.admin_members','user_id','a'),
 ('registration_mapping_versions','connection_id','udvab_private.registration_forms','id','r'),
 ('registration_mapping_versions','confirmed_by','public.admin_members','user_id','a'),
 ('registrations','connection_id,event_id','udvab_private.registration_forms','id,event_id','r')),
routines(sig,allowed,definer,fragment) as (values
 ('public.form_link_locked(uuid)',true,true,'member_role'),
 ('public.form_directory()',true,true,'registration_allowed(''manage_forms'''),
 ('public.form_workspace(uuid)',true,true,'registration_allowed(''manage_forms'''),
 ('public.apply_form_change(text,text)',true,true,'extensions.hmac'),
 ('udvab_private.protect_form_history()',false,false,'raise exception'),
 ('udvab_private.protect_form_url()',false,true,'registration_url is distinct'),
 ('udvab_private.form_revision(uuid)',false,false,'f.revision'),
 ('udvab_private.form_context(public.events,udvab_private.registration_settings)',false,false,'policy_matches'),
 ('udvab_private.registration_allowed(text,uuid)',false,false,'registration_assignments'),
 ('udvab_private.authorize_management(text,boolean)',false,true,'google_session')),
results(label,ok) as (
 select t||' / private with RLS',exists(select from pg_class c where c.oid=rel and c.relkind='r' and c.relrowsecurity)
   and not exists(select from pg_policy where polrelid=rel)
   and not exists(select from (values ('authenticated'::name),('anon'::name)) roles(who)
     where has_table_privilege(who,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       or has_any_column_privilege(who,rel,'SELECT,INSERT,UPDATE,REFERENCES')) from rels
 union all
 select x.t||'.'||col||' / '||typ,exists(select from pg_attribute a where a.attrelid=r.rel and not a.attisdropped
    and a.attname=col and format_type(a.atttypid,null)=typ)
 from columns_expected x join rels r using(t) cross join lateral unnest(string_to_array(names,' ')) n(col)
 union all
 select f.t||'.'||f.src||' → '||ref||'.'||f.dest||' delete='||del,exists(select from keys k where k.t=f.t
   and k.contype='f' and k.convalidated and k.src=f.src and k.confrelid=to_regclass(ref)
   and k.dest=f.dest and k.confdeltype::text=f.del) from fk f
 union all
 select 'No unexpected mapping foreign keys',not exists(select from keys k
   where k.t in ('registration_forms','registration_fields','registration_mapping_versions') and k.contype='f'
   and not exists(select from fk f where f.t=k.t and k.src=f.src and k.confrelid=to_regclass(f.ref)
     and k.dest=f.dest and k.confdeltype::text=f.del))
 union all
 select x.t||' / key '||x.cols,exists(select from keys k where k.t=x.t and k.src=x.cols and k.contype::text=x.kind and k.convalidated)
 from (values ('registration_forms','p','id'),('registration_forms','u','form_id'),('registration_forms','u','id,event_id'),
   ('registration_mapping_versions','p','connection_id,version_no'),('registration_fields','p','id'),
   ('registration_fields','u','connection_id,field_key'),('registration_fields','u','connection_id,question_id'),
   ('registrations','u','connection_id,response_id')) x(t,kind,cols)
 union all
 select x.t||' / check '||pattern,exists(select from keys k where k.t=x.t and k.contype='c'
    and k.convalidated and k.definition like '%'||pattern||'%')
 from (values ('registration_forms','verified_collection'),('registration_forms','length(btrim(form_id)'),
  ('registration_forms','version_no >= 0'),('registration_forms','archived_at%approved_by%checked_at'),
  ('registration_forms','fingerprint%0-9a-f'),('registration_forms','failure%quota%malformed'),
  ('registration_forms','jsonb_typeof(snapshot)%jsonb_typeof(draft)%jsonb_typeof(validation)'),
  ('registration_fields','verified_email%account_id%respondent_email'),('registration_fields','btrim(question_id)'),
  ('registration_mapping_versions','version_no > 0'),('registration_mapping_versions','jsonb_typeof(snapshot)'),
  ('registration_mapping_versions','fingerprint%0-9a-f'),('registration_mapping_versions','jsonb_typeof%mapping%fields%array'),
  ('registration_mapping_versions','jsonb_typeof(context)')) x(t,pattern)
 union all
 select 'Active source uniqueness',exists(select from pg_index i where i.indrelid=to_regclass('udvab_private.registration_forms')
   and i.indisunique and i.indisvalid and i.indnkeyatts=1 and pg_get_indexdef(i.indexrelid,1,true)='event_id'
   and pg_get_expr(i.indpred,i.indrelid)='active')
 union all
 select 'Form event index',exists(select from pg_index i where i.indrelid=to_regclass('udvab_private.registration_forms')
   and i.indisvalid and i.indpred is null and pg_get_indexdef(i.indexrelid,1,true)='event_id')
 union all
 select sig||' / ACL, definer, path and body',p.oid is not null and p.prosecdef=definer
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=allowed
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0)
    and p.proconfig && array['search_path=""','search_path='] and strpos(lower(p.prosrc),fragment)>0
 from routines left join pg_proc p on p.oid=to_regprocedure(sig)
 union all
 select 'Mutation receipt includes post-write revision',exists(
   select from pg_proc where oid=to_regprocedure('public.apply_form_change(text,text)')
     and prorettype='jsonb'::regtype and prosrc like
       '%update udvab_private.registration_forms set active=f.active%return jsonb_build_object(''id'',f.id,''revision'',udvab_private.form_revision(target))%')
 union all
 select 'Write guard / '||piece,exists(select from pg_proc where oid=to_regprocedure('public.apply_form_change(text,text)')
    and strpos(prosrc,piece)>0)
 from (values ('authorize_management'),('registration_allowed(''manage_forms'''),('form_revision(target)'),
   ('for update'),('member_role() is distinct from ''owner'''),('registration_mapping_versions'),
   ('audit_logs'),('VERIFIED'),('expires'),('convert_to(secret,''UTF8'')'),('convert_to(envelope,''UTF8'')')) a(piece)
 union all
 select rel||' / '||fn,exists(select from pg_trigger g where g.tgrelid=to_regclass(rel)
    and g.tgfoid=to_regprocedure('udvab_private.'||fn||'()') and g.tgenabled='O' and g.tgtype=mask)
 from (values ('udvab_private.registration_mapping_versions','protect_form_history',27),
    ('udvab_private.registration_forms','protect_form_history',27),('public.events','protect_form_url',19),
    ('public.events','stamp',23),('public.events','record_change',29),
    ('public.events','prepare_schedule_notice',17),('public.schedule_activities','prepare_schedule_notice',17),
    ('public.schedule_activities','record_change',29),('public.schedule_activities','stamp_activity',23)) x(rel,fn,mask)
 union all
 select 'Public registration / '||piece,exists(select from pg_proc where oid=to_regprocedure('public.registration_form(uuid)')
    and strpos(prosrc,piece)>0 and has_function_privilege('anon',oid,'EXECUTE'))
 from (values ('postponed'),('cancelled'),('registration_deadline'),('registration_opens_at'),('registration_required'),
    ('registration_status_override'),('is_publication_visible'),('ends_at'),('form_url')) a(piece)
 union all
 select 'Vault and registration URL private / '||who,not has_column_privilege(who,to_regclass('vault.decrypted_secrets'),'decrypted_secret','SELECT')
    and not has_column_privilege(who,'public.events','registration_url','SELECT')
    and has_function_privilege(who,to_regprocedure('public.editor_form(uuid)'),'EXECUTE')=(who='authenticated')
 from (values ('anon'::name),('authenticated'::name)) roles(who)
)
select label,case when ok then 'PASS' else 'FAIL' end as result,
  count(*) filter(where ok is not true) over() as failures from results order by (ok is not true) desc,label;
rollback;
