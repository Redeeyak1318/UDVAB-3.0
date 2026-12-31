begin;
grant usage on schema public to anon, authenticated;
grant usage on schema udvab_private to authenticated;
grant execute on function udvab_private.form_url(text) to authenticated;

-- Only Auth-maintained rows count. Do not trust raw_user_meta_data or user_metadata.
create function udvab_private.google_email(subject uuid) returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
  join auth.identities i on i.user_id = u.id and i.provider = 'google'
  where u.id = subject and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    and i.identity_data->>'email_verified' = 'true'
    and lower(i.identity_data->>'email') = lower(u.email)
    and not exists (select 1 from auth.identities other
                    where other.user_id = subject and other.provider <> 'google')
$$;

create function udvab_private.google_session(fresh boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after > now())
      and (not fresh or s.created_at >= clock_timestamp() - interval '10 minutes')
      and auth.jwt()->'app_metadata'->>'provider' = 'google'
      and auth.jwt()->'amr' @> '[{"method":"oauth"}]'::jsonb
      and udvab_private.google_email(s.user_id) is not null
  )
$$;

create function udvab_private.member_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.admin_members m
  where m.user_id = auth.uid() and m.active and udvab_private.google_session()
$$;
revoke all on function udvab_private.google_email(uuid), udvab_private.google_session(boolean),
  udvab_private.member_role() from public, anon, authenticated;
grant execute on function udvab_private.member_role() to authenticated;

-- Statement time makes release and expiry independent of writers and workers.
-- Pure predicate: no table access, no privilege elevation, no recursive RLS.
create function udvab_private.is_publication_visible(
  state text, release_at timestamptz, expiry_at timestamptz
) returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(state in ('published','scheduled')
    and release_at is not null and isfinite(release_at)
    and release_at <= statement_timestamp()
    and (expiry_at is null or expiry_at > statement_timestamp()), false)
$$;
revoke all on function udvab_private.is_publication_visible(text,timestamptz,timestamptz)
  from public, anon, authenticated;
grant execute on function udvab_private.is_publication_visible(text,timestamptz,timestamptz)
  to anon, authenticated;

create policy public_events on public.events for select to anon, authenticated
  using (udvab_private.is_publication_visible(publication_status,published_at,expires_at));
create policy public_announcements on public.announcements for select to anon, authenticated
  using (udvab_private.is_publication_visible(publication_status,published_at,expires_at)
    and (related_event_id is null or exists (
      select 1 from public.events e where e.id = announcements.related_event_id
      and udvab_private.is_publication_visible(e.publication_status,e.published_at,e.expires_at)
    )));
create policy public_settings on public.site_settings for select to anon, authenticated using (is_public);
create policy staff_events on public.events for all to authenticated
  using ((select udvab_private.member_role()) is not null)
  with check ((select udvab_private.member_role()) is not null);
create policy staff_notices on public.announcements for all to authenticated
  using ((select udvab_private.member_role()) is not null)
  with check ((select udvab_private.member_role()) is not null);
create policy owner_settings on public.site_settings for all to authenticated
  using ((select udvab_private.member_role()) = 'owner')
  with check ((select udvab_private.member_role()) = 'owner');

-- Explicit column grants keep staff identifiers, draft form URLs and future columns private.
grant select (id,slug,title,category,short_description,description,poster_path,poster_alt,
  starts_at,ends_at,event_date,venue,participation_type,minimum_team_size,maximum_team_size,
  eligibility,rules,prizes,coordinator_name,coordinator_contact,registration_opens_at,
  registration_deadline,registration_required,registration_fee,fee_basis,registration_instructions,
  registration_status_override,schedule_override,schedule_changed,is_featured,publication_status,
  published_at,expires_at,created_at,updated_at) on public.events to anon, authenticated;
grant select (id,slug,title,excerpt,content,category,image_path,image_alt,related_event_id,
  external_url,is_pinned,is_urgent,publication_status,published_at,expires_at,created_at,updated_at)
  on public.announcements to anon, authenticated;
grant select (id,setting_key,value,branding_path,is_public,updated_at)
  on public.site_settings to anon, authenticated;

grant insert (slug,title,category,short_description,description,poster_path,poster_alt,
  starts_at,ends_at,venue,participation_type,minimum_team_size,maximum_team_size,eligibility,
  rules,prizes,coordinator_name,coordinator_contact,registration_url,registration_opens_at,
  registration_deadline,registration_required,registration_fee,fee_basis,registration_instructions,
  registration_status_override,schedule_override,schedule_changed,is_featured,publication_status,published_at,expires_at),
  update (slug,title,category,short_description,description,poster_path,poster_alt,
  starts_at,ends_at,venue,participation_type,minimum_team_size,maximum_team_size,eligibility,
  rules,prizes,coordinator_name,coordinator_contact,registration_url,registration_opens_at,
  registration_deadline,registration_required,registration_fee,fee_basis,registration_instructions,
  registration_status_override,schedule_override,schedule_changed,is_featured,publication_status,published_at,expires_at),
  delete on public.events to authenticated;
grant insert (slug,title,excerpt,content,category,image_path,image_alt,related_event_id,external_url,
  is_pinned,is_urgent,publication_status,published_at,expires_at),
  update (slug,title,excerpt,content,category,image_path,image_alt,related_event_id,external_url,
  is_pinned,is_urgent,publication_status,published_at,expires_at), delete on public.announcements to authenticated;
grant insert (setting_key,value,branding_path,is_public), update (setting_key,value,branding_path,is_public),
  delete on public.site_settings to authenticated;

-- Recheck every condition here because the definer bypasses table policies.
create function public.registration_form(event_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select e.registration_url from public.events e where e.id = event_id
    and udvab_private.is_publication_visible(e.publication_status,e.published_at,e.expires_at)
    and e.schedule_override is distinct from 'cancelled'
    and (e.ends_at is null or e.ends_at > statement_timestamp() or e.schedule_override = 'postponed')
    and e.registration_required is not false
    and (e.registration_opens_at is null or e.registration_opens_at <= statement_timestamp())
    and (e.registration_deadline is null or e.registration_deadline > statement_timestamp())
    and (e.registration_status_override = 'open' or
      (e.registration_status_override is null and e.registration_opens_at is not null
       and e.registration_deadline is not null))
    and udvab_private.form_url(e.registration_url)
$$;
create function public.editor_form(event_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select registration_url from public.events where id = event_id
    and udvab_private.member_role() is not null
$$;
revoke all on function public.registration_form(uuid), public.editor_form(uuid) from public, anon, authenticated;
grant execute on function public.registration_form(uuid) to anon, authenticated;
grant execute on function public.editor_form(uuid) to authenticated;

grant select on public.admin_members, public.admin_invitations, public.ownership_transfers,
  public.audit_logs to authenticated;
create policy member_directory on public.admin_members for select to authenticated
  using ((select udvab_private.member_role()) = 'owner' or
    (user_id = (select auth.uid()) and (select udvab_private.member_role()) = 'admin'));
create policy owner_invites on public.admin_invitations for select to authenticated
  using ((select udvab_private.member_role()) = 'owner');
create policy transfer_parties on public.ownership_transfers for select to authenticated
  using ((select udvab_private.member_role()) = 'owner' or
    (to_user = (select auth.uid()) and (select udvab_private.member_role()) = 'admin'
      and accepted_at is null and cancelled_at is null and expires_at > now()));
create policy owner_audit on public.audit_logs for select to authenticated
  using ((select udvab_private.member_role()) = 'owner');
commit;
