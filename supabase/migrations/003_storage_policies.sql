begin;
-- Provision private buckets via the Dashboard as described in README.md.
-- Do not modify storage.buckets, storage.objects rows or managed grants here.
create function udvab_private.media_access(bucket text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when bucket in ('event-posters','announcement-images') then udvab_private.member_role() is not null
    when bucket = 'branding' then coalesce(udvab_private.member_role() = 'owner',false)
    else false end
$$;
revoke all on function udvab_private.media_access(text) from public, anon, authenticated;
grant execute on function udvab_private.media_access(text) to authenticated;

-- Restrictive guards also constrain existing permissive policies for these buckets.
create policy udvab_no_anonymous_media on storage.objects as restrictive for all to anon
  using (bucket_id not in ('event-posters','announcement-images','branding'))
  with check (bucket_id not in ('event-posters','announcement-images','branding'));
create policy udvab_media_guard on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('event-posters','announcement-images','branding')
    or udvab_private.media_access(bucket_id))
  with check (bucket_id not in ('event-posters','announcement-images','branding')
    or (udvab_private.media_access(bucket_id)
      and name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*[.](jpg|jpeg|png|webp)$'
      and length(name) <= 512));
create policy udvab_manage_media on storage.objects for all to authenticated
  using (udvab_private.media_access(bucket_id))
  with check (udvab_private.media_access(bucket_id));
commit;
