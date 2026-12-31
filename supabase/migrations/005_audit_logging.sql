begin;
-- Never persist complete row snapshots. Record changed column names and a small
-- allowlist of state transitions. UUIDs are identifiers, never bearer credentials.
create function udvab_private.record_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  before_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  after_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  row_data jsonb := before_row || after_row;
  actor uuid := auth.uid();
  target uuid;
  operation text := lower(tg_op);
  changed jsonb;
  states jsonb;
begin
  if tg_table_name='admin_members' then
    target := (row_data->>'user_id')::uuid;
    if tg_op='INSERT' and row_data->>'role'='owner' then
      actor := target;
      operation := 'bootstrap';
    elsif tg_op='UPDATE' then
      operation := case when before_row->>'role' <> after_row->>'role' then 'role_change'
        when after_row->>'active'='true' then 'restore' else 'revoke' end;
    end if;
  else
    target := (row_data->>'id')::uuid;
  end if;
  if tg_table_name='admin_invitations' then
    operation := case when tg_op='INSERT' then 'invite' when after_row->>'accepted_at' is not null
      then 'accept' else 'revoke' end;
  elsif tg_table_name='ownership_transfers' then
    operation := case when tg_op='INSERT' then 'initiate' when after_row->>'accepted_at' is not null
      then 'accept' else 'cancel' end;
  elsif tg_op='UPDATE' and before_row->>'publication_status' is distinct from after_row->>'publication_status' then
    operation := 'publication_change';
  end if;

  select coalesce(jsonb_agg(k order by k),'[]'::jsonb),
    coalesce(jsonb_object_agg(k,jsonb_build_array(before_row->k,after_row->k))
      filter (where k in ('role','active','publication_status','is_public','is_pinned','is_urgent',
        'registration_status_override','schedule_override','from_user','to_user','accepted_by',
        'published_at','expires_at','accepted_at','revoked_at','cancelled_at')), '{}'::jsonb)
  into changed,states from jsonb_object_keys(row_data) as keys(k)
  where k not in ('updated_at','updated_by') and before_row->k is distinct from after_row->k;

  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,tg_table_name || '.' || operation,tg_table_name,target,
      jsonb_build_object('fields',changed,'transitions',states));
  return null;
end $$;
revoke all on function udvab_private.record_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['events','announcements','admin_members','admin_invitations',
    'site_settings','ownership_transfers'] loop
    execute format('create trigger audit_change after insert or update or delete on public.%I
      for each row execute function udvab_private.record_change()',t);
  end loop;
end $$;
commit;
