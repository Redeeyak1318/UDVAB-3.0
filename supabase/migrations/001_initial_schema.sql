begin;
create schema udvab_private;
revoke all on schema udvab_private from public, anon, authenticated;
revoke create on schema public from public, anon, authenticated;

create function udvab_private.form_url(value text) returns boolean
language sql immutable strict set search_path = '' as $$
  select value !~ '[[:space:][:cntrl:]]' and strpos(value, chr(92)) = 0
    and strpos(regexp_replace(value, '%[[:xdigit:]]{2}', '', 'g'), '%') = 0
    and value ~ '^https://(forms[.]gle/[A-Za-z0-9_-]+|docs[.]google[.]com/forms/(u/[0-9]+/)?d/(e/)?[A-Za-z0-9_-]+/viewform)/?([?#].*)?$'
$$;

create domain udvab_private.object_key as text
  check (value ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*[.](jpg|jpeg|png|webp)$' and length(value) <= 512);

create table public.admin_members (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null check (role in ('owner','admin')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (role <> 'owner' or active)
);
create unique index one_owner on public.admin_members(role) where role = 'owner';

create table public.admin_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and length(email) <= 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  invited_by uuid not null references public.admin_members(user_id),
  accepted_by uuid references public.admin_members(user_id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz not null default now() + interval '48 hours',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > created_at),
  check ((accepted_at is null) = (accepted_by is null)),
  check (accepted_at is null or (revoked_at is null and accepted_at < expires_at))
);
create unique index invitation_pending on public.admin_invitations(email)
  where accepted_at is null and revoked_at is null;

create table public.ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.admin_members(user_id),
  to_user uuid not null references public.admin_members(user_id),
  expires_at timestamptz not null default now() + interval '24 hours',
  accepted_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_user <> to_user and expires_at > created_at),
  check (accepted_at is null or (cancelled_at is null and accepted_at < expires_at))
);
create unique index one_pending_transfer on public.ownership_transfers ((true))
  where accepted_at is null and cancelled_at is null;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (btrim(title) <> ''),
  category text not null check (btrim(category) <> ''),
  short_description text not null default '',
  description text,
  poster_path udvab_private.object_key,
  poster_alt text,
  starts_at timestamptz,
  ends_at timestamptz,
  event_date date generated always as ((starts_at at time zone 'Asia/Kolkata')::date) stored,
  venue text,
  participation_type text check (participation_type in ('Individual','Team','Individual or team')),
  minimum_team_size integer check (minimum_team_size > 0),
  maximum_team_size integer check (maximum_team_size > 0),
  eligibility text,
  rules text[],
  prizes text[],
  coordinator_name text,
  coordinator_contact text,
  registration_url text check (udvab_private.form_url(registration_url)),
  registration_opens_at timestamptz,
  registration_deadline timestamptz,
  registration_required boolean,
  registration_fee numeric(12,2) check (registration_fee >= 0 and registration_fee < 'Infinity'::numeric),
  fee_basis text check (fee_basis in ('team','participant')),
  registration_instructions text,
  registration_status_override text check (registration_status_override in
    ('open','coming-soon','closed','full','cancelled','not-required','tba')),
  schedule_override text check (schedule_override in ('cancelled','postponed')),
  schedule_changed boolean not null default false,
  is_featured boolean not null default false,
  publication_status text not null default 'draft' check (publication_status in ('draft','scheduled','published','archived')),
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid not null default auth.uid() references public.admin_members(user_id),
  updated_by uuid not null default auth.uid() references public.admin_members(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (minimum_team_size <= maximum_team_size),
  check (ends_at is null or (starts_at is not null and ends_at > starts_at)),
  check (registration_deadline > registration_opens_at),
  check (registration_deadline is null or isfinite(registration_deadline)),
  check (registration_opens_at is null or isfinite(registration_opens_at)),
  check (registration_status_override is distinct from 'open' or
    (registration_url is not null and registration_required is not false)),
  check (publication_status not in ('published','scheduled') or published_at is not null),
  check (expires_at > published_at)
);
create index events_publication on public.events(publication_status,published_at);
create index events_schedule on public.events(starts_at);
create index events_deadlines on public.events(registration_deadline);
create index events_category on public.events(category);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (btrim(title) <> ''),
  excerpt text not null default '',
  content text not null default '',
  category text not null check (category in ('announcements','registrations','schedule','results','urgent')),
  image_path udvab_private.object_key,
  image_alt text,
  related_event_id uuid references public.events(id) on delete restrict,
  external_url text check (external_url ~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$' and strpos(external_url,chr(92)) = 0),
  is_pinned boolean not null default false,
  is_urgent boolean not null default false,
  publication_status text not null default 'draft' check (publication_status in ('draft','scheduled','published','archived')),
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid not null default auth.uid() references public.admin_members(user_id),
  updated_by uuid not null default auth.uid() references public.admin_members(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (publication_status not in ('published','scheduled') or published_at is not null),
  check (expires_at > published_at),
  check (category <> 'results' or related_event_id is not null),
  check (category <> 'registrations' or external_url is null)
);
create index announcements_feed on public.announcements(publication_status,is_pinned desc,published_at desc);
create index announcements_event on public.announcements(related_event_id);

create table public.site_settings (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null unique check (setting_key ~ '^[a-z][a-z0-9_]*$'),
  value jsonb not null,
  branding_path udvab_private.object_key,
  is_public boolean not null default false,
  created_by uuid not null default auth.uid() references public.admin_members(user_id),
  updated_by uuid not null default auth.uid() references public.admin_members(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null,
  target_table text not null,
  target_id uuid not null,
  changes jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
create index audit_recent on public.audit_logs(created_at desc);
create index audit_target on public.audit_logs(target_table,target_id,created_at desc);
create index audit_actor on public.audit_logs(actor_id,created_at desc);

create function udvab_private.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_table_name in ('events','announcements','site_settings') then
    new.updated_by := auth.uid();
    if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['events','announcements','admin_members','admin_invitations',
    'site_settings','ownership_transfers','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    if t <> 'audit_logs' then
      execute format('create trigger stamp before insert or update on public.%I for each row execute function udvab_private.stamp()',t);
    end if;
  end loop;
end $$;
revoke execute on all functions in schema udvab_private from public, anon, authenticated;
commit;
