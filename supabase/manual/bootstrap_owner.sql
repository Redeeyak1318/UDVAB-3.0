-- Privileged SQL Editor only, AFTER migrations 001–005.
-- Privately verify Raktim Sonowal's Auth UUID and verified Google email independently.
-- Replace both placeholders in the editor only. Never commit the filled script.
begin;
do $$
declare
  owner_id uuid := 'REPLACE_WITH_VERIFIED_AUTH_UUID'::uuid;
  expected_email text := lower(btrim('REPLACE_WITH_VERIFIED_GOOGLE_EMAIL'));
begin
  lock table public.admin_members in share row exclusive mode;
  if exists (select 1 from public.admin_members)
    or exists (select 1 from public.audit_logs where action='admin_members.bootstrap') then
    raise exception 'Already initialized. Use voluntary transfer only.';
  end if;
  if expected_email not like '%@%' or
     udvab_private.google_email(owner_id) is distinct from expected_email then
    raise exception 'Verified Google identity does not match';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger
    where tgrelid='public.admin_members'::regclass and tgname='audit_change' and tgenabled='O') then
    raise exception 'Apply the complete migration set first';
  end if;
  insert into public.admin_members(user_id,role,active) values(owner_id,'owner',true);
end $$;
commit;
