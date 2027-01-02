-- 012. Catalogue-only, no credentials, application data or RPC execution.
begin transaction read only;
with rels(t,rel) as (
 select t,to_regclass('udvab_private.'||t) from (values ('registrations'),('registration_members'),
 ('registration_sync_runs'),('sync_observations'),('sync_failures'),('registration_history'),('registration_mapping_versions'),
 ('registration_forms'),('registration_fields'),('registration_settings'),('registration_permissions'),
 ('registration_assignments')) x(t)
), cols(t,typ,names) as (values
 ('registrations','text','provider_created provider_updated response_hash import_state response_id'),
 ('registrations','timestamp with time zone','submitted_at response_updated_at anonymized_at'),
 ('registrations','integer','mapping_version'),
 ('registrations','text[]','contact_keys review_reasons'),
 ('registrations','jsonb','imported proposed'),
 ('registration_members','jsonb','unverified_details'),
 ('registration_members','integer','provider_slot'),
 ('registration_sync_runs','integer','mapping_version pages retries examined added edited skipped flagged failures'),
 ('registration_sync_runs','text','config_revision cursor_token outcome error_code'),
 ('registration_sync_runs','uuid','traversal nonce lease_actor connection_id requested_by'),
 ('registration_sync_runs','timestamp with time zone','lease_until attempted_at since_time started_at finished_at'),
 ('sync_failures','uuid','connection_id traversal'),('sync_failures','text','failure_key reason'),
 ('sync_failures','timestamp with time zone','last_seen resolved_at'),
 ('sync_observations','uuid','run_id'),('sync_observations','text','observation')
), constraints as (
 select t,c.contype,c.confrelid,c.confdeltype,c.convalidated,lower(pg_get_constraintdef(c.oid)) as def,
   array_to_string(array(select a.attname from unnest(c.conkey) with ordinality n(k,i)
     join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k order by i),',') as src,
   array_to_string(array(select a.attname from unnest(c.confkey) with ordinality n(k,i)
     join pg_attribute a on a.attrelid=c.confrelid and a.attnum=k order by i),',') as dest
 from rels join pg_constraint c on c.conrelid=rel
), routines(sig,allowed,definer,marker) as (values
 ('public.sync_workspace(uuid,integer)',true,true,'if preview then'),
 ('public.sync_directory()',true,true,'registration_allowed'),
 ('public.apply_registration_sync(text,text)',true,true,'extensions.hmac'),
 ('udvab_private.sync_ready(udvab_private.registration_forms,public.events,udvab_private.registration_settings)',false,false,'verified_collection'),
 ('udvab_private.import_observation(udvab_private.registration_sync_runs,uuid,jsonb,boolean)',false,false,'prior.anonymized_at'),
 ('udvab_private.sync_revision(uuid)',false,false,'f.fingerprint'),
 ('udvab_private.invalidate_sync_access()',false,true,'ACCESS_CHANGED'),
 ('udvab_private.invalidate_sync()',false,true,'CONFIG_CHANGED'),
 ('public.apply_form_change(text,text)',true,true,'extensions.hmac'),
 ('udvab_private.registration_allowed(text,uuid)',false,false,'registration_assignments'),
 ('udvab_private.protect_form_url()',false,true,'registration_url'),
 ('udvab_private.protect_form_history()',false,false,'raise exception')
), results(label,ok) as (
 select t||' / private and RLS',exists(select from pg_class where oid=rel and relkind='r' and relrowsecurity)
  and not exists(select from pg_policy where polrelid=rel)
  and not exists(select from (values ('anon'::name),('authenticated'::name)) roles(who)
    where has_table_privilege(who,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       or has_any_column_privilege(who,rel,'SELECT,INSERT,UPDATE,REFERENCES')) from rels
 union all
 select t||'.'||col||' / '||typ,exists(select from pg_attribute where attrelid=rel and attname=col
   and not attisdropped and format_type(atttypid,null)=typ)
 from rels join cols using(t) cross join lateral unnest(string_to_array(names,' ')) n(col)
 union all
 select x.t||' / FK '||x.src||' delete='||x.del,exists(select from constraints k where k.t=x.t and k.contype='f'
    and k.src=x.src and k.confrelid=to_regclass(x.ref) and k.dest=x.dest and k.confdeltype::text=x.del and k.convalidated)
 from (values
   ('registration_sync_runs','connection_id,mapping_version','udvab_private.registration_mapping_versions','connection_id,version_no','r'),
   ('registrations','connection_id,mapping_version','udvab_private.registration_mapping_versions','connection_id,version_no','r'),
   ('registration_sync_runs','lease_actor','public.admin_members','user_id','a'),
   ('sync_failures','connection_id','udvab_private.registration_forms','id','r'),
   ('sync_observations','run_id','udvab_private.registration_sync_runs','id','r'),
   ('registrations','connection_id,event_id','udvab_private.registration_forms','id,event_id','r')
 ) x(t,src,ref,dest,del)
 union all
 select x.t||' / key '||x.src,exists(select from constraints k where k.t=x.t and k.contype::text=x.kind
    and k.src=x.src and k.convalidated)
 from (values ('sync_failures','p','connection_id,failure_key'),('sync_observations','p','run_id,observation'),('registrations','u','connection_id,response_id'),
   ('registration_mapping_versions','p','connection_id,version_no'),('registration_forms','u','form_id')) x(t,kind,src)
 union all
 select x.t||' / check '||x.pattern,exists(select from constraints k where k.t=x.t and k.contype='c'
   and k.convalidated and k.def like '%'||x.pattern||'%')
 from (values ('registrations','import_state%review%provider_updated%response_hash%anonymized_at'),
   ('registrations','duplicate_state%withdrawal_state%approval_state'),
   ('registration_members','provider_slot%unverified_details%anonymized_at'),
   ('registration_members','member_role%identity_source%google_respondent'),
   ('registration_sync_runs','examined%added%edited%skipped%lease_until%success%cursor_token%failures'),
   ('registration_sync_runs','running%finished_at'),('sync_observations','observation%0-9a-f'),('sync_failures','failure_key%0-9a-f'),('sync_failures','reason%timestamp%no_id%storage')) x(t,pattern)
 union all
 select 'Index / '||x.idx,exists(select from pg_index i where i.indexrelid=to_regclass('udvab_private.'||x.idx)
   and i.indrelid=to_regclass('udvab_private.'||x.t) and i.indisunique=x.unique_key and i.indisvalid and i.indisready
   and pg_get_indexdef(i.indexrelid) like '%'||x.keys||'%'
   and coalesce(pg_get_expr(i.indpred,i.indrelid),'') like x.predicate)
 from (values ('sync_one_running','registration_sync_runs',true,'(connection_id)','%outcome = ''running''%'),
   ('sync_member_slot','registration_members',true,'(registration_id, provider_slot)','%provider_slot IS NOT NULL%'),
   ('sync_unresolved','sync_failures',false,'(connection_id)','%resolved_at IS NULL%'),
   ('sync_contacts','registrations',false,'gin (contact_keys)',''),
   ('sync_preview','registrations',false,'(event_id, submitted_at DESC, id DESC)',''),
   ('registration_active_form','registration_forms',true,'(event_id)','active')) x(idx,t,unique_key,keys,predicate)
 union all
 select sig||' / execution boundary',p.oid is not null and p.prosecdef=definer
   and p.proconfig && array['search_path=""','search_path='] and strpos(p.prosrc,marker)>0
   and has_function_privilege('authenticated',p.oid,'EXECUTE')=allowed
   and not has_function_privilege('anon',p.oid,'EXECUTE')
   and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0)
 from routines left join pg_proc p on p.oid=to_regprocedure(sig)
 union all
 select 'Signed page / '||piece,exists(select from pg_proc where oid=to_regprocedure('public.apply_registration_sync(text,text)')
    and strpos(prosrc,piece)>0)
 from (values ('udvab-sync-v1:'),('authorize_management'),('registration_allowed(''sync'''),('sync_revision(target)'),
   ('for update'),('j.nonce is distinct'),('j.lease_actor is distinct'),('j.lease_until<=stamp'),
   ('j.pages is distinct'),('j.mapping_version<>f.version_no'),('backfill'' and not own'),
   ('outcome=''success'''),('baseline-interval ''10 minutes'''),('on conflict(connection_id,failure_key)'),('traversal<>j.traversal'),('j.cursor_token:=msg->>''next'''),
   ('j.cursor_token is null and j.failures>0'),('elsif j.cursor_token is null and j.failures=0'),('audit_logs'),('expires')) g(piece)
 union all
 select 'Registration merge guard / '||piece,exists(select from pg_proc where
   oid=to_regprocedure('udvab_private.import_observation(udvab_private.registration_sync_runs,uuid,jsonb,boolean)')
   and strpos(prosrc,piece)>0)
 from (values ('on conflict do nothing'),('prior.anonymized_at'),('prior.provider_updated collate "C"'),
   ('mapping_changed'),('timestamp_conflict'),('possible_duplicate'),('allow_multiple'),('registration_history')) g(piece)
 union all
 select 'Configuration revision excludes editor noise',exists(select from pg_proc where
    oid=to_regprocedure('udvab_private.sync_revision(uuid)') and prosrc like '%e.registration_url%registration_deadline%participation_type%maximum_team_size%s.revision%f.version_no%f.fingerprint%'
    and prosrc !~ '(updated_at|description|poster|draft|f[.]revision)')
    and exists(select from pg_proc where oid=to_regprocedure('udvab_private.invalidate_sync()')
      and prosrc like '%j.config_revision is distinct from current_revision%')
 union all
 select 'Deferred access guard / '||tbl,exists(select from pg_trigger where tgrelid=to_regclass(tbl)
    and tgfoid=to_regprocedure('udvab_private.invalidate_sync_access()') and tgenabled='O'
    and tgdeferrable and tginitdeferred and tgtype=25)
 from (values ('public.admin_members'),('udvab_private.registration_permissions'),('udvab_private.registration_assignments')) a(tbl)
 union all
 select 'Invalidation / '||tbl,exists(select from pg_trigger where tgrelid=to_regclass(tbl) and tgenabled='O'
    and tgfoid=to_regprocedure('udvab_private.invalidate_sync()') and tgtype=mask)
 from (values ('public.events',17),('udvab_private.registration_forms',21),('udvab_private.registration_settings',21)) triggers(tbl,mask)
 union all
 select 'Workspace grants and pagination',exists(select from pg_proc where oid=to_regprocedure('public.sync_workspace(uuid,integer)')
   and prosrc like '%registration_allowed(''sync''%registration_allowed(''view_records''%if preview then%limit 10%')
 union all
 select 'Private Vault / '||who,not has_column_privilege(who,to_regclass('vault.decrypted_secrets'),'decrypted_secret','SELECT')
   from (values ('anon'::name),('authenticated'::name)) roles(who)
)
select label,case when ok then 'PASS' else 'FAIL' end as result,
 count(*) filter(where ok is not true) over() as failures from results order by (ok is not true) desc,label;
rollback;
