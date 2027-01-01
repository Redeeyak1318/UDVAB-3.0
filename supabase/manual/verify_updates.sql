-- Run as migration owner after 009. No article contents, object paths or user IDs returned.
begin transaction read only;
with checks(label,ok) as (
  values
  -- Structural check only. Exercise the transitions in updates.md as an organizer.
  ('Schedule generator checks both publication windows before consolidation',exists (
    select from pg_proc p where p.oid=to_regprocedure('udvab_private.prepare_schedule_notice()')
      and regexp_replace(lower(p.prosrc),'[[:space:]]','','g') like
        '%ifnot(udvab_private.is_publication_visible(old.publication_status,old.published_at,old.expires_at)andudvab_private.is_publication_visible(new.publication_status,new.published_at,new.expires_at))thenupdateudvab_private.schedule_originssetstale=true%returnnew;endif;%select*intoorigin%')),
  ('Announcement RLS',exists(select from pg_class where oid=to_regclass('public.announcements') and relrowsecurity)),
  ('Linked event and activity visibility',exists (
    select from pg_policies where schemaname='public' and tablename='announcements'
      and policyname='public_announcements' and cmd='SELECT' and qual like '%related_event_id%'
      and qual like '%related_activity_id%' and qual like '%schedule_activities%'
      and cardinality(string_to_array(qual,'is_publication_visible'))=4)),
  ('Activity key protected',exists (
    select from pg_attribute where attrelid=to_regclass('public.announcements') and attname='related_activity_id'
      and not attisdropped and not has_column_privilege('anon',attrelid,attnum,'SELECT')
      and not has_column_privilege('authenticated',attrelid,attnum,'SELECT,UPDATE')
      and has_column_privilege('authenticated',attrelid,attnum,'INSERT'))),
  ('Origins private',exists (
    select from pg_class where oid=to_regclass('udvab_private.schedule_origins') and relrowsecurity
      and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')
      and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE'))),
  ('One current origin per source',exists (
    select from pg_index where indexrelid=to_regclass('udvab_private.one_current_origin')
      and indisvalid and indisunique and indpred is not null)),
  ('Member-only origin lookup',exists (
    select from pg_proc where oid=to_regprocedure('public.update_origins()') and prosecdef
      and proconfig && array['search_path=""','search_path='] and prosrc like '%member_role()%'
      and not has_function_privilege('anon',oid,'EXECUTE') and has_function_privilege('authenticated',oid,'EXECUTE'))),
  ('No client execution of generator or formatter',2=(
    select count(*) from pg_proc where oid in (to_regprocedure('udvab_private.prepare_schedule_notice()'),
      to_regprocedure('udvab_private.schedule_range(timestamptz,timestamptz)'))
      and proconfig && array['search_path=""','search_path=']
      and not has_function_privilege('anon',oid,'EXECUTE') and not has_function_privilege('authenticated',oid,'EXECUTE'))),
  ('Both update triggers enabled',2=(
    select count(*) from pg_trigger where tgname='schedule_notice' and tgenabled='O' and tgtype=17
      and tgfoid=to_regprocedure('udvab_private.prepare_schedule_notice()')
      and tgrelid in (to_regclass('public.events'),to_regclass('public.schedule_activities')))),
  ('Stamp and audit enabled',2=(
    select count(*) from pg_trigger where tgrelid=to_regclass('public.announcements')
      and tgname in ('stamp','audit_change') and tgenabled='O')),
  ('Private image bucket',exists (
    select from storage.buckets where id='announcement-images' and not public and file_size_limit=5242880
      and allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[]
      and cardinality(allowed_mime_types)=3))
)
select label,case when ok then 'PASS' else 'FAIL' end as result from checks
union all select 'Overall structural checks',case when bool_and(coalesce(ok,false)) then 'PASS' else 'FAIL' end from checks;
rollback;
