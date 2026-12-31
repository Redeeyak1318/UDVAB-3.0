-- After 007. Read only. Does not call any application RPC or return addresses.
begin transaction read only;
with expected(signature, signed_in, definer) as (values
  ('public.team_directory()',true,true),
  ('public.my_admin_invitation()',true,true),
  ('public.claim_invitation_email(uuid)',true,true),
  ('public.reinvite_admin(uuid)',true,true),
  ('public.accept_invitation(uuid)',true,true),
  ('udvab_private.accept_invitation(uuid)',false,false),
  ('udvab_private.cancel_stale_offers()',false,true)
),
checks(label,ok) as (
  select signature, p.oid is not null and p.prosecdef=definer
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and has_function_privilege('authenticated',p.oid,'EXECUTE')=signed_in
    and exists (select from unnest(p.proconfig) cfg where cfg in ('search_path=""','search_path='))
  from expected left join pg_proc p on p.oid=to_regprocedure(signature)
  union all select 'Active owner preserved',count(*)=1 and bool_and(active)
    from public.admin_members where role='owner'
  union all select 'Bootstrap history preserved',count(*)=1
    from public.audit_logs where action='admin_members.bootstrap'
  union all select 'Reinvite membership FK',exists (
    select from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
    where c.conrelid='public.admin_invitations'::regclass and c.contype='f'
    and c.confrelid='public.admin_members'::regclass and a.attname='reinvite_user_id')
  union all select 'Single pending reinvitation',exists (
    select from pg_index where indexrelid=to_regclass('public.one_pending_reinvite')
    and indisunique and indisvalid and indpred is not null)
  union all select 'Stale offer cleanup',exists (
    select from pg_trigger where tgrelid='public.admin_members'::regclass
    and tgname='revoke_pending_offers' and tgenabled in ('O','A'))
  union all select 'Private email reservations',exists (
    select from pg_class c where c.oid=to_regclass('udvab_private.invitation_mail_attempts')
    and c.relrowsecurity and not exists (
      select from (values ('anon'),('authenticated')) roles(who)
      where has_table_privilege(who::name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
         or has_any_column_privilege(who::name,c.oid,'SELECT,INSERT,UPDATE')))
)
select label,case when ok then 'PASS' else 'FAIL' end as result from checks order by label;
commit;
