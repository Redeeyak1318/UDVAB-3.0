begin;

-- The activity relationship survives duplication. Only the provenance RPC
-- reads this key for organizers. It cannot be detached by an ordinary update.
alter table public.announcements add column related_activity_id uuid
  references public.schedule_activities(id) on delete restrict;
grant insert (related_activity_id) on public.announcements to authenticated;
create index announcements_activity on public.announcements(related_activity_id);
alter policy public_announcements on public.announcements using (
  udvab_private.is_publication_visible(publication_status,published_at,expires_at)
  and (related_event_id is null or exists (
    select from public.events e where e.id=announcements.related_event_id
    and udvab_private.is_publication_visible(e.publication_status,e.published_at,e.expires_at)))
  and (related_activity_id is null or exists (
    select from public.schedule_activities s where s.id=announcements.related_activity_id
    and udvab_private.is_publication_visible(s.publication_status,s.published_at,s.expires_at)))
);

create table udvab_private.schedule_origins (
  notice uuid primary key references public.announcements(id) on delete cascade,
  source_table text not null check (source_table in ('events','schedule_activities')),
  source_id uuid not null,
  source_version timestamptz not null,
  pristine timestamptz not null,
  original_start timestamptz, original_end timestamptz, original_venue text, original_status text,
  stale boolean not null default false
);
alter table udvab_private.schedule_origins enable row level security;
revoke all on udvab_private.schedule_origins from public, anon, authenticated;
create unique index one_current_origin on udvab_private.schedule_origins(source_table,source_id) where not stale;

create function public.update_origins() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(a.id,jsonb_build_object(
    'activity',a.related_activity_id,'source',o.source_id,'version',o.source_version,
    'stale',o.stale,'automatic',o.notice is not null)), '{}'::jsonb)
  from public.announcements a left join udvab_private.schedule_origins o on o.notice=a.id
  where udvab_private.member_role() is not null and (o.notice is not null or a.related_activity_id is not null)
$$;
revoke all on function public.update_origins() from public,anon,authenticated;
grant execute on function public.update_origins() to authenticated;

create function udvab_private.schedule_range(s timestamptz,e timestamptz)
returns text language sql stable set search_path='' as $$
  select case when s is null then 'Not confirmed' else
    to_char(s at time zone 'Asia/Kolkata','DD Mon YYYY HH12:MI AM') ||
    coalesce(' – ' || to_char(e at time zone 'Asia/Kolkata','DD Mon YYYY HH12:MI AM'),'') || ' IST' end
$$;
revoke all on function udvab_private.schedule_range(timestamptz,timestamptz) from public,anon,authenticated;

create function udvab_private.prepare_schedule_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  origin udvab_private.schedule_origins%rowtype;
  target uuid;
  stamp_time timestamptz;
  s timestamptz := old.starts_at;
  e timestamptz := old.ends_at;
  v text := old.venue;
  status_before text := old.schedule_override;
  headline text;
  summary text;
  body text;
  timing boolean;
begin
  if tg_table_schema <> 'public' or tg_table_name not in ('events','schedule_activities')
    or tg_op <> 'UPDATE' or udvab_private.member_role() is null then return new; end if;
  -- End consolidation across a visibility gap, even on publication-only edits.
  -- The source row is locked by UPDATE. Preserve all announcement versions.
  if not (udvab_private.is_publication_visible(old.publication_status,old.published_at,old.expires_at)
      and udvab_private.is_publication_visible(new.publication_status,new.published_at,new.expires_at)) then
    update udvab_private.schedule_origins set stale=true
      where source_table=tg_table_name and source_id=new.id and not stale;
    return new;
  end if;

  if (s,e,v,status_before) is not distinct from
    (new.starts_at,new.ends_at,new.venue,new.schedule_override) then return new; end if;

  -- The source UPDATE serializes generators. Lock the announcement before
  -- comparing its exact stamp so a concurrent human edit always wins.
  select * into origin from udvab_private.schedule_origins
    where source_table=tg_table_name and source_id=new.id and not stale;
  if origin.notice is not null then
    select id into target from public.announcements
      where id=origin.notice and publication_status='draft' and updated_at=origin.pristine for update;
    if target is null then
      update udvab_private.schedule_origins set stale=true where notice=origin.notice;
    else
      s:=origin.original_start; e:=origin.original_end; v:=origin.original_venue; status_before:=origin.original_status;
    end if;
  end if;
  if (s,e,v,status_before) is not distinct from
    (new.starts_at,new.ends_at,new.venue,new.schedule_override) then
    update public.announcements set publication_status='archived' where id=target;
    update udvab_private.schedule_origins set stale=true where notice=target;
    return new;
  end if;
  timing := (s,e) is distinct from (new.starts_at,new.ends_at);
  headline := case
    when new.schedule_override='cancelled' then new.title || ' Cancelled'
    when new.schedule_override='postponed' then new.title || ' Postponed'
    when status_before is not null then new.title || ' Reinstated'
    when timing then 'Schedule Update — ' || new.title
    else 'Venue Update — ' || new.title end;
  -- Stay within the editor limit even for legacy event titles.
  headline := left(headline,300);
  summary := 'Check the updated schedule for ' || left(new.title,950) || '.';
  body := concat_ws(E'\n',
    'Schedule status: ' || coalesce(new.schedule_override,'Normal'),
    case when timing or status_before is distinct from new.schedule_override then
      'Previous time: ' || udvab_private.schedule_range(s,e) end,
    case when new.schedule_override='postponed' and (new.starts_at is null or new.starts_at is not distinct from s)
      then 'Revised details will be announced later.'
      when timing and new.schedule_override is distinct from 'cancelled' then
      'Revised time: ' || udvab_private.schedule_range(new.starts_at,new.ends_at)
      when status_before is not null and new.schedule_override is null then
      'Current time: ' || udvab_private.schedule_range(new.starts_at,new.ends_at) end,
    case when v is distinct from new.venue then 'Previous venue: ' || coalesce(v,'Not confirmed') end,
    case when v is distinct from new.venue then 'Revised venue: ' || coalesce(new.venue,'Not confirmed') end,
    '',summary);
  if target is null then
    insert into public.announcements(slug,title,excerpt,content,category,related_event_id,related_activity_id)
    values ('schedule-'||gen_random_uuid(),headline,summary,body,'schedule',
      case when tg_table_name='events' then new.id end,
      case when tg_table_name='schedule_activities' then new.id end)
    returning id,updated_at into target,stamp_time;
    insert into udvab_private.schedule_origins(notice,source_table,source_id,source_version,pristine,
      original_start,original_end,original_venue,original_status)
    values(target,tg_table_name,new.id,new.updated_at,stamp_time,s,e,v,status_before);
  else
    update public.announcements set title=headline,excerpt=summary,content=body
      where id=target returning updated_at into stamp_time;
    update udvab_private.schedule_origins set pristine=stamp_time,source_version=new.updated_at where notice=target;
  end if;
  return new;
end $$;
revoke all on function udvab_private.prepare_schedule_notice() from public,anon,authenticated;
create trigger schedule_notice after update on public.events for each row execute function udvab_private.prepare_schedule_notice();
create trigger schedule_notice after update on public.schedule_activities for each row execute function udvab_private.prepare_schedule_notice();
commit;
