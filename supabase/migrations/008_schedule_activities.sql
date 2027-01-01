begin;

create table public.schedule_activities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  activity_type text not null default 'General' check (length(btrim(activity_type)) between 1 and 80),
  description text check (length(description) <= 10000),
  starts_at timestamptz check (isfinite(starts_at)),
  ends_at timestamptz check (isfinite(ends_at)),
  venue text check (length(btrim(venue)) between 1 and 200),
  schedule_override text check (schedule_override in ('postponed','cancelled')),
  schedule_changed boolean not null default false,
  publication_status text not null default 'draft' check (publication_status in ('draft','scheduled','published','archived')),
  published_at timestamptz check (isfinite(published_at)),
  expires_at timestamptz check (isfinite(expires_at)),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  created_by uuid not null default auth.uid() references public.admin_members(user_id),
  updated_by uuid not null default auth.uid() references public.admin_members(user_id),
  check (ends_at is null or (starts_at is not null and ends_at > starts_at)),
  check (expires_at is null or (published_at is not null and expires_at > published_at)),
  check (publication_status not in ('published','scheduled') or
    (published_at is not null and starts_at is not null and ends_at is not null and venue is not null))
);

create index activities_schedule on public.schedule_activities(starts_at,id);
create index activities_publication on public.schedule_activities(publication_status,published_at,expires_at);
alter table public.schedule_activities enable row level security;
revoke all on public.schedule_activities from public, anon, authenticated;

create policy public_activities on public.schedule_activities for select to anon, authenticated
  using (udvab_private.is_publication_visible(publication_status,published_at,expires_at));
create policy staff_activities on public.schedule_activities for all to authenticated
  using ((select udvab_private.member_role()) is not null)
  with check ((select udvab_private.member_role()) is not null);

grant select (id,title,activity_type,description,starts_at,ends_at,venue,schedule_override,
  schedule_changed,publication_status,published_at,expires_at,created_at,updated_at)
  on public.schedule_activities to anon, authenticated;
grant insert (title,activity_type,description,starts_at,ends_at,venue,schedule_override,
  schedule_changed,publication_status,published_at,expires_at),
  update (title,activity_type,description,starts_at,ends_at,venue,schedule_override,
  schedule_changed,publication_status,published_at,expires_at)
  on public.schedule_activities to authenticated;

-- The original stamp function has a fixed attribution allowlist.
create function udvab_private.stamp_activity() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  return new;
end $$;
revoke all on function udvab_private.stamp_activity() from public, anon, authenticated;
create trigger stamp before insert or update on public.schedule_activities
  for each row execute function udvab_private.stamp_activity();
create trigger audit_change after insert or update or delete on public.schedule_activities
  for each row execute function udvab_private.record_change();

-- Replace in place to retain the owner and EXECUTE grants from 002.
create or replace function public.registration_form(event_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select e.registration_url from public.events e where e.id = event_id
    and udvab_private.is_publication_visible(e.publication_status,e.published_at,e.expires_at)
    and e.schedule_override is distinct from 'cancelled'
    and e.schedule_override is distinct from 'postponed'
    and (e.ends_at is null or e.ends_at > statement_timestamp())
    and e.registration_required is not false
    and (e.registration_opens_at is null or e.registration_opens_at <= statement_timestamp())
    and (e.registration_deadline is null or e.registration_deadline > statement_timestamp())
    and (e.registration_status_override = 'open' or
      (e.registration_status_override is null and e.registration_opens_at is not null
       and e.registration_deadline is not null))
    and udvab_private.form_url(e.registration_url)
$$;
commit;
