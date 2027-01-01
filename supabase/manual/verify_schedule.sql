-- Run after 008, alongside verification.sql. Checks below never output form links.
begin transaction read only;
with checks(label,ok) as (
  values
  ('Registration RPC contract',exists (
    select from pg_proc p where p.oid=to_regprocedure('public.registration_form(uuid)')
      and p.proargnames[1]='event_id' and p.prorettype='text'::regtype
      and p.provolatile='s' and p.prosecdef and p.prolang=(select oid from pg_language where lanname='sql')
      and 'search_path=""'=any(p.proconfig)
      and has_function_privilege('anon',p.oid,'EXECUTE')
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not exists (select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        where a.grantee=0 and a.privilege_type='EXECUTE'))),
  ('Registration override guards',exists (
    select from pg_proc p where p.oid=to_regprocedure('public.registration_form(uuid)')
      and p.prosrc like '%e.schedule_override is distinct from ''cancelled''%'
      and p.prosrc like '%e.schedule_override is distinct from ''postponed''%')),
  ('Activity RLS', (select relrowsecurity from pg_class where oid=to_regclass('public.schedule_activities'))),
  ('Visibility policy',exists(select from pg_policies where schemaname='public' and tablename='schedule_activities'
    and policyname='public_activities' and qual like '%is_publication_visible%')),
  ('Membership checks',exists(select from pg_policies where schemaname='public' and tablename='schedule_activities'
    and policyname='staff_activities' and qual like '%member_role%' and with_check like '%member_role%')),
  ('No anonymous writes',not has_any_column_privilege('anon','public.schedule_activities','INSERT,UPDATE')),
  ('Staff update timing',has_column_privilege('authenticated','public.schedule_activities','starts_at','UPDATE')),
  ('Staff cannot set attribution',not has_column_privilege('authenticated','public.schedule_activities','updated_by','INSERT,UPDATE')),
  ('No delete',not has_table_privilege('authenticated','public.schedule_activities','DELETE')
    and not has_table_privilege('anon','public.schedule_activities','DELETE')),
  ('Stamp and audit',2=(select count(*) from pg_trigger where tgrelid=to_regclass('public.schedule_activities')
    and tgenabled='O' and tgname in ('stamp','audit_change'))),
  ('Schedule indexes',to_regclass('public.activities_schedule') is not null and to_regclass('public.activities_publication') is not null)
)
select label, true as expected,ok as actual,case when ok then 'PASS' else 'FAIL' end as result from checks;
select conname,pg_get_constraintdef(oid) from pg_constraint where conrelid=to_regclass('public.schedule_activities');
-- Observations on existing rows only. Confirm otherwise eligible cases manually.
with overrides(state) as (values ('cancelled'),('postponed'))
select o.state, count(e.id) as rows_checked,
  case when count(e.id)=0 then 'SKIP'
       when bool_and(public.registration_form(e.id) is null) then 'PASS'
       else 'FAIL' end as null_result
from overrides o left join public.events e on e.schedule_override=o.state
group by o.state;
rollback;
