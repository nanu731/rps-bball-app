-- Counts supplied after a drill have a known location, but no individual shot times or sequence.
begin;
create table public.web_practice_shooting_tallies (
 team_id uuid not null, session_id uuid not null, occurrence_id uuid not null,
 hoop text not null, player_id uuid not null, spot text not null,
 makes integer not null check(makes between 0 and 9999),
 misses integer not null check(misses between 0 and 9999),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by uuid references auth.users(id),
 source text not null check(source in ('owner','maintenance')),
 check ((recorded_by is null)=(source='maintenance')),
 check (makes+misses>0),
 check (spot in ('Left corner three','Left wing three','Top of key three','Right wing three','Right corner three')),
 primary key(team_id,session_id,hoop,player_id,spot),
 foreign key(team_id,session_id) references public.web_sessions(team_id,id),
 foreign key(team_id,player_id) references public.roster_entries(team_id,id)
);
alter table public.web_practice_shooting_tallies enable row level security;
revoke all on public.web_practice_shooting_tallies from public,anon,authenticated;
grant select(team_id,session_id,occurrence_id,hoop,player_id,spot,makes,misses) on public.web_practice_shooting_tallies to authenticated;
create policy practice_tallies_accepted on public.web_practice_shooting_tallies for select to authenticated using (
 team_private.can_read(team_id) and exists(select 1 from public.web_sessions s
 where s.id=web_practice_shooting_tallies.session_id and s.team_id=web_practice_shooting_tallies.team_id
   and s.kind='practice' and s.practice_ended_at is not null and s.accepted_snapshot_id is not null)
);

create function team_private.web_append_practice_tallies(t uuid,sid uuid,k text,rows jsonb,author uuid)
returns integer language plpgsql set search_path=pg_catalog as $$
declare
 doc jsonb; occurrence uuid; added integer:=0; affected integer; item jsonb; pid uuid; m integer; x integer; location text;
begin
 if jsonb_typeof(rows) is distinct from 'array' then raise exception 'Expected location tallies' using errcode='22023'; end if;
 if jsonb_array_length(rows) not between 1 and 100 or not team_private.web_spot_valid_key(k)
  or split_part(k,' / ',3) not in ('25','25v2') then
  raise exception 'Choose one 25 minute shooting hoop' using errcode='22023'; end if;
 occurrence:=substring(split_part(k,' / ',2) from 7)::uuid;
 select sn.document->'session' into doc from public.web_sessions s join public.web_session_snapshots sn on sn.id=s.accepted_snapshot_id
 where s.id=sid and s.team_id=t and s.kind='practice' and s.practice_ended_at is not null
   and s.current_snapshot_id=s.accepted_snapshot_id for update of s;
 if doc is null or not exists(select 1 from jsonb_array_elements(doc->'plan') p
  where p->>'id'=occurrence::text and p#>>'{template,id}'='92b0e320-f0e6-44c9-bd56-f9b5e27daa07'
  and p#>>'{template,version}'=case split_part(k,' / ',3) when '25' then '1' else '2' end) then
  raise exception 'Choose a saved hoop from an ended practice' using errcode='PT409'; end if;
 for item in select value from jsonb_array_elements(rows) loop
  perform team_private.web_keys(item,array['player_id','spot','makes','misses']);
  perform team_private.web_require(item,array['player_id','spot','makes','misses']);
  if jsonb_typeof(item->'makes') is distinct from 'number' or jsonb_typeof(item->'misses') is distinct from 'number'
    or (item->>'makes') !~ '^[0-9]{1,4}$' or (item->>'misses') !~ '^[0-9]{1,4}$' then
    raise exception 'Enter whole-number makes and misses' using errcode='22023'; end if;
  pid:=(item->>'player_id')::uuid; location:=item->>'spot'; m:=(item->>'makes')::integer; x:=(item->>'misses')::integer;
  if not exists(select 1 from jsonb_array_elements(doc->'observations') o where team_private.web_spot_kind(o)=1
    and o->>'note'=k and o->>'playerID'=pid::text and not coalesce((o->>'withdrawn')::boolean,false)
    and not exists (select 1 from jsonb_array_elements(doc->'observations') later where later->>'supersedes'=o->>'id')) then
    raise exception 'Player was not assigned to this hoop' using errcode='22023'; end if;
  insert into public.web_practice_shooting_tallies(team_id,session_id,occurrence_id,hoop,player_id,spot,makes,misses,recorded_by,source)
  values(t,sid,occurrence,k,pid,location,m,x,author,case when author is null then 'maintenance' else 'owner' end)
  on conflict do nothing;
  get diagnostics affected = row_count;
  if affected=0 and not exists(select 1 from public.web_practice_shooting_tallies r where
    r.team_id=t and r.session_id=sid and r.hoop=k and r.player_id=pid and r.spot=location and r.makes=m and r.misses=x) then
    raise exception 'A different tally already exists for this player and location' using errcode='PT409'; end if;
  added:=added+affected;
 end loop;
 return added;
end $$;
revoke all on function team_private.web_append_practice_tallies(uuid,uuid,text,jsonb,uuid) from public,anon,authenticated;

create function public.web_save_practice_shooting_tallies(p_team_id uuid,p_session_id uuid,p_hoop text,p_tallies jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare ar bigint; owner_id uuid; actor uuid;
begin
 select access_revision,owner_auth_uuid into ar,owner_id from public.teams where id=p_team_id for update;
 actor:=team_private.command_actor(p_team_id,ar);
 if actor is distinct from owner_id or actor is null then raise exception 'Team owner required' using errcode='42501'; end if;
 return team_private.web_append_practice_tallies(p_team_id,p_session_id,p_hoop,p_tallies,actor);
end $$;
revoke all on function public.web_save_practice_shooting_tallies(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.web_save_practice_shooting_tallies(uuid,uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
