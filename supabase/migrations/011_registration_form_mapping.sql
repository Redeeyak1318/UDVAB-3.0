begin;
-- Requires Supabase Vault and pgcrypto. The secret is provisioned separately.
select 'extensions.hmac(bytea,bytea,text)'::regprocedure, 'vault.decrypted_secrets'::regclass;
lock table udvab_private.registration_forms in access exclusive mode;

alter table udvab_private.registration_forms
  add column revision uuid not null default gen_random_uuid(),
  add column approved_by uuid references public.admin_members(user_id),
  add column approved_at timestamptz,
  add column archived_by uuid references public.admin_members(user_id),
  add column archived_at timestamptz,
  add column changed_by uuid references public.admin_members(user_id),
  add column snapshot jsonb,
  add column fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$'),
  add column draft jsonb,
  add column validation jsonb,
  add column checked_at timestamptz,
  add column attempted_at timestamptz,
  add column failure text check (failure in ('authorization','unavailable','quota','lost','invalid','malformed','permission')),
  add column review boolean not null default true,
  add column confirmed_context jsonb,
  add column version_no integer not null default 0 check(version_no>=0),
  add constraint form_lifecycle check (
    (archived_at is null)=(archived_by is null) and (approved_at is null)=(approved_by is null)
    and (not active or archived_at is null)
    and (approved_at is null or (snapshot is not null and fingerprint is not null and checked_at is not null))),
  add constraint form_documents check (
    jsonb_typeof(snapshot)='object' and jsonb_typeof(draft)='object' and jsonb_typeof(validation)='object');

-- Immutable source of truth. registration_fields remains the current confirmed projection.
create table udvab_private.registration_mapping_versions (
  connection_id uuid not null references udvab_private.registration_forms(id) on delete restrict,
  version_no integer not null check(version_no>0),
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
  fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
  mapping jsonb not null check(jsonb_typeof(mapping->'fields')='array' and mapping ? 'fields'),
  context jsonb not null check(jsonb_typeof(context)='object'),
  confirmed_by uuid not null references public.admin_members(user_id),
  confirmed_at timestamptz not null default clock_timestamp(),
  primary key(connection_id,version_no)
);
alter table udvab_private.registration_mapping_versions enable row level security;
revoke all on udvab_private.registration_mapping_versions from public,anon,authenticated,service_role;

create function udvab_private.protect_form_history() returns trigger
language plpgsql set search_path='' as $$
begin
  raise exception 'Immutable form history' using errcode='42501';
end $$;
create trigger preserve_versions before update or delete on udvab_private.registration_mapping_versions
for each row execute function udvab_private.protect_form_history();
create trigger preserve_source before delete or update of id,event_id,form_id on udvab_private.registration_forms
for each row execute function udvab_private.protect_form_history();

-- Replacement archives the previous source under the event lock before writing the URL.
-- No request-controlled bypass flag. Ordinary edits can keep the same URL.
create function udvab_private.protect_form_url() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.registration_url is distinct from old.registration_url and exists(
    select from udvab_private.registration_forms where event_id=old.id and active
  ) then raise exception 'Manage this URL through form mapping' using errcode='42501'; end if;
  return new;
end $$;
create trigger protect_form_url before update on public.events
for each row execute function udvab_private.protect_form_url();

create function udvab_private.form_context(e public.events,s udvab_private.registration_settings)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('format',e.participation_type,'min',e.minimum_team_size,'max',e.maximum_team_size,
    'policy',s.revision,'compatible',s.event_id is not null and s.payment<>'pending'
      and udvab_private.policy_matches(s,e),'fee',e.registration_fee,'basis',e.fee_basis)
$$;

create function udvab_private.form_revision(target uuid) returns text
language sql stable set search_path='' as $$
  select md5(jsonb_build_array(e.id,extract(epoch from e.updated_at),s.revision,
    (select jsonb_agg(f.revision order by f.id) from udvab_private.registration_forms f where f.event_id=e.id))::text)
  from public.events e left join udvab_private.registration_settings s on s.event_id=e.id where e.id=target
$$;

-- Editors already have editor_form access. Only disclose whether the URL is locked.
create function public.form_link_locked(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select udvab_private.member_role() is not null and exists(
    select from udvab_private.registration_forms where event_id=target and active)
$$;

create function public.form_directory() returns jsonb
language sql stable security definer set search_path='' as $$
  with allowed as (
    select e.id,udvab_private.form_context(e,s) as context
    from public.events e left join udvab_private.registration_settings s on s.event_id=e.id
    where udvab_private.registration_allowed('manage_forms',e.id)
  )
  select coalesce(jsonb_object_agg(a.id,case
    when f.id is null then 'Disconnected'
    when f.failure='lost' then 'Access lost'
    when f.failure='authorization' then 'Authorization required'
    when f.failure is not null then 'Verification unavailable'
    when f.version_no=0 then 'Awaiting mapping'
    when f.review or f.confirmed_context is distinct from a.context then 'Review required'
    when not f.active then 'Awaiting activation'
    else 'Ready to sync' end ||
    case when f.id is null or f.failure is not null then ''
      else
        case when f.snapshot->>'published'='false' then ' · Unpublished'
             when f.snapshot->>'published' is null then ' · Publication unverified' else '' end ||
        case when f.snapshot->>'accepting'='false' then ' · Google is not accepting responses'
             when f.snapshot->>'accepting' is null then ' · Acceptance unverified' else '' end
    end),'{}'::jsonb)
  from allowed a left join lateral (
    select * from udvab_private.registration_forms r where r.event_id=a.id
      and r.approved_at is not null and r.archived_at is null order by r.active desc,r.updated_at desc limit 1
  ) f on true
$$;

create function public.form_workspace(target uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare own boolean:=udvab_private.member_role()='owner';
begin
  if not udvab_private.registration_allowed('manage_forms',target) then raise insufficient_privilege; end if;
  return (select jsonb_build_object('id',e.id,'title',e.title,'owner',own,'url',e.registration_url,
    'policyAccess',udvab_private.registration_allowed('manage_policy',target),
    'context',udvab_private.form_context(e,s),'revision',udvab_private.form_revision(target),
    'automaticRisk',e.registration_url is null and e.registration_status_override is null
       and e.registration_opens_at is not null and e.registration_deadline is not null,
    'forms',coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'formId',f.form_id,'active',f.active,'archived',f.archived_at,'snapshot',f.snapshot,
      'draft',f.draft,'validation',f.validation,'fingerprint',f.fingerprint,'review',f.review,
      'checked',f.checked_at,'attempted',f.attempted_at,'failure',f.failure,
      'context',f.confirmed_context,'versions',coalesce((
        select jsonb_agg(jsonb_build_object('number',v.version_no,'date',v.confirmed_at,
          'mapping',v.mapping,'snapshot',v.snapshot,'context',v.context) order by v.version_no desc)
        from udvab_private.registration_mapping_versions v where v.connection_id=f.id
      ),'[]'::jsonb)) order by f.active desc,f.updated_at desc)
      from udvab_private.registration_forms f where f.event_id=e.id and f.approved_at is not null
        and (own or f.archived_at is null)),'[]'::jsonb))
    from public.events e left join udvab_private.registration_settings s on s.event_id=e.id where e.id=target);
end $$;

-- Sign the exact UTF-8 envelope. No actor, grant, or trusted Google result comes from browser input.
create function public.apply_form_change(envelope text, signature text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  secret text;
  msg jsonb;
  target uuid;
  op text;
  source text;
  e public.events%rowtype;
  f udvab_private.registration_forms%rowtype;
  prior uuid;
  ctx jsonb;
  snap jsonb;
  mapping jsonb;
  action_name text;
  material boolean;
  responder text;
  stamp timestamptz;
begin
  if auth.uid() is null or octet_length(envelope)>2000000 or signature is null
    or signature !~ '^[0-9a-f]{64}$' then raise insufficient_privilege; end if;
  if has_column_privilege('anon','vault.decrypted_secrets','decrypted_secret','SELECT') or
     has_column_privilege('authenticated','vault.decrypted_secrets','decrypted_secret','SELECT')
    then raise insufficient_privilege; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='udvab_form_signing_key';
  if secret is null or secret !~ '^[0-9a-f]{64}$' or envelope is null or
     sha256(decode(signature,'hex')) is distinct from
     sha256(extensions.hmac(convert_to(envelope,'UTF8'),convert_to(secret,'UTF8'),'sha256'))
    then raise insufficient_privilege; end if;
  msg:=envelope::jsonb;
  actor:=udvab_private.authorize_management(null,false);
  target:=(msg->>'event')::uuid;
  op:=msg->>'op';
  source:=msg->>'source';
  if msg->>'actor' is distinct from actor::text or
     not udvab_private.registration_allowed('manage_forms',target) or
     op is null or op not in ('approve','draft','refresh','confirm','activate','archive','failure') or
     (op in ('approve','activate','archive') and udvab_private.member_role() is distinct from 'owner')
    then raise insufficient_privilege; end if;
  select * into strict e from public.events where id=target for update;
  stamp:=clock_timestamp();
  if not coalesce((msg->>'expires')::bigint between extract(epoch from stamp) and extract(epoch from stamp)+90,false)
    or msg->>'revision' is distinct from udvab_private.form_revision(target)
    then raise exception 'Reload form' using errcode='40001'; end if;
  select udvab_private.form_context(ev,s) into ctx from public.events ev
    left join udvab_private.registration_settings s on s.event_id=ev.id where ev.id=target;
  select * into f from udvab_private.registration_forms where form_id=source for update;
  if f.id is not null and f.event_id<>target then raise exception 'Source already assigned' using errcode='23505'; end if;
  if op='approve' then
    if f.id is null then
      insert into udvab_private.registration_forms(event_id,form_id,created_by)
        values(target,source,actor) returning * into f;
      action_name:='create_approve';
    elsif f.archived_at is not null then action_name:='restore_approve';
    else raise exception 'Already linked' using errcode='23505'; end if;
    f.approved_by:=actor;
    f.approved_at:=stamp;
    f.archived_at:=null;
    f.archived_by:=null;
    f.review:=true;
  elsif f.id is null or f.archived_at is not null or f.approved_at is null then raise insufficient_privilege;
  end if;
  action_name:=coalesce(action_name,op);
  mapping:=msg->'mapping';
  if op='archive' then
    f.active:=false;
    f.archived_at:=stamp;
    f.archived_by:=actor;
  elsif op='draft' then
    f.draft:=mapping;
  elsif op='failure' then
    f.failure:=msg->>'failure';
    f.attempted_at:=stamp;
  else
    snap:=msg->'snapshot';
    responder:=snap->>'uri';
    if snap->>'id' is distinct from source or not coalesce(udvab_private.form_url(responder),false)
      then raise exception 'Invalid source'; end if;
    material:=coalesce((msg->>'material')::boolean,true);
    f.snapshot:=snap;
    f.fingerprint:=msg->>'fingerprint';
    f.validation:=msg->'validation';
    f.checked_at:=stamp;
    f.attempted_at:=stamp;
    f.failure:=null;
    f.review:=f.review or material or f.confirmed_context is distinct from ctx;
    if material and op='refresh' then action_name:='structure_review'; end if;
    if op in ('confirm','activate') then
      if snap->>'email' is distinct from 'VERIFIED' or ctx->>'compatible' is distinct from 'true'
        or msg#>'{validation,errors}' is distinct from '[]'::jsonb
        or (f.active and op='confirm' and responder is distinct from e.registration_url)
        then raise exception 'Review configuration'; end if;
      if op='activate' then
        if responder is distinct from e.registration_url and (msg->>'replace' is distinct from 'true'
          or (e.registration_url is null and e.registration_status_override is null and
            e.registration_opens_at is not null and e.registration_deadline is not null))
          then raise exception 'Review public URL'; end if;
        select id into prior from udvab_private.registration_forms where event_id=target and active;
        if prior is not null and prior<>f.id then
          update udvab_private.registration_forms set active=false,archived_at=stamp,archived_by=actor,
            changed_by=actor,updated_at=stamp,revision=gen_random_uuid() where id=prior;
          action_name:='replace';
        elsif prior=f.id then
          update udvab_private.registration_forms set active=false where id=prior;
        end if;
        if responder is distinct from e.registration_url then
          update public.events set registration_url=responder where id=target;
        end if;
        f.active:=true;
      end if;
      f.version_no:=f.version_no+1;
      f.confirmed_context:=ctx;
      f.verified_collection:=true;
      f.review:=false;
      f.draft:=null;
      insert into udvab_private.registration_mapping_versions
        (connection_id,version_no,snapshot,fingerprint,mapping,context,confirmed_by)
        values(f.id,f.version_no,snap,f.fingerprint,mapping,ctx,actor);
      delete from udvab_private.registration_fields where connection_id=f.id;
      insert into udvab_private.registration_fields(connection_id,question_id,field_key,required,updated_by)
        select f.id,x.id,x.field,x.required,actor from jsonb_to_recordset(mapping->'fields')
          as x(id text,field text,required boolean) where x.field not in ('','ignore');
    end if;
  end if;
  update udvab_private.registration_forms set active=f.active,verified_collection=f.verified_collection,
    approved_by=f.approved_by,approved_at=f.approved_at,archived_by=f.archived_by,archived_at=f.archived_at,
    changed_by=actor,updated_at=stamp,revision=gen_random_uuid(),snapshot=f.snapshot,fingerprint=f.fingerprint,
    draft=f.draft,validation=f.validation,checked_at=f.checked_at,attempted_at=f.attempted_at,
    failure=f.failure,review=f.review,confirmed_context=f.confirmed_context,version_no=f.version_no where id=f.id;
  insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor,'registration_forms.'||action_name,'registration_forms',f.id,
      jsonb_build_object('event',target,'version',f.version_no,'previous',prior,'review',f.review));
  -- Compute after all writes while the event and management locks are still held.
  return jsonb_build_object('id',f.id,'revision',udvab_private.form_revision(target));
end $$;

revoke all on function udvab_private.form_revision(uuid),
  udvab_private.form_context(public.events,udvab_private.registration_settings),
  udvab_private.protect_form_history(),udvab_private.protect_form_url(),
  public.form_link_locked(uuid),public.form_directory(),public.form_workspace(uuid),public.apply_form_change(text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.form_link_locked(uuid),public.form_directory(),public.form_workspace(uuid),
  public.apply_form_change(text,text) to authenticated;
commit;
