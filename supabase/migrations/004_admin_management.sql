begin;
-- Partial unique index supplies the upper bound. Check the lower bound at commit
-- so both role changes can be made without a visible ownerless state.
create function udvab_private.require_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admin_members where role='owner' and active) then
    raise exception 'An active owner is required';
  end if;
  return null;
end $$;
create constraint trigger preserve_owner after insert or update or delete on public.admin_members
  deferrable initially deferred for each row execute function udvab_private.require_owner();

-- Serialize every membership/invitation/transfer operation, including bootstrap.
-- Check authorization AFTER acquiring the lock. No client has direct DML here.
create function udvab_private.authorize_management(required_role text, fresh boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  lock table public.admin_members in share row exclusive mode;
  -- Each authorization query after a wait must see the previous manager's commit.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Management RPCs require a READ COMMITTED transaction';
  end if;
  if actor is null or not udvab_private.google_session(fresh)
    or (required_role is not null and udvab_private.member_role() is distinct from required_role) then
    raise exception 'Verified Google session and appropriate access required' using errcode='42501';
  end if;
  return actor;
end $$;

create function udvab_private.invite_admin(recipient_email text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management('owner',false);
  address text := lower(btrim(recipient_email));
  invitation uuid;
begin
  if exists (select 1 from public.admin_members m join auth.users u on u.id=m.user_id
             where lower(u.email)=address) then
    raise exception 'Existing membership: use the access controls';
  end if;
  update public.admin_invitations set revoked_at=clock_timestamp()
    where email=address and accepted_at is null and revoked_at is null and expires_at <= clock_timestamp();
  insert into public.admin_invitations(email,invited_by) values(address,actor) returning id into invitation;
  return invitation;
end $$;

create function udvab_private.revoke_invitation(invitation_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform udvab_private.authorize_management('owner',false);
  update public.admin_invitations set revoked_at=clock_timestamp()
    where id=invitation_id and accepted_at is null and revoked_at is null;
  if not found then raise exception 'Invitation unavailable'; end if;
end $$;

create function udvab_private.accept_invitation(invitation_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management(null,false);
  invitation public.admin_invitations%rowtype;
begin
  select * into invitation from public.admin_invitations where id=invitation_id for update;
  if not found or invitation.email is distinct from udvab_private.google_email(actor)
    or invitation.revoked_at is not null or invitation.accepted_at is not null
    or invitation.expires_at <= clock_timestamp()
    or not exists (select 1 from public.admin_members where user_id=invitation.invited_by and role='owner' and active)
    or exists (select 1 from public.admin_members where user_id=actor) then
    raise exception 'Invitation unavailable';
  end if;
  insert into public.admin_members(user_id,role) values(actor,'admin');
  update public.admin_invitations set accepted_at=clock_timestamp(),accepted_by=actor where id=invitation_id;
end $$;

create function udvab_private.set_admin_active(member_id uuid, enabled boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform udvab_private.authorize_management('owner',false);
  if enabled and udvab_private.google_email(member_id) is null then
    raise exception 'Verified Google account required';
  end if;
  update public.admin_members set active=enabled
    where user_id=member_id and role='admin' and active <> enabled;
  if not found then raise exception 'No eligible admin'; end if;
  if not enabled then
    update public.ownership_transfers set cancelled_at=clock_timestamp()
      where to_user=member_id and accepted_at is null and cancelled_at is null;
  end if;
end $$;

create function udvab_private.initiate_transfer(recipient_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management('owner',true);
  request_id uuid;
begin
  if not exists (select 1 from public.admin_members where user_id=recipient_id and active and role='admin')
      or udvab_private.google_email(recipient_id) is null then
    raise exception 'An active verified admin is required';
  end if;
  update public.ownership_transfers set cancelled_at=clock_timestamp()
    where accepted_at is null and cancelled_at is null and expires_at <= clock_timestamp();
  insert into public.ownership_transfers(from_user,to_user) values(actor,recipient_id)
    returning id into request_id;
  return request_id;
end $$;

create function udvab_private.cancel_transfer(request_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare actor uuid := udvab_private.authorize_management('owner',false);
begin
  update public.ownership_transfers set cancelled_at=clock_timestamp()
    where id=request_id and from_user=actor and cancelled_at is null and accepted_at is null;
  if not found then raise exception 'Transfer unavailable'; end if;
end $$;

create function udvab_private.accept_transfer(request_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management('admin',true);
  request public.ownership_transfers%rowtype;
begin
  select * into request from public.ownership_transfers where id=request_id for update;
  if not found or request.to_user <> actor or request.accepted_at is not null
    or request.cancelled_at is not null or request.expires_at <= clock_timestamp()
    or udvab_private.google_email(request.from_user) is null then
    raise exception 'Transfer unavailable';
  end if;
  update public.admin_members set role='admin'
    where user_id=request.from_user and role='owner' and active;
  if not found then raise exception 'Owner no longer eligible'; end if;
  update public.admin_members set role='owner' where user_id=actor and role='admin' and active;
  if not found then raise exception 'Recipient no longer eligible'; end if;
  update public.ownership_transfers set accepted_at=clock_timestamp() where id=request_id;
  -- Unused invitations issued by the former owner must never become usable again.
  update public.admin_invitations set revoked_at=clock_timestamp()
    where accepted_at is null and revoked_at is null;
end $$;

-- Only these fixed calls cross the privilege boundary. Authorization and locking
-- run inside each implementation before it reads or writes management data.
create function public.invite_admin(recipient_email text) returns uuid
language sql volatile security definer set search_path = '' as $$
  select udvab_private.invite_admin($1)
$$;
create function public.revoke_invitation(invitation_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select udvab_private.revoke_invitation($1)
$$;
create function public.accept_invitation(invitation_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select udvab_private.accept_invitation($1)
$$;
create function public.set_admin_active(member_id uuid, enabled boolean) returns void
language sql volatile security definer set search_path = '' as $$
  select udvab_private.set_admin_active($1,$2)
$$;
create function public.initiate_transfer(recipient_id uuid) returns uuid
language sql volatile security definer set search_path = '' as $$
  select udvab_private.initiate_transfer($1)
$$;
create function public.cancel_transfer(request_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select udvab_private.cancel_transfer($1)
$$;
create function public.accept_transfer(request_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select udvab_private.accept_transfer($1)
$$;

revoke all on function udvab_private.require_owner(), udvab_private.authorize_management(text,boolean),
  udvab_private.invite_admin(text), udvab_private.revoke_invitation(uuid),
  udvab_private.accept_invitation(uuid), udvab_private.set_admin_active(uuid,boolean),
  udvab_private.initiate_transfer(uuid), udvab_private.cancel_transfer(uuid), udvab_private.accept_transfer(uuid)
  from public, anon, authenticated;
revoke all on function public.invite_admin(text), public.revoke_invitation(uuid),
  public.accept_invitation(uuid), public.set_admin_active(uuid,boolean),
  public.initiate_transfer(uuid), public.cancel_transfer(uuid), public.accept_transfer(uuid)
  from public, anon, authenticated;
grant execute on function public.invite_admin(text), public.revoke_invitation(uuid),
  public.accept_invitation(uuid), public.set_admin_active(uuid,boolean),
  public.initiate_transfer(uuid), public.cancel_transfer(uuid), public.accept_transfer(uuid)
  to authenticated;
commit;
