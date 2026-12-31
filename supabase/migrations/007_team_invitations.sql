begin;

-- Null on first invitations. A re-invite must match BOTH the original account
-- and its verified Google email, even if an address changes hands later.
alter table public.admin_invitations add column reinvite_user_id uuid
  references public.admin_members(user_id) on delete restrict;
create index invitation_review_by_email on public.admin_invitations(email,created_at desc);
create unique index one_pending_reinvite on public.admin_invitations(reinvite_user_id)
  where reinvite_user_id is not null and accepted_at is null and revoked_at is null;

-- Owner-only projection. Never expose unrelated Auth identities or metadata.
create function public.team_directory()
returns table(user_id uuid, role text, active boolean, created_at timestamptz, email text,
  display_name text, picture text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if udvab_private.member_role() is distinct from 'owner' then
    raise exception 'Owner required' using errcode='42501';
  end if;
  -- Profile fields are presentation only. Match the verified identity before
  -- projecting any display data. Do not return a raw Auth row or metadata.
  return query
    select m.user_id,m.role,m.active,m.created_at,g.address,
      left(coalesce(p.details->>'full_name',p.details->>'name'),120),
      coalesce(p.details->>'picture',p.details->>'avatar_url')
    from public.admin_members m
    cross join lateral (select udvab_private.google_email(m.user_id) as address) g
    left join lateral (
      select i.identity_data as details from auth.identities i
      where i.user_id=m.user_id and i.provider='google'
        and lower(i.identity_data->>'email')=g.address and i.identity_data->>'email_verified'='true'
      limit 1
    ) p on true
    order by m.role desc,m.created_at,m.user_id;
end $$;

create function public.reinvite_admin(member_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management('owner',false);
  address text;
  invitation uuid;
begin
  select udvab_private.google_email(m.user_id) into address from public.admin_members m
    where m.user_id=member_id and m.role='admin' and not m.active and m.user_id<>actor;
  if address is null then raise exception 'No eligible former administrator'; end if;
  update public.admin_invitations i set revoked_at=clock_timestamp()
    where (i.email=address or i.reinvite_user_id=member_id)
      and i.accepted_at is null and i.revoked_at is null and i.expires_at<=clock_timestamp();
  insert into public.admin_invitations(email,invited_by,reinvite_user_id)
    values(address,actor,member_id) returning id into invitation;
  return invitation;
end $$;

-- Read-only identity-specific review. No invitation identifier is accepted as
-- input. Only the matching authenticated account can obtain a pending UUID.
create function public.my_admin_invitation()
returns table(state text, invitation_id uuid, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  address text;
  invitation public.admin_invitations%rowtype;
  member public.admin_members%rowtype;
begin
  if actor is null or not udvab_private.google_session(false) then
    raise exception 'Verified Google account required' using errcode='42501';
  end if;
  address := udvab_private.google_email(actor);
  select * into member from public.admin_members m where m.user_id=actor;
  select * into invitation from public.admin_invitations i
    where i.email=address and (i.reinvite_user_id is null or i.reinvite_user_id=actor)
      and (i.accepted_by is null or i.accepted_by=actor)
    order by i.created_at desc,i.id desc limit 1;
  state := case
    when member.active then 'member'
    when invitation.id is null then case when member.active=false then 'revoked' else 'missing' end
    when invitation.accepted_at is not null then case when member.active=false then 'revoked' else 'accepted' end
    when invitation.revoked_at is not null then 'cancelled'
    when invitation.expires_at<=statement_timestamp() then 'expired'
    when not exists (select 1 from public.admin_members m where m.user_id=invitation.invited_by
                     and m.role='owner' and m.active) then 'cancelled'
    when member.user_id is distinct from invitation.reinvite_user_id then 'revoked'
    else 'pending' end;
  if state='pending' then
    invitation_id := invitation.id;
    expires_at := invitation.expires_at;
  end if;
  return next;
end $$;

-- Preserve the original public.accept_invitation(invitation_id uuid) boundary.
-- Only a specifically authorized re-invitation can reactivate a membership here.
create or replace function udvab_private.accept_invitation(invitation_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management(null,false);
  invitation public.admin_invitations%rowtype;
begin
  select * into invitation from public.admin_invitations i where i.id=invitation_id for update;
  if not found or invitation.email is distinct from udvab_private.google_email(actor)
    or invitation.revoked_at is not null or invitation.accepted_at is not null
    or invitation.expires_at<=clock_timestamp()
    or not exists (select 1 from public.admin_members m where m.user_id=invitation.invited_by
        and m.role='owner' and m.active) then
    raise exception 'Invitation unavailable';
  end if;
  if invitation.reinvite_user_id is null then
    if exists (select 1 from public.admin_members m where m.user_id=actor) then
      raise exception 'Invitation unavailable';
    end if;
    insert into public.admin_members(user_id,role) values(actor,'admin');
  else
    update public.admin_members m set active=true
      where m.user_id=actor and m.user_id=invitation.reinvite_user_id and m.role='admin' and not m.active;
    if not found then raise exception 'Invitation unavailable'; end if;
  end if;
  update public.admin_invitations set accepted_at=clock_timestamp(),accepted_by=actor where id=invitation_id;
end $$;

-- The existing revoke RPC remains intact. Invalidate stale offers if a member
-- was separately restored and subsequently revoked through older tooling.
create function udvab_private.cancel_stale_offers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.admin_invitations i set revoked_at=clock_timestamp()
    where i.reinvite_user_id=new.user_id and i.accepted_at is null and i.revoked_at is null;
  return null;
end $$;
create trigger revoke_pending_offers after update of active on public.admin_members
  for each row when (old.active and not new.active)
  execute function udvab_private.cancel_stale_offers();

-- Reservations, never delivery receipts. Serialize with all management changes.
create table udvab_private.invitation_mail_attempts (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.admin_invitations(id),
  attempted_at timestamptz not null default clock_timestamp()
);
alter table udvab_private.invitation_mail_attempts enable row level security;
revoke all on udvab_private.invitation_mail_attempts from public, anon, authenticated;
create index invitation_mail_recent on udvab_private.invitation_mail_attempts(attempted_at);

create function public.claim_invitation_email(invitation_id uuid)
returns table(recipient text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := udvab_private.authorize_management('owner',false);
  invitation public.admin_invitations%rowtype;
  at_time timestamptz := clock_timestamp();
begin
  select * into invitation from public.admin_invitations i where i.id=$1 and i.invited_by=actor
    and i.accepted_at is null and i.revoked_at is null and i.expires_at>at_time for update;
  if not found then raise exception 'Invitation unavailable'; end if;
  if invitation.reinvite_user_id is not null and not exists (
    select 1 from public.admin_members m where m.user_id=invitation.reinvite_user_id and not m.active
      and m.role='admin' and udvab_private.google_email(m.user_id)=invitation.email
  ) then raise exception 'Invitation unavailable'; end if;
  if exists (
    select 1 from udvab_private.invitation_mail_attempts a join public.admin_invitations i on i.id=a.invitation_id
    where i.email=invitation.email and a.attempted_at>at_time-interval '24 hours'
    having count(*)>=5 or max(a.attempted_at)>at_time-interval '60 seconds'
  ) or (select count(*) from udvab_private.invitation_mail_attempts a
          where a.attempted_at>at_time-interval '1 hour')>=30 then
    raise exception 'Invitation email throttled' using errcode='PT429';
  end if;
  insert into udvab_private.invitation_mail_attempts(invitation_id) values ($1);
  return query select invitation.email,invitation.expires_at;
end $$;

revoke all on function udvab_private.accept_invitation(uuid), udvab_private.cancel_stale_offers(),
  public.team_directory(), public.my_admin_invitation(), public.reinvite_admin(uuid),
  public.claim_invitation_email(uuid) from public, anon, authenticated;
grant execute on function public.team_directory(), public.my_admin_invitation(),
  public.reinvite_admin(uuid), public.claim_invitation_email(uuid) to authenticated;
commit;
