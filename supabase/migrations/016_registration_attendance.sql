begin;
-- A provider slot can be overwritten in place by 013. Bind each visit to
-- the occupant at the time, never to the position in a team.
alter table udvab_private.registration_members
  add column occupant uuid not null default gen_random_uuid(),
  add unique(id,registration_id);

create table udvab_private.entry_passes(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null, registration_id uuid not null, person uuid not null, occupant uuid not null,
 foreign key(registration_id,event_id) references udvab_private.registrations(id,event_id) on delete restrict,
 foreign key(person,registration_id) references udvab_private.registration_members(id,registration_id) on delete restrict,
 digest text unique not null check(digest ~ '^[0-9a-f]{64}$'),
 issued_by uuid not null references public.admin_members(user_id),
 issued_at timestamptz not null default clock_timestamp(), expires timestamptz not null,
 revoked timestamptz, revoked_by uuid references public.admin_members(user_id)
);
create unique index one_entry_pass on udvab_private.entry_passes(person) where revoked is null;
create index passes_scope on udvab_private.entry_passes(event_id,registration_id) where revoked is null;
create table udvab_private.entry_visits(
 id uuid primary key, event_id uuid not null, registration_id uuid not null, person uuid not null, occupant uuid not null,
 foreign key(registration_id,event_id) references udvab_private.registrations(id,event_id) on delete restrict,
 foreign key(person,registration_id) references udvab_private.registration_members(id,registration_id) on delete restrict,
 method text not null check(method in ('manual','qr','exception')),
 actor uuid not null references public.admin_members(user_id),
 arrived timestamptz not null default clock_timestamp(),
 reason text, reversed timestamptz, reversed_by uuid references public.admin_members(user_id), correction text,
 check((reversed is null)=(reversed_by is null) and (reversed is null)=(correction is null)),
 check((method='exception')=(reason is not null))
);
create unique index one_entry_visit on udvab_private.entry_visits(event_id,person,occupant) where reversed is null;
create index visit_history on udvab_private.entry_visits(event_id,arrived desc,id);
alter table udvab_private.entry_passes enable row level security;
alter table udvab_private.entry_visits enable row level security;
revoke all on udvab_private.entry_passes,udvab_private.entry_visits from public,anon,authenticated,service_role;

create function udvab_private.retire_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare
 prior_name text; next_name text; prior_email text; next_email text;
 prior_phone text; next_phone text; moved boolean:=false;
begin
 if tg_table_name='registration_members' then
   if old.registration_id<>new.registration_id then raise exception 'Membership reassignment prohibited'; end if;
   -- 012 omits phone. 014 rebuilds the object even for unrelated edits.
   -- Compare identity evidence, never the serialization of contact details.
   prior_name:=nullif(lower(btrim(old.unverified_details->>'name')),'');
   next_name:=nullif(lower(btrim(new.unverified_details->>'name')),'');
   prior_email:=nullif(lower(btrim(old.unverified_details->>'email')),'');
   next_email:=nullif(lower(btrim(new.unverified_details->>'email')),'');
   prior_phone:=nullif(regexp_replace(old.unverified_details->>'phone','[^0-9]','','g'),'');
   next_phone:=nullif(regexp_replace(new.unverified_details->>'phone','[^0-9]','','g'),'');
   -- For same-name teammates, compare with the pre-edit roster. The slot
   -- upserts run before change_record writes the new registration document.
   if old.account_id is null and old.member_role='member' and
      (prior_email,prior_phone) is distinct from (next_email,next_phone) then
     select exists(
       select from udvab_private.registrations r
       cross join lateral jsonb_array_elements(coalesce(r.managed,r.imported)->'members') peer
       where r.id=old.registration_id and peer->>'slot'<>old.provider_slot::text
         and lower(btrim(peer->>'name'))=next_name
         and ((prior_email is distinct from next_email and nullif(lower(btrim(peer->>'email')),'') is not distinct from next_email)
           or (prior_phone is distinct from next_phone and nullif(regexp_replace(peer->>'phone','[^0-9]','','g'),'') is not distinct from next_phone))
     ) into moved;
   end if;
   if old.member_role<>new.member_role or (old.membership='removed' and new.membership<>'removed') or
      old.provider_slot is distinct from new.provider_slot or
      (old.account_id is not null and old.account_id is distinct from new.account_id) or
      (old.verified_email is not null and old.verified_email is distinct from new.verified_email) or
      (old.account_id is null and (prior_name is distinct from next_name or moved or
        (prior_email<>next_email and prior_phone<>next_phone)))
      then new.occupant:=gen_random_uuid(); end if;
   if (old.occupant,old.membership,old.account_id,old.verified_email,old.identity_source,old.confirmed_at,old.anonymized_at)
      is not distinct from
      (new.occupant,new.membership,new.account_id,new.verified_email,new.identity_source,new.confirmed_at,new.anonymized_at)
      then return new; end if;
   update udvab_private.entry_passes set revoked=clock_timestamp() where person=old.id and revoked is null;
 elsif tg_table_name='registrations' then
   -- Allow only bookkeeping and department-only edits. Any subsequent
   -- reconsideration that changes approval/allocation still retires passes.
   if (to_jsonb(old)-array['updated_at','record_revision','managed']) =
      (to_jsonb(new)-array['updated_at','record_revision','managed'])
      and (coalesce(old.managed,old.imported)#-'{fields,department}') is not distinct from
          (coalesce(new.managed,new.imported)#-'{fields,department}')
      then return new; end if;
   update udvab_private.entry_passes set revoked=clock_timestamp() where registration_id=old.id and revoked is null;
 elsif tg_table_name='events' then
   update udvab_private.entry_passes set revoked=clock_timestamp() where event_id=old.id and revoked is null;
 else
   update udvab_private.entry_passes set revoked=clock_timestamp() where event_id=old.event_id and revoked is null;
 end if;
 return new;
end $$;
create trigger retire_member before update on udvab_private.registration_members for each row
 when (old.* is distinct from new.*) execute function udvab_private.retire_entry();
create trigger retire_registration after update on udvab_private.registrations for each row
 execute function udvab_private.retire_entry();
create trigger retire_policy after update or delete on udvab_private.registration_settings for each row
 execute function udvab_private.retire_entry();
create trigger retire_event after update of schedule_override,registration_status_override,ends_at,registration_fee,fee_basis,
 participation_type,minimum_team_size,maximum_team_size on public.events for each row
 when ((old.schedule_override,old.registration_status_override,old.ends_at,old.registration_fee,old.fee_basis,old.participation_type,old.minimum_team_size,old.maximum_team_size)
 is distinct from (new.schedule_override,new.registration_status_override,new.ends_at,new.registration_fee,new.fee_basis,new.participation_type,new.minimum_team_size,new.maximum_team_size))
 execute function udvab_private.retire_entry();

create function public.attendance_access() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(id,jsonb_build_object('owner',udvab_private.member_role()='owner',
 'directory',udvab_private.registration_allowed('view_records',id),
 'download',udvab_private.registration_allowed('view_records',id) and udvab_private.registration_allowed('export_records',id))),'{}')
 from public.events where udvab_private.registration_allowed('attendance',id)
$$;

create function udvab_private.entry_rows(target uuid, subject uuid default null)
returns setof jsonb language sql stable set search_path='' as $$
 with base as materialized (
 select r.id,r.record_revision,r.entry_type,coalesce(r.managed,r.imported) doc,
 udvab_private.decision_facts(r,e,s) facts,r.approval_state,r.duplicate_state,r.allocation,e.ends_at,e.schedule_override
 from udvab_private.registrations r join public.events e on e.id=r.event_id
 left join udvab_private.registration_settings s on s.event_id=e.id
 where r.event_id=target and udvab_private.record_visible(r)
 and (subject is null or exists(select from udvab_private.registration_members x where x.registration_id=r.id and x.id=subject))
 ), people as (
 select b.*,m.id person,m.occupant,m.member_role,m.provider_slot,m.unverified_details,
 coalesce(m.membership='confirmed' and m.confirmed_at is not null and m.account_id is not null
 and m.identity_source='google_signin' and m.verified_email=udvab_private.google_email(m.account_id),false) proven,
 m.membership='pending' and m.account_id is null and m.confirmed_at is null as pending,
 case when b.approval_state<>'approved' then 'Approval required'
 when b.allocation<>'allocated' then 'No allocated place'
 when (b.entry_type='individual' and m.member_role<>'individual') or
      (b.entry_type='team' and m.member_role<>case when m.provider_slot=0 then 'leader' else 'member' end)
      then 'Membership review'
 when b.duplicate_state<>'cleared' then 'Duplicate review required'
 when b.schedule_override='postponed' then 'Postponed'
 when b.ends_at<=statement_timestamp() then 'Event ended'
 when facts->'blocks' ? 'event_cancelled' then 'Event cancelled'
 when facts->'blocks' ? 'withdrawal_requested' or facts->'blocks' ? 'withdrawal_withdrawn' then 'Withdrawal'
 when facts->'blocks' ? 'provider_review' or facts->'blocks' ? 'correction_requested' then 'Correction review'
 when (facts->>'eligible')::boolean is not true then 'Registration review required'
 when (facts->>'pay') not in ('verified','not_required') or facts->>'pay' is null then 'Payment required'
 end blocker
 from base b join udvab_private.registration_members m on m.registration_id=b.id
 where m.membership<>'removed' and (subject is null or m.id=subject)
 )
 select jsonb_build_object('person',p.person,'occupant',p.occupant,'reference',p.id,'revision',p.record_revision,
 'participant',coalesce(nullif(p.unverified_details->>'name',''),case when p.provider_slot=0 then p.doc#>>'{fields,full_name,0}' else p.doc->'members'->(p.provider_slot-1)->>'name' end,'Unnamed participant'),
 'team',p.doc#>>'{fields,team_name,0}','role',p.member_role,
 'eligibility',coalesce(p.blocker,case when proven then 'Eligible' when pending then 'Identity unconfirmed' else 'Membership review' end),
 'exception',p.blocker is null and pending and nullif(btrim(coalesce(p.unverified_details->>'name',case when p.provider_slot=0 then p.doc#>>'{fields,full_name,0}' else p.doc->'members'->(p.provider_slot-1)->>'name' end)),'') is not null,'visit',v.id,'method',v.method,'arrival',v.arrived,
 'pass',q.id,'expired',q.expires<=statement_timestamp(),'expires',q.expires,'reversed',exists(select from udvab_private.entry_visits h where h.event_id=target and h.person=p.person and h.occupant=p.occupant and h.reversed is not null))
 from people p left join udvab_private.entry_visits v on v.event_id=target and v.person=p.person and v.occupant=p.occupant and v.reversed is null
 left join udvab_private.entry_passes q on q.person=p.person and q.occupant=p.occupant and q.revoked is null
$$;

create function public.entry_action(target uuid, cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id_v uuid:=udvab_private.authorize_management(null,false);
 boss boolean:=udvab_private.member_role()='owner';
 op text:=cmd->>'op'; who uuid; subject uuid; req uuid;
 passrow udvab_private.entry_passes%rowtype; item jsonb; ev public.events%rowtype;
 at_time timestamptz; why text:=cmd->>'reason'; outcome text; visit_id uuid; credential text;
begin
 if not udvab_private.registration_allowed('attendance',target) or op is null
 or op not in ('qr','manual','exception','reverse','issue','revoke')
 or (op not in ('qr','manual') and boss is not true) then raise insufficient_privilege; end if;
 select * into strict ev from public.events where id=target for update;
 perform 1 from udvab_private.registration_settings where event_id=target for share;
 if op='qr' then
   select * into passrow from udvab_private.entry_passes where digest=cmd->>'digest';
   if not found then return '{"status":"invalid"}'; end if;
   if passrow.event_id<>target then return '{"status":"wrong"}'; end if;
   who:=passrow.person;
 else who:=(cmd->>'person')::uuid;
 end if;
 select r.id into subject from udvab_private.registrations r join udvab_private.registration_members m on m.registration_id=r.id
 where r.event_id=target and m.id=who for update of r;
 if not found then return '{"status":"invalid"}'; end if;
 perform 1 from udvab_private.registration_members where registration_id=subject order by id for update;
 if op='qr' then
   select * into strict passrow from udvab_private.entry_passes where digest=cmd->>'digest' for update;
   if passrow.revoked is not null then return '{"status":"revoked"}'; end if;
   if passrow.expires<=clock_timestamp() then return '{"status":"expired"}'; end if;
 end if;
 select x into item from udvab_private.entry_rows(target,who) x;
 if item is null then return '{"status":"ineligible"}'; end if;
 if op='qr' then
   if item->>'pass' is distinct from passrow.id::text then return '{"status":"revoked"}'; end if;
 elsif item->>'occupant' is distinct from cmd->>'occupant' or
    (item->>'revision' is distinct from cmd->>'revision' and
      (op not in ('manual','exception') or item->>'visit' is null))
 then return '{"status":"stale"}'; end if;
 at_time:=clock_timestamp();
 if op='reverse' then
   if why is null or why not in ('wrong_person','accidental','duplicate_entry') or cmd->>'confirmed' is distinct from 'true'
     or item->>'visit' is null or item->>'visit' is distinct from cmd->>'visit' then return '{"status":"stale"}'; end if;
   update udvab_private.entry_visits set reversed=at_time,reversed_by=actor_id_v,correction=why
    where id=(item->>'visit')::uuid and event_id=target and person=who and reversed is null;
   if not found then return '{"status":"stale"}'; end if;
   outcome:='reversed';
 elsif op in ('issue','revoke') then
   if item->>'pass' is distinct from cmd->>'pass' then return '{"status":"stale"}'; end if;
   if op='issue' and (item->>'eligibility' is distinct from 'Eligible' or ev.ends_at<=at_time) then return '{"status":"ineligible"}'; end if;
   update udvab_private.entry_passes set revoked=at_time,revoked_by=actor_id_v where person=who and revoked is null;
   if op='issue' then
     credential:='UDV1.'||encode(extensions.gen_random_bytes(32),'hex');
     at_time:=least(ev.ends_at,at_time+interval '24 hours');
     insert into udvab_private.entry_passes(event_id,registration_id,person,occupant,digest,issued_by,expires)
       values(target,subject,who,(item->>'occupant')::uuid,encode(sha256(convert_to(credential,'UTF8')),'hex'),actor_id_v,at_time);
     outcome:='issued';
   else outcome:='retired'; end if;
 else
   if op='exception' then
     if item->>'exception' is distinct from 'true' or why is null or why not in ('physical_id','institution_id')
       or cmd->>'inspected' is distinct from 'true' or cmd->>'confirmed' is distinct from 'true'
       then return '{"status":"ineligible"}'; end if;
   elsif item->>'eligibility' is distinct from 'Eligible' then return '{"status":"ineligible"}';
   end if;
   if op='qr' and passrow.expires<=at_time then return '{"status":"expired"}'; end if;
   if ev.ends_at<=at_time then return '{"status":"ineligible"}'; end if;
   if item->>'visit' is not null then return jsonb_build_object('status','already','time',item->>'arrival'); end if;
   req:=(cmd->>'request')::uuid;
   if req is null or (op<>'qr' and cmd->>'confirmed' is distinct from 'true') then return '{"status":"invalid"}'; end if;
   insert into udvab_private.entry_visits(id,event_id,registration_id,person,occupant,method,actor,arrived,reason)
    values(req,target,subject,who,(item->>'occupant')::uuid,op,actor_id_v,at_time,case when op='exception' then why end)
    on conflict do nothing returning id into visit_id;
   if visit_id is null then return '{"status":"stale"}'; end if;
   outcome:='checked';
 end if;
 insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
 values(actor_id_v,'attendance.'||op,'events',target,jsonb_build_object('outcome',outcome));
 return jsonb_build_object('status',outcome,'time',at_time,'credential',credential);
end $$;

create function public.entry_workspace(target uuid, opts jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 directory boolean:=udvab_private.registration_allowed('view_records',target);
 actor_v uuid; ev public.events%rowtype; result jsonb; rows_v jsonb; n integer; weight bigint;
 term text:=lower(btrim(coalesce(opts->>'search',''))); page_no int:=greatest(1,least(1000000,coalesce((opts->>'page')::int,1)));
 mode text:=coalesce(opts->>'mode','list'); cols text[]; stamp text;
begin
 if not udvab_private.registration_allowed('attendance',target) or mode not in ('list','history','export')
   or (not directory and mode<>'list') then raise insufficient_privilege; end if;
 if mode='export' then
   actor_v:=udvab_private.authorize_management(null,false);
   if not (udvab_private.registration_allowed('view_records',target) and udvab_private.registration_allowed('attendance',target)
     and udvab_private.registration_allowed('export_records',target)) then raise insufficient_privilege; end if;
   select array_agg(distinct c order by c) into cols from jsonb_array_elements_text(opts->'columns') c;
   if cols is null or not cols <@ array['event','reference','team','participant','role','eligibility','attendance','arrival','method','reversed']
     then raise invalid_parameter_value; end if;
   perform 1 from public.events where id=target for share;
 end if;
 select * into strict ev from public.events where id=target;
 if mode='export' then
   with projected as (
    select x->>'person' key_v,(select jsonb_object_agg(k,v) from jsonb_each(x||jsonb_build_object(
     'event',ev.title,'attendance',case when x->>'visit' is null then 'Absent' else 'Checked in' end)) j(k,v) where k=any(cols)) payload
    from udvab_private.entry_rows(target) x
   ), stats as (select count(*) qty,sum(octet_length(payload::text)) bytes from projected)
   select qty,bytes,case when qty<=2000 and coalesce(bytes,0)<=4000000 then
    coalesce((select jsonb_agg(payload order by key_v) from projected),'[]') end into n,weight,rows_v from stats;
   if rows_v is null then return '{"status":"limited"}'; end if;
   stamp:=encode(sha256(convert_to(jsonb_build_array(actor_v,target,cols,rows_v)::text,'UTF8')),'hex');
   if opts->>'snapshot' is null then return jsonb_build_object('snapshot',stamp,'count',n); end if;
   if stamp<>opts->>'snapshot' then return '{"status":"stale"}'; end if;
   insert into public.audit_logs(actor_id,action,target_table,target_id,changes)
    values(actor_v,'registration_export.generated','events',target,jsonb_build_object('mode','attendance','columns',cols,'rows',n));
   return jsonb_build_object('rows',rows_v);
 end if;
 if mode='history' then
   select jsonb_build_object('rows',coalesce(jsonb_agg(t),'[]')) into result from (
    select case when v.occupant=m.occupant and m.membership<>'removed' then
     coalesce(m.unverified_details->>'name',case when m.provider_slot=0 then coalesce(r.managed,r.imported)#>>'{fields,full_name,0}' end) end as participant,
     v.arrived,v.method,v.reason,v.reversed,v.correction,v.registration_id as reference,
     (v.occupant<>m.occupant or m.membership='removed') as former,m.member_role as role
    from udvab_private.entry_visits v join udvab_private.registrations r on r.id=v.registration_id
    join udvab_private.registration_members m on m.id=v.person
    where v.event_id=target and udvab_private.record_visible(r) order by v.arrived desc,v.id limit 25 offset (page_no-1)*25
   ) t;
   return result;
 end if;
 with people as materialized (select x, x->>'visit' is not null present,x->>'eligibility'='Eligible' eligible,
   count(*) over(partition by x->>'reference') size,
   count(x->>'visit') over(partition by x->>'reference') here
   from udvab_private.entry_rows(target) x),
 matches as (
   select case when directory then x||jsonb_build_object('size',size,'here',here)
     else (x-array['reference','pass','expired','expires','exception','method','reversed','visit'])
       || jsonb_build_object('eligibility',case when eligible then 'Eligible' else 'Organizer review required' end,
          'visit',case when present then 'present' end) end row_v,
     x->>'person' person,lower(x->>'participant') name_v,x->>'team' team_v
   from people where (directory or length(term)>=2)
    and strpos(lower(concat_ws(' ',x->>'participant',x->>'team',case when directory then x->>'reference' end)),term)>0
    and case opts->>'status' when 'present' then present when 'absent' then not present else true end
    and case opts->>'eligible' when 'yes' then eligible when 'no' then not eligible else true end
    and case opts->>'group' when 'team' then x->>'role'<>'individual' when 'solo' then x->>'role'='individual' else true end
 ), subset as (select * from matches order by case when opts->>'sort'='team' then team_v end,name_v,person limit 25 offset (page_no-1)*25)
 select jsonb_build_object('event',ev.title,'start',ev.starts_at,'venue',ev.venue,
 'total',count(*),'entries',count(distinct x->>'reference'),'eligible',count(*) filter(where eligible),
 'checked',count(*) filter(where present),'remaining',count(*) filter(where eligible and not present),
 'attention',count(*) filter(where not eligible),'last',max((x->>'arrival')::timestamptz),
 'matches',(select count(*) from matches),'rows',coalesce((select jsonb_agg(row_v order by case when opts->>'sort'='team' then team_v end,name_v,person) from subset),'[]'))
 into result from people;
 return result;
end $$;

revoke all on function udvab_private.retire_entry(),udvab_private.entry_rows(uuid,uuid),
 public.attendance_access(),public.entry_action(uuid,jsonb),public.entry_workspace(uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.attendance_access(),public.entry_action(uuid,jsonb),public.entry_workspace(uuid,jsonb) to authenticated;
commit;
