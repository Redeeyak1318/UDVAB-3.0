begin;
-- Serialize installation with membership changes. All new data is private.
lock table public.admin_members in share row exclusive mode;

create table udvab_private.registration_settings (
  event_id uuid primary key references public.events(id) on delete restrict,
  revision uuid not null default gen_random_uuid(),
  payment text not null check (payment in ('free','upi','venue','external','pending')),
  approval text not null check (approval in ('automatic','manual','payment')),
  capacity integer check (capacity > 0),
  unit text not null check (unit in ('participants','teams')),
  waitlist boolean not null,
  promotion text check (promotion in ('automatic','manual')),
  multiple boolean not null default false,
  modifications boolean not null,
  modify_until timestamptz check (isfinite(modify_until)),
  withdrawals boolean not null,
  withdraw_until timestamptz check (isfinite(withdraw_until)),
  replacement_review boolean,
  created_by uuid not null references public.admin_members(user_id),
  updated_by uuid not null references public.admin_members(user_id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (approval <> 'payment' or payment in ('upi','venue','external')),
  check (not waitlist or capacity is not null),
  check (waitlist = (promotion is not null)),
  check (modifications or (modify_until is null and replacement_review is null)),
  check (withdrawals or withdraw_until is null)
);

create table udvab_private.registration_permissions (
  member_id uuid primary key references public.admin_members(user_id) on delete restrict,
  revision uuid not null default gen_random_uuid(),
  global_caps text[] not null default '{}',
  assigned_caps text[] not null default '{}',
  updated_by uuid references public.admin_members(user_id),
  updated_at timestamptz not null default clock_timestamp(),
  check (not (global_caps && assigned_caps)),
  check (global_caps <@ array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy']::text[] and assigned_caps <@ array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy']::text[]),
  check (array_position(global_caps,null) is null and array_position(assigned_caps,null) is null)
);
create table udvab_private.registration_assignments (
  member_id uuid not null references udvab_private.registration_permissions(member_id) on delete restrict,
  event_id uuid not null references public.events(id) on delete restrict,
  assigned_by uuid not null references public.admin_members(user_id),
  assigned_at timestamptz not null default clock_timestamp(),
  primary key (member_id,event_id)
);
create index registration_assignment_event on udvab_private.registration_assignments(event_id);

create table udvab_private.registration_forms (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  form_id text not null unique check (length(btrim(form_id)) between 1 and 512),
  active boolean not null default false,
  verified_collection boolean not null default false,
  created_by uuid not null references public.admin_members(user_id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (id,event_id),
  check (not active or verified_collection)
);
create unique index registration_active_form on udvab_private.registration_forms(event_id) where active;
create index registration_form_event on udvab_private.registration_forms(event_id);
create table udvab_private.registration_fields (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references udvab_private.registration_forms(id) on delete restrict,
  question_id text not null check (btrim(question_id)<>''),
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{0,79}$'
    and field_key not in ('verified_email','account_id','respondent_email')),
  required boolean not null default false,
  updated_by uuid not null references public.admin_members(user_id),
  updated_at timestamptz not null default clock_timestamp(),
  unique (connection_id,question_id), unique (connection_id,field_key)
);

create table udvab_private.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  connection_id uuid not null,
  response_id text not null check (length(btrim(response_id)) between 1 and 512),
  submitted_at timestamptz not null check (isfinite(submitted_at)),
  response_updated_at timestamptz not null check (isfinite(response_updated_at) and response_updated_at>=submitted_at),
  received_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  entry_type text not null check (entry_type in ('individual','team')),
  approval_state text not null default 'pending' check (approval_state in ('pending','approved','rejected')),
  payment_state text not null default 'pending' check (payment_state in ('pending','not_required','verified','rejected')),
  allocation text not null default 'pending' check (allocation in ('pending','waitlisted','allocated','released')),
  withdrawal_state text not null default 'none' check (withdrawal_state in ('none','requested','withdrawn','declined')),
  correction_state text not null default 'none' check (correction_state in ('none','requested','resolved','declined')),
  duplicate_state text not null default 'unchecked' check (duplicate_state in ('unchecked','review','cleared','duplicate')),
  anonymized_at timestamptz,
  foreign key (connection_id,event_id) references udvab_private.registration_forms(id,event_id) on delete restrict,
  unique (connection_id,response_id),
  check (allocation not in ('allocated','waitlisted') or
    (duplicate_state='cleared' and withdrawal_state<>'withdrawn' and approval_state<>'rejected'))
);
create index registration_event_queue on udvab_private.registrations(event_id,allocation,received_at);
create table udvab_private.registration_members (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references udvab_private.registrations(id) on delete restrict,
  member_role text not null check (member_role in ('individual','leader','member')),
  membership text not null check (membership in ('pending','confirmed','removal_requested','removed')),
  verified_email text check (verified_email=lower(btrim(verified_email)) and length(verified_email)<=254
    and verified_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  identity_source text check (identity_source in ('google_respondent','google_signin')),
  account_id uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((verified_email is null)=(identity_source is null)),
  check (account_id is null or verified_email is not null),
  check (anonymized_at is null or (account_id is null and verified_email is null)),
  check (membership<>'confirmed' or (confirmed_at is not null and (verified_email is not null or anonymized_at is not null))),
  check (member_role<>'member' or identity_source is distinct from 'google_respondent'),
  unique (registration_id,verified_email), unique (registration_id,account_id)
);
create unique index registration_submitter on udvab_private.registration_members(registration_id)
  where member_role in ('individual','leader') and membership<>'removed';
create index registration_member_email on udvab_private.registration_members(verified_email) where verified_email is not null;
create index registration_member_account on udvab_private.registration_members(account_id) where account_id is not null;

create table udvab_private.registration_history (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references udvab_private.registrations(id) on delete restrict,
  actor_kind text not null check (actor_kind in ('organizer','import','participant','system')),
  organizer_id uuid references public.admin_members(user_id),
  action text not null check (action ~ '^[a-z][a-z0-9_]{0,63}$'),
  created_at timestamptz not null default clock_timestamp(),
  check ((actor_kind='organizer')=(organizer_id is not null))
);
create index registration_history_order on udvab_private.registration_history(registration_id,created_at);
create table udvab_private.registration_sync_runs (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references udvab_private.registration_forms(id) on delete restrict,
  run_kind text not null check (run_kind in ('automatic','manual','backfill','retry')),
  requested_by uuid references public.admin_members(user_id),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz check (finished_at>=started_at),
  outcome text not null default 'running' check (outcome in ('running','success','partial','failed')),
  error_code text check (error_code ~ '^[A-Z_0-9]{1,64}$'),
  check ((outcome='running')=(finished_at is null)),
  check (run_kind<>'manual' or requested_by is not null)
);
create index registration_sync_order on udvab_private.registration_sync_runs(connection_id,started_at);

do $$
declare t text;
begin
  foreach t in array array['registration_settings','registration_permissions','registration_assignments','registration_forms','registration_fields','registrations','registration_members','registration_history','registration_sync_runs']::text[] loop
    execute format('alter table udvab_private.%I enable row level security',t);
    execute format('revoke all on udvab_private.%I from public,anon,authenticated,service_role',t);
  end loop;
end $$;

-- A new active term always starts with an empty grant and a fresh revision.
insert into udvab_private.registration_permissions(member_id)
  select user_id from public.admin_members where active and role='admin';

create function udvab_private.reset_registration_access() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (new.active,new.role) is not distinct from (old.active,old.role) then return new; end if;
    delete from udvab_private.registration_assignments where member_id=new.user_id;
    delete from udvab_private.registration_permissions where member_id=new.user_id;
  end if;
  if new.active and new.role='admin' then
    insert into udvab_private.registration_permissions(member_id) values(new.user_id);
  end if;
  return new;
end $$;
create trigger registration_term after insert or update on public.admin_members
  for each row execute function udvab_private.reset_registration_access();

create function udvab_private.registration_allowed(cap text, target uuid) returns boolean
language sql stable set search_path='' as $$
  select coalesce(cap=any(array['view_records','manage_records','decide','verify_payment','export_records','manage_forms','sync','attendance','manage_policy']::text[]) and target is not null and
    exists(select from public.events where id=target) and
    case udvab_private.member_role()
      when 'owner' then true
      when 'admin' then exists (
        select from udvab_private.registration_permissions p where p.member_id=auth.uid()
          and (cap=any(p.global_caps) or (cap=any(p.assigned_caps) and exists (
            select from udvab_private.registration_assignments a
            where a.member_id=p.member_id and a.event_id=target))))
      else false end,false)
$$;

create function public.registration_access(target uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if udvab_private.member_role() is distinct from 'owner' then raise insufficient_privilege; end if;
  return (select jsonb_build_object('revision',p.revision,'global',p.global_caps,'assigned',p.assigned_caps,
    'events',coalesce((select jsonb_agg(a.event_id order by a.event_id)
      from udvab_private.registration_assignments a where a.member_id=p.member_id),'[]'::jsonb))
    from udvab_private.registration_permissions p join public.admin_members m on m.user_id=p.member_id
    where p.member_id=target and m.active and m.role='admin');
end $$;

create function public.save_registration_access(target uuid, expected uuid, broad text[], scoped text[], selected uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := udvab_private.authorize_management('owner',false);
  rev uuid := gen_random_uuid();
begin
  if target=actor or not exists(select from public.admin_members where user_id=target and active and role='admin')
    then raise insufficient_privilege; end if;
  if broad is null or scoped is null or selected is null or
    cardinality(broad)<>(select count(distinct x) from unnest(broad) x) or
    cardinality(scoped)<>(select count(distinct x) from unnest(scoped) x) or
    cardinality(selected)<>(select count(distinct x) from unnest(selected) x) or
    (cardinality(scoped)=0)<>(cardinality(selected)=0)
    then raise exception 'Invalid registration scope' using errcode='22023'; end if;
  update udvab_private.registration_permissions set revision=rev, global_caps=broad,assigned_caps=scoped,
    updated_by=actor,updated_at=clock_timestamp() where member_id=target and revision=expected;
  if not found then raise exception 'Access changed' using errcode='40001'; end if;
  delete from udvab_private.registration_assignments where member_id=target;
  insert into udvab_private.registration_assignments(member_id,event_id,assigned_by)
    select target,x,actor from unnest(selected) x;
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_permissions.update','registration_permissions',target,
      jsonb_build_object('global',broad,'assigned',scoped,'events',selected));
  return rev;
end $$;

-- Legacy event editors keep their existing access. A changed fee or format
-- suspends an incompatible policy without rewriting it or the source event.
create function udvab_private.policy_matches(s udvab_private.registration_settings,e public.events)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(
    case when e.registration_fee is null then s.payment='pending'
         when e.registration_fee=0 then s.payment='free'
         else s.payment in ('upi','venue','external') end
    and (s.unit<>'teams' or e.participation_type='Team')
    and ((s.replacement_review is not null) =
      (s.modifications and coalesce(e.participation_type in ('Team','Individual or team'),false))),false)
$$;

create function public.registration_policy_events() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(e.id),'[]'::jsonb) from public.events e
    where udvab_private.registration_allowed('manage_policy',e.id)
$$;

create function public.registration_policy(target uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not udvab_private.registration_allowed('manage_policy',target) then raise insufficient_privilege; end if;
  return (select jsonb_build_object('event_version',e.updated_at,'title',e.title,
    'format',e.participation_type,'fee',e.registration_fee,'basis',e.fee_basis,
    'compatible',s.event_id is null or udvab_private.policy_matches(s,e),
    'settings',case when s.event_id is not null then jsonb_build_object(
      'revision',s.revision,'payment',s.payment,'approval',s.approval,'capacity',s.capacity,'unit',s.unit,
      'waitlist',s.waitlist,'promotion',s.promotion,'multiple',s.multiple,'modifications',s.modifications,
      'modify_until',s.modify_until,'withdrawals',s.withdrawals,'withdraw_until',s.withdraw_until,
      'replacement_review',s.replacement_review) end)
    from public.events e left join udvab_private.registration_settings s on s.event_id=e.id where e.id=target);
end $$;

create function public.save_registration_policy(target uuid, event_version timestamptz, expected uuid, settings jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := udvab_private.authorize_management(null,false);
  e public.events%rowtype;
  s udvab_private.registration_settings%rowtype;
  prior uuid;
  rev uuid := gen_random_uuid();
begin
  if not udvab_private.registration_allowed('manage_policy',target) then raise insufficient_privilege; end if;
  select * into e from public.events where id=target for update;
  if not found or e.updated_at is distinct from event_version then
    raise exception 'Event changed' using errcode='40001';
  end if;
  select revision into prior from udvab_private.registration_settings where event_id=target;
  if prior is distinct from expected then raise exception 'Policy changed' using errcode='40001'; end if;
  if settings is null or jsonb_typeof(settings)<>'object' or
    settings - array['payment','approval','unit','capacity','waitlist','promotion','multiple',
      'modifications','modify_until','withdrawals','withdraw_until','replacement_review']::text[] <> '{}'::jsonb
    then raise exception 'Invalid policy' using errcode='22023'; end if;
  s := jsonb_populate_record(null::udvab_private.registration_settings,settings);
  if not udvab_private.policy_matches(s,e) then
    raise exception 'Policy conflicts with event' using errcode='22023';
  end if;
  insert into udvab_private.registration_settings(event_id,revision,payment,approval,capacity,unit,waitlist,
    promotion,multiple,modifications,modify_until,withdrawals,withdraw_until,replacement_review,created_by,updated_by)
  values(target,rev,s.payment,s.approval,s.capacity,s.unit,s.waitlist,s.promotion,s.multiple,
    s.modifications,s.modify_until,s.withdrawals,s.withdraw_until,s.replacement_review,actor,actor)
  on conflict (event_id) do update set revision=rev, payment=s.payment,approval=s.approval,
    capacity=s.capacity,unit=s.unit,waitlist=s.waitlist,promotion=s.promotion,multiple=s.multiple,
    modifications=s.modifications,modify_until=s.modify_until,withdrawals=s.withdrawals,
    withdraw_until=s.withdraw_until,replacement_review=s.replacement_review,
    updated_by=actor,updated_at=clock_timestamp();
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_settings.update','registration_settings',target,
      jsonb_build_object('revision',rev,'previous',prior));
  return rev;
end $$;

revoke all on function udvab_private.reset_registration_access(),
  udvab_private.registration_allowed(text,uuid),
  udvab_private.policy_matches(udvab_private.registration_settings,public.events),
  public.registration_access(uuid),
  public.save_registration_access(uuid,uuid,text[],text[],uuid[]),
  public.registration_policy_events(),
  public.registration_policy(uuid),
  public.save_registration_policy(uuid,timestamptz,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.registration_access(uuid),
  public.save_registration_access(uuid,uuid,text[],text[],uuid[]),
  public.registration_policy_events(),
  public.registration_policy(uuid),
  public.save_registration_policy(uuid,timestamptz,uuid,jsonb) to authenticated;
commit;
