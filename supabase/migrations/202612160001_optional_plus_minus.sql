-- The optional recorder never owns a box/chart version or a required signoff.
create table team_private.plus_minus (
  game_id uuid primary key references public.games(id) on delete cascade,
  recorder uuid references auth.users(id) on delete set null,
  revision bigint not null default 0,
  score jsonb not null default '[0,0]',
  delayed_zero jsonb not null default '{}',
  pending_attribution jsonb not null default '[]',
  play_indexes jsonb not null default '{}',
  plays jsonb not null default '[]',
  runs jsonb not null default '[]',
  finished boolean not null default false
);
revoke all on team_private.plus_minus from public, anon, authenticated;
alter table team_private.plus_minus enable row level security;

-- Keep the ordinary station assignments mutually exclusive for non-owners.
create function team_private.plus_minus_assignment_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if exists (select 1 from team_private.plus_minus p where p.game_id=new.id
   and p.recorder in (new.box_user_id,new.chart_user_id) and not p.finished
   and not team_private.is_owner(new.team_id,p.recorder)) then
   raise exception 'Manager has an active plus/minus assignment' using errcode='PT409';
 end if;
 return new;
end $$;
revoke all on function team_private.plus_minus_assignment_guard() from public,anon,authenticated;
create trigger plus_minus_assignment_guard before update of box_user_id,chart_user_id on public.games
 for each row execute function team_private.plus_minus_assignment_guard();

create function public.web_plus_minus(p_team_id uuid,p_game_id uuid,p_action text default 'read',
 p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 actor uuid:=team_private.member_actor(p_team_id); g public.games; r team_private.plus_minus;
 eligible boolean:=team_private.game_seat_eligible(p_team_id,actor,'box');
 owner_ok boolean:=team_private.is_owner(p_team_id,actor);
 target int; dest int; play_key text; play_index int;
 holder uuid; delta int; i int; j int; n int; points int; prev int:=-1; run jsonb;
 incoming jsonb:=p_input->'score'; next_plays jsonb; available text[]; report jsonb;
begin
 if p_action='read' then
   select * into g from public.games where team_id=p_team_id and id=p_game_id and game_roster is not null;
 else
   select * into g from public.games where team_id=p_team_id and id=p_game_id and game_roster is not null for update;
 end if;
 if not found then raise exception 'Game unavailable' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','assign','score','save','attribute') or octet_length(p_input::text)>130000 then
   raise exception 'Invalid tracking request' using errcode='22023';
 end if;
 if p_action<>'read' then
   if not eligible then raise exception 'Recorder required' using errcode='42501'; end if;
   insert into team_private.plus_minus(game_id) values(g.id) on conflict do nothing;
 end if;
 select * into r from team_private.plus_minus where game_id=g.id;
 if p_action='assign' then
   holder:=(p_input->>'user')::uuid;
   if not owner_ok and (r.recorder is not null or holder is distinct from actor) then
     raise exception 'Owner required' using errcode='42501';
   end if;
   if holder is not null and (not team_private.game_seat_eligible(p_team_id,holder,'box') or
      (holder in (g.box_user_id,g.chart_user_id) and not team_private.is_owner(p_team_id,holder))) then
     raise exception 'Choose an available manager' using errcode='42501';
   end if;
   if r.finished or (p_input->>'revision')::bigint is distinct from r.revision then
     raise exception 'Refresh assignment' using errcode='PT409';
   end if;
   update team_private.plus_minus set recorder=holder,revision=revision+1 where game_id=g.id returning * into r;
   perform team_private.audit(p_team_id,actor,'game.seat.plus_minus',g.id);
 elsif p_action='score' then
   if g.box_user_id is distinct from actor or g.box_seat_revision is distinct from (p_input->>'seat')::bigint then
     raise exception 'Current box recorder required' using errcode='42501';
   end if;
   if incoming is null or jsonb_typeof(incoming)<>'array' or jsonb_array_length(incoming)<>2 or
      exists (select 1 from jsonb_array_elements(incoming) v where jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]{1,4}$') then
     raise exception 'Invalid score' using errcode='22023';
   end if;
   -- A later draft can never edit signed-off lineups. Compare against the
   -- authoritative game report at display time, even if that report changes.
   if r.finished then return 'true'; end if;
   play_key:=(p_input->>'playId')::uuid::text;
   play_index:=(r.play_indexes->>play_key)::int;
   if incoming=r.score and (play_key is null or play_index is not null) then return 'true'; end if;
   if r.score is distinct from p_input->'before' then raise exception 'Stale score' using errcode='PT409'; end if;
   next_plays:=r.plays;
   -- Reserve the position of every Quick Entry, including misses that may
   -- later be changed to makes. Revisions keep the original substitution boundary.
   if play_key is not null and play_index is null then
     play_index:=jsonb_array_length(next_plays);
     r.play_indexes:=r.play_indexes||jsonb_build_object(play_key,play_index);
     next_plays:=next_plays||'[[0,0]]'::jsonb;
   end if;
   for i in 0..1 loop
     delta:=(incoming->>i)::int-(r.score->>i)::int;
     if play_index is not null then
       points:=(next_plays->play_index->>i)::int+delta;
       if points<0 then raise exception 'Reconcile score' using errcode='PT409'; end if;
       next_plays:=jsonb_set(next_plays,array[play_index::text,i::text],to_jsonb(points));
     elsif delta>0 then
       next_plays:=next_plays||jsonb_build_array(case when i=0 then jsonb_build_array(delta,0) else jsonb_build_array(0,delta) end);
     elsif delta<0 then
       for j in reverse jsonb_array_length(next_plays)-1..0 loop
         points:=(next_plays->j->>i)::int;
         if points=0 then continue; end if;
         n:=least(-delta,points);
         next_plays:=jsonb_set(next_plays,array[j::text,i::text],to_jsonb(points-n)); delta:=delta+n;
         exit when delta=0;
       end loop;
     end if;
   end loop;
   -- Remember offline misses by identity. Only ask about a zero-point play
   -- if a correction later turns it into a basket, even after another reload.
   if p_input->'delayed'='true'::jsonb and jsonb_array_length(r.runs)>1
      and jsonb_array_length(next_plays)>jsonb_array_length(r.plays) then
     if next_plays->-1<>'[0,0]'::jsonb then
       r.pending_attribution:=r.pending_attribution||jsonb_build_array(jsonb_array_length(next_plays)-1);
     elsif play_key is not null then
       r.delayed_zero:=r.delayed_zero||jsonb_build_object(play_key,true);
     end if;
   elsif play_key is not null and r.delayed_zero ? play_key and next_plays->play_index<>'[0,0]'::jsonb then
     select jsonb_agg(idx::int order by idx::int) into r.pending_attribution
       from jsonb_array_elements_text(r.pending_attribution||jsonb_build_array(play_index)) idx;
     r.delayed_zero:=r.delayed_zero-play_key;
   end if;
   if jsonb_array_length(next_plays)>4096 then raise exception 'Review score' using errcode='22023'; end if;
   update team_private.plus_minus set delayed_zero=r.delayed_zero,score=incoming,plays=next_plays,play_indexes=r.play_indexes,pending_attribution=r.pending_attribution,revision=revision+1 where game_id=g.id;
   return 'true';
 elsif p_action='attribute' then
   if r.recorder is distinct from actor or r.finished then raise exception 'Current tracker required' using errcode='42501'; end if;
   if (p_input->>'revision')::bigint is distinct from r.revision then raise exception 'Refresh first' using errcode='PT409'; end if;
   i:=(r.pending_attribution->>0)::int;
   target:=(p_input->>'stint')::int;
   if i is null or target is null or target not between 0 and jsonb_array_length(r.runs)-1 or (r.runs->target->>'at')::int>i then
     raise exception 'Choose a recorded stint' using errcode='22023';
   end if;
   -- The earliest unresolved play can move back to the end of a prior stint.
   -- Later queued indexes stay fixed. Keep UUIDs pointing to their original plays.
   dest:=(r.runs->(target+1)->>'at')::int;
   if dest<=i then
     r.plays:=jsonb_insert(r.plays-i,array[dest::text],r.plays->i);
     select coalesce(jsonb_object_agg(key,case when value::int=i then dest
       when value::int>=dest and value::int<i then value::int+1 else value::int end),'{}') into r.play_indexes
       from jsonb_each_text(r.play_indexes);
     for j in target+1..jsonb_array_length(r.runs)-1 loop
       n:=(r.runs->j->>'at')::int;
       exit when n>i;
       r.runs:=jsonb_set(r.runs,array[j::text,'at'],to_jsonb(n+1));
     end loop;
   end if;
   update team_private.plus_minus set runs=r.runs,plays=r.plays,play_indexes=r.play_indexes,
     pending_attribution=r.pending_attribution-0,revision=revision+1 where game_id=g.id returning * into r;
 elsif p_action='save' then
   if p_input->'finish'='true'::jsonb and jsonb_array_length(r.pending_attribution)>0 then
     raise exception 'Review delayed plays' using errcode='PT409';
   end if;
   if r.recorder is distinct from actor or r.finished then raise exception 'Current tracker required' using errcode='42501'; end if;
   if (p_input->>'revision')::bigint is distinct from r.revision then raise exception 'Refresh first' using errcode='PT409'; end if;
   if jsonb_typeof(p_input->'runs') is distinct from 'array' or jsonb_array_length(p_input->'runs') not between 1 and 400 then
     raise exception 'Invalid stints' using errcode='22023'; end if;
   select array_agg(lower(p->>'id')) into available from jsonb_array_elements(g.game_roster) p where (p->>'available')::boolean;
   for run in select value from jsonb_array_elements(p_input->'runs') loop
     if jsonb_typeof(run)<>'object' or not run ?& array['at','five','adjust'] or run-array['at','five','adjust']<>'{}'::jsonb
       or jsonb_typeof(run->'at')<>'number' or (run->>'at') !~ '^[0-9]{1,4}$'
       or (run->>'at')::int not between greatest(prev,0) and jsonb_array_length(r.plays)
       or (prev=-1 and (run->>'at')::int<>0)
       or jsonb_typeof(run->'adjust')<>'array' or jsonb_array_length(run->'adjust')<>2
       or exists(select 1 from jsonb_array_elements(run->'adjust') v where jsonb_typeof(v)<>'number' or v::text !~ '^-?[0-9]{1,4}$') then
       raise exception 'Invalid stint' using errcode='22023'; end if;
     if run->'five'<>'null' and (jsonb_array_length(run->'five')<>5 or
       (select count(distinct id) from jsonb_array_elements_text(run->'five') id where id=any(available))<>5) then
       raise exception 'Choose five distinct players in this game' using errcode='22023'; end if;
     prev:=(run->>'at')::int;
   end loop;
   update team_private.plus_minus set runs=p_input->'runs',finished=(p_input->'finish'='true'::jsonb) is true,
     revision=revision+1 where game_id=g.id returning * into r;
   if r.finished then perform team_private.audit(p_team_id,actor,'game.plus_minus.finish',g.id); end if;
 end if;
 if r.finished then report:=team_private.web_game_report_data(g); end if;
 if not (owner_ok or (eligible and actor is not distinct from r.recorder)) and not coalesce((report->>'started')::boolean,false) then
   r.plays:='[]'; r.runs:='[]'; r.pending_attribution:='[]'; r.score:='[0,0]';
 end if;
 return jsonb_build_object('holder',case when eligible then r.recorder end,
   'label',case when eligible then team_private.game_seat_name(g.team_id,r.recorder) end,
   'eligible',eligible and (owner_ok or (actor is distinct from g.box_user_id and actor is distinct from g.chart_user_id)),
   'revision',coalesce(r.revision,0),'finished',coalesce(r.finished,false),
   'pending',coalesce(r.pending_attribution,'[]'),'plays',coalesce(r.plays,'[]'),'runs',coalesce(r.runs,'[]'),'score',coalesce(r.score,'[0,0]'));
end $$;
revoke all on function public.web_plus_minus(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.web_plus_minus(uuid,uuid,text,jsonb) to authenticated;
